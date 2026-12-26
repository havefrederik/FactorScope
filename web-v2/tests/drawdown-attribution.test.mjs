import test from 'node:test';
import assert from 'node:assert/strict';
import {attributeDrawdown,byHolding,drawdownPath,sum} from '../lib/drawdown-attribution.ts';
import {buildExamplePortfolio} from '../lib/example-portfolio.ts';
import {researchPortfolio} from '../lib/diversification-portfolio.ts';
import {analysisHash,analysisId,readAnalysis} from '../lib/analysis-navigation.ts';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8*Math.max(1,Math.abs(y)),x+' vs '+y);
const date=i=>new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10);
const reconcile=row=>near(row.pnl,sum(row.factors)+row.rf+row.unexplained+row.unmodeled+row.costs+row.unresolved);
const dot=(a,b)=>sum(a.map((x,i)=>x*b[i]));
const betaA=[1.2,-.4,.15,.1,.2,-.5],betaB=[.6,.7,-.3,.12,.02,.4];

function fixture(){
  // Factor 2 is correlated with the market. A separate one-factor beta would
  // double-count part of its contribution in this controlled example.
  const rows=Array.from({length:385},(_,i)=>{
    const values=betaA.map((_,k)=>.006*Math.sin((k+1)*i*.131));
    values[1]+=values[0]*.8;
    return {date:date(i),rf:.0001,values};
  });
  rows[253].values=[-.04,.006,.003,-.002,.001,-.004];
  rows[254].values=[-.03,-.002,.002,.001,.005,.006];
  const series=(betas)=>{
    let close=100;
    return {currency:'USD',points:rows.map((r,i)=>{
      if(i)close*=1+r.rf+dot(betas,r.values)+(i===253?.007:0);
      return {date:r.date,close};
    })};
  };
  const payload={asOf:date(384),academicFactors:{through:date(384),rows,names:['M','S','H','R','C','Mom']},
    series:{A:series(betaA),B:series(betaB),SPY:series(betaB)}};
  const first=1000*(rows[253].rf+dot(betaA,rows[253].values)+.007);
  const second=750*(rows[254].rf+dot(betaB,rows[254].values));
  const history={tickers:['A','B'],rebalances:[{date:date(252),cost:70},{date:date(253),cost:3}],
    days:[{date:date(252),nav:1000,values:[1000,0]},
      {date:date(253),nav:1000+first-3,values:[0,750]},
      {date:date(254),nav:1000+first-3+second,values:[0,750+second]},
      {date:date(255),nav:1010,values:[1000,0]}]};
  return {payload,history,episode:drawdownPath(history.days).episodes[0]};
}

test('episodes use the last flat peak, first tied trough, first recovery and an open final decline',()=>{
  const series=values=>drawdownPath(values.map((nav,i)=>({nav,date:date(i)})));
  const {depths,episodes}=series([100,100,95,95,100,120,105,110]);
  assert.deepEqual(episodes.map(({peak,trough,recovery})=>[peak,trough,recovery]),[[5,6,null],[1,2,4]]);
  near(episodes[0].depth,-.125);near(depths[3],-.05);
  assert.deepEqual(series([100,105,105,110]).episodes,[]);
  assert.equal(series([110,0]).episodes[0].depth,-1);
  assert.throws(()=>series([100,NaN]),/dated/);
});

test('each close uses the incoming book, lagged joint slopes, stock RF and costs exactly once',()=>{
  const input=fixture(),{history,payload}=input;
  const {days,total,peakNav}=attributeDrawdown(input);
  const [a,b]=days;
  assert.equal(peakNav,1000);
  assert.deepEqual(days.map(d=>d.stocks.map(s=>s.ticker)),[['A'],['B']]);
  near(a.costs,-3);near(total.costs,-3);
  near(a.rf,.1);near(b.rf,.075);
  near(a.unexplained,7);
  for(const [k,v] of a.factors.entries())near(v,1000*betaA[k]*payload.academicFactors.rows[253].values[k]);
  for(const row of [a,b,total]){
    reconcile(row);near(row.unresolved,0);near(row.gross,row.covered);
  }
  near(total.pnl,history.days[2].nav-peakNav);
  near(total.pnl/peakNav,input.episode.depth);
  const sectors=byHolding(days,{A:'Tech',B:'Tech'});
  assert.equal(sectors.length,1);
  near(sectors[0].pnl,total.pnl+3);
  near(sum(byHolding(days).map(r=>r.pnl)),total.pnl+3);
  assert.equal(days.length,2);
});

test('later prices, closing trades and future factor observations cannot change an earlier attribution',()=>{
  const input=fixture();
  const original=attributeDrawdown(input).days[0];
  input.history.days[1].values=[400,200];
  input.payload.series.A.points[254].close*=2;
  input.payload.academicFactors.rows[254].values[0]=-.2;
  assert.deepEqual(attributeDrawdown(input).days[0],original);
  input.payload.series.A.points[253].close*=.99;
  const changed=attributeDrawdown(input).days[0];
  assert.deepEqual(changed.factors,original.factors);
  assert.notEqual(changed.unexplained,original.unexplained);
});

test('missing quotes stay unresolved, while a broken estimation window leaves priced P&L outside the model',()=>{
  const gap=fixture();
  gap.payload.series.A.points.splice(253,1);
  const {days:[a,b],total}=attributeDrawdown(gap);
  near(a.gross,1000);near(a.priced,0);near(a.covered,0);near(a.unexplained,0);
  near(a.unresolved,a.pnl-a.costs);
  assert.match(a.stocks[0].issue,/prices/);
  near(b.covered,750);near(total.covered/total.gross,750/1750);
  reconcile(total);
  const short=fixture();
  short.payload.series.A.points.splice(80,1);
  const one=attributeDrawdown(short).days[0];
  near(one.priced,1000);near(one.covered,0);
  near(one.unmodeled,one.pnl-one.costs);near(one.unexplained,0);near(one.unresolved,0);
  reconcile(one);
  const noFactors=fixture();
  delete noFactors.payload.academicFactors;
  const amount=attributeDrawdown(noFactors).total;
  near(amount.covered,0);near(amount.unmodeled,amount.pnl-amount.costs);
  reconcile(amount);
});

test('missing dates in a historical account never turn a multi-session price move into one day of attribution',()=>{
  const input=fixture();
  input.history.days.splice(1,1);
  input.episode=drawdownPath(input.history.days).episodes[0];
  const {total}=attributeDrawdown(input);
  near(total.covered,0);near(total.priced,0);near(total.pnl,total.unresolved);
  assert.throws(()=>attributeDrawdown({...input,episode:{peak:1,trough:1}}),/decline/);
});

test('the first return after a pre-session rebalance uses the new allocation and its costs',()=>{
  const {payload}=fixture();
  const history=buildExamplePortfolio(payload,['A','B'],'2023-10-01',payload.asOf,10);
  const {episodes}=drawdownPath(history.days);
  assert.ok(episodes.length);
  let entries=0;
  for(const episode of episodes){
    const {days,total}=attributeDrawdown({payload,history,episode});
    for(const d of days){
      const recorded=history.days.find(x=>x.date===d.date);
      if(recorded.openingValues){
        entries++;
        near(d.gross,sum(recorded.openingValues));
        near(-d.costs,history.rebalances[recorded.rebalance].cost);
      }
      near(d.unresolved,0);reconcile(d);
    }
    near(total.unresolved,0);
  }
  assert.ok(entries>0);
});

test('recorded closing trades leave the loss with the old position, including on an exit',()=>{
  const {payload}=fixture();
  const account={tickers:['A','B'],rows:[
    [date(252),1,[[0,1]],true,0],
    [date(253),.96,[[1,1]],true,.001],
    [date(254),.94,[[1,1]],false,0],
  ]};
  const history=researchPortfolio(account,payload,date(252));
  const episode=drawdownPath(history.days).episodes[0];
  const result=attributeDrawdown({payload,history,episode});
  assert.deepEqual(result.days.map(d=>d.stocks.map(s=>s.ticker)),[['A'],['B']]);
  near(result.days[0].costs,960000-960000/.999);
  near(result.days[1].stocks[0].opening,960000);
  near(result.total.pnl,-60000);
  reconcile(result.total);
});

test('cash-only losses and unavailable model estimates are never labeled stock residuals',()=>{
  const input=fixture();
  input.history.days[0].values=[0,0];
  input.payload.academicFactors.rows.forEach(r=>r.values[5]=r.values[4]);
  const {days:[a,b],total}=attributeDrawdown(input);
  near(a.gross,0);near(a.unexplained,0);
  near(b.covered,0);near(b.priced,750);near(b.unmodeled,b.pnl);
  assert.match(b.stocks[0].issue,/unavailable/);
  reconcile(total);
});

test('drawdown links round-trip the chosen date and breakdown and reject invalid selections',()=>{
  const input={chart:'Drawdowns',trough:'2025-04-08',session:'2025-03-06',breakdown:'Stocks'};
  const page=readAnalysis(analysisHash('drawdowns',input)).page;
  assert.equal(analysisId(page),'drawdowns');
  assert.deepEqual(page,{view:'Overview',...input});
  assert.equal(analysisId(readAnalysis('#groups').page),'groups');
  assert.equal(analysisId({view:'Overview'}),'overview');
  assert.equal(analysisHash('drawdowns'),'#drawdowns');
  const bad=readAnalysis('#drawdowns?trough=2025-02-29&breakdown=Invalid&session=No').page;
  assert.ok(!bad.session&&!bad.trough&&!bad.breakdown);
});
