import test from 'node:test';
import assert from 'node:assert/strict';
import {riskMix,sizePortfolio} from '../lib/volatility-targeting.ts';
import {createVolatilityReplay,targetCalendar} from '../lib/volatility-replay.ts';
import {defaultRiskForecast} from '../lib/default-risk.ts';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8*Math.max(1,Math.abs(y)),x+' vs '+y);
const book=[{ticker:'A',value:400},{ticker:'B',value:200},{ticker:'CASH',value:300},{ticker:'OUT',value:100}];
const residual=[[.04,.01],[.01,.09]],common=[[.04,.02],[.02,.01]];
const prediction={tickers:['B','A'],marketBetas:[1.2,.6],riskBreakdown:{residual,common},covarianceMatrix:[[.08,.03],[.03,.10]]};
const mix=riskMix(book,prediction);
const risk=Math.sqrt(200**2*.04+400**2*.09+2*400*200*.01);
const base={frequency:'Weekly',maxGross:1,basis:'Residual',budget:risk/2};

test('a dollar target preserves the covered mix and uses residual cross-covariance in forecast order',()=>{
  const p=sizePortfolio(mix,base);
  near(p.scale,.5);near(p.residual,base.budget);near(p.cash,600);near(p.invested,400);near(p.outside,100);
  near(p.total,Math.sqrt(100**2*.08+200**2*.1+2*100*200*.03));
  near(p.beta,.24);near(p.turnover,300);
  assert.deepEqual(p.binding,[]);
  assert.deepEqual(p.positions.map(h=>h.ticker),['B','A']);
  for (const h of p.positions)near(h.value,h.previous*.5);
  const t=sizePortfolio(mix,{...base,basis:'Total'});
  near(t.total,base.budget);assert.ok(t.residual<t.total);
  const up=sizePortfolio(mix,{...base,budget:risk*1.25});
  near(up.scale,1.25);near(up.cash,150);
});

test('gross, beta, stock and total volatility limits bind on their own units',()=>{
  for(const [limit,expected,reason] of [[{maxGross:.4},300,'Gross limit'],[{maxBeta:.24},300,'Market beta limit'],[{maxPosition:.20},300,'A position limit'],[{maxVolatility:.03},30/mix.total,'Total risk limit']]){
    const p=sizePortfolio(mix,{...base,budget:10000,...limit});
    near(p.gross,expected);near(p.gap,10000-expected*mix.residual);
    assert.deepEqual(p.binding,[reason]);
    near(p.positions[1].value/p.gross,2/3);
  }
  assert.throws(()=>sizePortfolio(mix,{...base,maxGross:.02}),/outside the model/);
  assert.throws(()=>sizePortfolio(mix,{...base,budget:0}),/positive/);
  assert.throws(()=>sizePortfolio({...mix,residual:0},base),/too small/);
  assert.throws(()=>riskMix(book,{...prediction,riskBreakdown:undefined}),/residual/);
  assert.throws(()=>riskMix([...book,{ticker:'S',value:-25}],prediction),/long-only/);
});

test('trading costs consume cash and exiting names count towards one-way turnover',()=>{
  const trade={nav:1000,outside:100,positions:new Map(),costRate:.001};
  const all=sizePortfolio(mix,{...base,budget:1000},trade);
  near(all.gross,900/1.001);near(all.cash,0);near(all.cost,.001*all.gross);
  assert.deepEqual(all.binding,['Cash after costs']);
  const rotate=sizePortfolio(mix,base,{...trade,positions:new Map([['C',400]])});
  near(rotate.turnover,400);near(rotate.cost,.4);near(rotate.cash,599.6);
});

function example() {
  const dates=Array.from({length:380},(_,i)=>new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10));
  const rows=dates.map((date,i)=>({date,rf:.0001,values:Array.from({length:6},(_,k)=>.005*Math.sin(i*(.05+k*.13)+k))}));
  const prices=b=>({currency:'USD',points:dates.map((date,i)=>({date,close:120+i*.04+b*Math.sin(.28*i)+Math.sin(.19*i)}))});
  const payload={asOf:dates.at(-1),series:{A:prices(2),B:prices(3),SPY:prices(1)},academicFactors:{through:dates.at(-1),names:['M','S','V','R','C','Mom'],rows}};
  const history={tickers:['A','B','OUT'],days:dates.slice(265).map((date,i)=>({date,nav:1000,cash:0,values:i<45?[800,100,100]:[0,900,100]}))};
  return {payload,history,holdings:book,start:dates[265],end:dates.at(-1)};
}

test('replay starts both legs at the same gross, uses dated holdings and keeps pre-trade capital balanced',()=>{
  const input=example();
  const run=createVolatilityReplay(input);
  const config={...base,budget:15,maxGross:.8};
  const result=run(config);
  const {target,fixed,dates}=result;
  near(target.events[0].gross,fixed.events[0].gross);
  assert.ok(target.events.length>run({...config,frequency:'Monthly'}).target.events.length);
  assert.notDeepEqual(target.curve,fixed.curve);
  const first=target.events[0];
  const asOfBook=[{ticker:'A',value:800},{ticker:'B',value:100},{ticker:'OUT',value:100}];
  const fitted=defaultRiskForecast(input.payload,asOfBook,first.asOf);
  const p=sizePortfolio(riskMix(asOfBook,fitted),config);
  near(first.gross,p.gross);near(first.risk,p.risk);
  const earned=p.positions.reduce((s,h)=>{const a=input.payload.series[h.ticker].points;return s+h.value*(a[266].close/a[265].close-1)},0);
  near(target.curve[1],1+(earned-first.cost)/1000);
  for (const leg of [target,fixed]) {
    assert.equal(leg.curve.length,dates.length);
    assert.ok(leg.months.length>2 && leg.realized>0 && leg.meanMiss>0);
    for(const e of leg.events) {
      near(e.outside,.10*e.nav);
      assert.deepEqual(e.omitted,['OUT']);
      near(e.cash+e.gross+e.cost+e.outside,e.nav);
      assert.ok(e.cash>=0 && e.gross+e.outside<=e.nav*.8+.00001);
      assert.equal(e.effective,dates[dates.indexOf(e.asOf)+1]);
    }
  }
  const staticRun=createVolatilityReplay({...input,history:null})(config);
  assert.equal(staticRun.dated,false);
  for(const e of staticRun.target.events)near(e.outside,100);
  const changed=structuredClone(input);
  changed.payload.series.A.points[266].close*=1.1;
  changed.payload.academicFactors.rows[266].values[0]=.1;
  changed.history.days[1].values=[0,900,100];
  const modified=createVolatilityReplay(changed)(config);
  assert.deepEqual(modified.target.events[0],first);
  assert.notEqual(modified.target.curve[1],target.curve[1]);
  assert.deepEqual(run(config),result);
});

test('neither a missing held price nor an absent dated portfolio is silently filled',()=>{
  const bad=example();
  bad.payload.series.A.points.splice(266,1);
  assert.throws(()=>createVolatilityReplay(bad)(base),/Missing price for A/);
  const missing=example();
  const boundary=createVolatilityReplay(missing)(base).target.events[1].asOf;
  missing.history.days=missing.history.days.filter(d=>d.date!==boundary);
  assert.throws(()=>createVolatilityReplay(missing)(base),/holdings are missing/);
  assert.equal(targetCalendar(example()).initial,1000);
});

test('a delayed order keeps its signal and first earns a stock return after the trade close',()=>{
  const input=example();
  const run=createVolatilityReplay(input);
  const settings={...base,budget:15,delay:1,costBps:0,cashRate:'French RF'};
  const {dates,target,fixed}=run(settings);
  const immediate=run({...settings,delay:0});
  const first=target.events[0];
  assert.deepEqual([first.asOf,first.executed,first.effective],dates.slice(0,3));
  near(first.gross,immediate.target.events[0].gross);
  for(const leg of [target,fixed]){
    near(leg.totalCost,0);
    near(leg.curve[1],1.0001);
    near(leg.events[0].nav,1000.1);
    assert.ok(leg.cashInterest>0);
    assert.ok(leg.events.every(e=>dates.indexOf(e.executed)===dates.indexOf(e.asOf)+1&&e.effective<=dates.at(-1)));
  }
  const fitted=defaultRiskForecast(input.payload,[{ticker:'A',value:800},{ticker:'B',value:100},{ticker:'OUT',value:100}],dates[0]);
  const p=sizePortfolio(riskMix([{ticker:'A',value:800},{ticker:'B',value:100},{ticker:'OUT',value:100}],fitted),settings);
  const earned=p.positions.reduce((s,h)=>{const a=input.payload.series[h.ticker].points;return s+h.value*(a[267].close/a[266].close-1)},0);
  near(target.curve[2]*1000,first.nav+earned+first.cash*.0001);
  const changed=structuredClone(input);
  changed.payload.series.A.points[266].close*=1.1;
  changed.history.days[1].values=[0,900,100];
  changed.payload.academicFactors.rows[266].values[1]=.3;
  const alternative=createVolatilityReplay(changed)(settings).target;
  assert.deepEqual(first,alternative.events[0]);
  near(target.curve[1],alternative.curve[1]);
  assert.notEqual(target.curve[2],alternative.curve[2]);
});

test('cash compounds only on the free balance, with the old book held through the next execution',()=>{
  const run=createVolatilityReplay(example());
  const config={...base,delay:5,budget:8,costBps:23};
  const {target,dates}=run({...config,cashRate:'French RF'});
  const delayed=run(config);
  for(let i=1;i<=5;i++){
    near(delayed.target.curve[i],1);
    near(target.curve[i],1.0001**i);
  }
  let cash=1000,interest=0;
  for(const date of dates.slice(0,-1)){
    const trade=target.events.find(e=>e.executed===date);
    if(trade){
      near(trade.cost,.0023*trade.turnover);
      near(trade.cash+trade.cost+trade.gross+trade.outside,trade.nav);
      cash=trade.cash;
    }
    interest+=cash*.0001;
    cash*=1.0001;
  }
  near(target.cashInterest,interest);
  near(delayed.target.cashInterest,0);
});

test('only the fixed-gross comparison uses hindsight to equalize average invested dollars',()=>{
  const run=createVolatilityReplay(example());
  const settings={...base,budget:15,maxGross:.8,costBps:12,cashRate:'French RF',delay:2};
  const initial=run(settings);
  assert.equal(initial.averageMatched,null);
  assert.ok(Math.abs(initial.target.averageGross-initial.fixed.averageGross)>.01);
  const matched=run({...settings,comparison:'Average'});
  assert.equal(matched.averageMatched,true);
  assert.deepEqual(matched.target,initial.target);
  assert.ok(Math.abs(matched.target.averageGross-matched.fixed.averageGross)<=.005);
  assert.notEqual(initial.fixedGross,matched.fixedGross);
  const capped=run({...settings,comparison:'Average',maxPosition:.01});
  assert.equal(capped.averageMatched,true);
  assert.deepEqual(capped.fixed.curve,capped.target.curve);
  assert.equal(capped.fixed.constrained,capped.fixed.events.length);
});

test('default replay stays reproducible and invalid assumptions fail before trading',()=>{
  const run=createVolatilityReplay(example());
  const a=run(base),b=run({...base,costBps:10,cashRate:'Zero',delay:0,comparison:'Initial'});
  assert.deepEqual(a.target,b.target);
  assert.deepEqual(a.fixed,b.fixed);
  for(const change of [{delay:-1},{delay:3},{delay:NaN},{costBps:-1},{costBps:NaN},{costBps:10000},{cashRate:'Bad'},{comparison:'Bad'}]){
    assert.throws(()=>run({...base,...change}),/trading cost/);
  }
});
