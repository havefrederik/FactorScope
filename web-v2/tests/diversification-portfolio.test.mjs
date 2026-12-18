import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withPublishedFactors} from '../lib/academic-factors.ts';
import {completedPriceDate,latestValuation,researchPortfolio} from '../lib/diversification-portfolio.ts';

test('published weekly account carries its July positions forward and compounds the extension',()=>{
  const account=JSON.parse(readFileSync(new URL('../public/data/portfolio-18.json',import.meta.url)));
  const first=account.rows[0],last=account.rows.find(row=>row[0]==='2026-09-30');
  const extension=account.rows.filter(row=>row[0]>'2026-07-10'&&row[0]<=last[0]);
  const boundary=account.rows.find(row=>row[0]==='2026-07-10');
  assert.equal(account.tickers.length,60);
  assert.equal(first[0],'2022-11-07');
  assert.equal(last[0],'2026-09-30');
  assert.equal(extension.filter(row=>row[3]).length,12);
  assert.equal(extension[0][0],'2026-07-13');
  assert.ok(Math.abs(last[1]/first[1]-3.001967226975)<1e-10);
  assert.ok(Math.abs(last[1]/boundary[1]-.992379361316)<1e-10);
  let prior='';
  for(const [date,wealth,positions,,fee,cash=0] of account.rows){
    assert.ok(date>prior && wealth>0 && fee>=0);
    assert.ok(Math.abs(positions.reduce((sum,[index,weight])=>{
      assert.ok(Number.isInteger(index)&&index>=0&&index<60&&weight>0);
      return sum+weight;
    },cash)-1)<2e-7);
    prior=date;
  }
  const series={SPY:{points:account.rows.map(([date])=>({date,close:100}))}};
  const h=researchPortfolio(account,{asOf:last[0],series},boundary[0]);
  assert.equal(h.days.length,extension.length+1);
  assert.equal(h.days[0].date,boundary[0]);
  assert.ok(Math.abs(h.analytics.totalReturn+.007620638684)<1e-10);
  assert.ok(h.totalCosts>0);
  assert.equal(h.rebalances[h.days[0].rebalance].date,'2026-07-06');
});

const published=JSON.parse(readFileSync(new URL('../public/data/portfolio-18.json',import.meta.url)));
test('October continuation and every later update keep the research account and the no-trade mark separate',()=>{
  const october=published.rows.filter(r=>r[0].startsWith('2026-10'));
  assert.equal(october.length,22);
  assert.deepEqual(october.filter(r=>r[3]).map(r=>r[0]),['2026-10-05','2026-10-12','2026-10-19','2026-10-26']);
  assert.ok(Math.abs(october.at(-1)[1]-3.167032625226)<1e-9);
  const last=published.rows.at(-1);
  const mark=published.valuation;
  assert.equal(mark.start,last[0]);
  assert.ok(mark.date>last[0]);
  const roster=JSON.parse(readFileSync(new URL('../lib/diversification-roster.json',import.meta.url)));
  const series={SPY:{points:[...published.rows.map(([date])=>({date,close:100})),{date:mark.date,close:200}]}};
  const h=researchPortfolio(published,{asOf:mark.date,series},'2026-09-30');
  assert.equal(h.analytics.endDate,last[0]);
  assert.equal(h.days.at(-1).nav,last[1]*1e6);
  for(const [i,ticker] of published.tickers.entries()){
    assert.equal(roster[i].ticker,ticker);
    assert.ok(Math.abs(roster[i].value-h.days.at(-1).values[i])<=.0051);
  }
  const value=latestValuation(published,{series});
  assert.equal(value.date,mark.date);
  assert.ok(value.nav>0);
  if(mark.date==='2026-12-16'&&last[0]==='2026-10-30'){
    assert.equal(Math.round(value.nav),3062857);
    assert.equal(Math.round(value.cash),47773);
    assert.equal(mark.positions.some(([i])=>published.tickers[i]==='TECH'),false);
    assert.ok(Math.abs(value.change+.03289376684)<1e-9);
  }
});

test('share prices may advance while a new factor release is waiting for the next strategy update',()=>{
  const points=Array.from({length:270},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),close:i+100}));
  const factors={names:['M','S','H','R','C','Mo'],rows:points.slice(0,265).map(p=>({date:p.date,values:Array(6).fill(0),rf:0})),through:points[264].date};
  const market=withPublishedFactors({series:{SPY:{points},A:{points}}},factors,points[256].date);
  assert.equal(market.priceThrough,points[269].date);
  assert.equal(market.academicFactors.through,points[264].date);
  assert.equal(market.asOf,points[256].date);
  assert.equal(market.series.A.points.length,257);
  assert.equal(points.length,270);
});

test('mark drifts on adjusted returns, settles cash once and freezes on missing or unfinished quotes',()=>{
  const dates=['2026-12-16','2026-12-17','2026-12-18'];
  const account={tickers:['A','B'],rows:[['2026-10-30',1,[[0,.5],[1,.5]],true,0]],
    valuation:{start:'2026-10-30',date:dates[0],cash:100000,positions:[[0,500000],[1,400000]]}};
  const prices=(...values)=>({points:values.map((close,i)=>({date:dates[i],close}))});
  const raw={series:{SPY:prices(100,110,120),A:prices(10,12,15),B:prices(100,75,90)}};
  const original=structuredClone(account);
  const now=new Date('2026-12-18T16:30:00Z');
  assert.equal(completedPriceDate(raw,now),dates[1]);
  const mark=latestValuation(account,raw,completedPriceDate(raw,now));
  assert.equal(mark.date,dates[1]);
  assert.equal(mark.nav,1000000);
  assert.equal(mark.cash,100000);
  assert.equal(mark.change,0);
  assert.equal(mark.limited,false);
  const closed=new Date('2026-12-18T21:15:00Z');
  assert.equal(latestValuation(account,raw,completedPriceDate(raw,closed)).nav,1210000);
  raw.series.A.points.splice(1,1);
  const gap=latestValuation(account,raw,completedPriceDate(raw,closed));
  assert.equal(gap.date,dates[0]);
  assert.equal(gap.limited,true);
  assert.equal(gap.nav,1000000);
  assert.deepEqual(account,original);
  assert.equal(latestValuation({...account,valuation:{...account.valuation,start:'2026-09-30'}},raw),null);
  assert.equal(latestValuation({...account,valuation:undefined},raw),null);
});

test('strategy cash remains cash until reinvested and stock weights are not rescaled',()=>{
  const rows=[['2026-12-01',1,[[0,.8],[1,.2]],false,0],['2026-12-02',1,[[0,.8]],false,0,.2]];
  const h=researchPortfolio({tickers:['A','B'],rows},{asOf:'2026-12-02',series:{SPY:{points:rows.map(([date])=>({date,close:100}))}}},rows[0][0]);
  assert.equal(h.days[1].cash,200000);
  assert.ok(Math.abs(h.days[1].values[0]-800000)<.00001);
  assert.equal(h.days[1].values[1],0);
});

import {buildPortfolioGroups} from '../lib/portfolio-groups.ts';
import {securityHoldingHistory} from '../lib/security-holding-history.ts';

test('missing history preserves the public holding and stops its series at the first unpriced execution',()=>{
  const cutoff='2026-10-30',start='2022-11-07';
  const rows=published.rows.filter(r=>r[0]<=cutoff);
  const payload={asOf:cutoff,series:{SPY:{points:rows.map(([date])=>({date,close:100}))}}};
  const example=researchPortfolio(published,payload,start);
  const history=securityHoldingHistory(payload,example,'TECH',start,cutoff);
  const i=example.tickers.indexOf('TECH');
  const firstGap=example.days.findIndex((d,k)=>k>0&&d.returnValues&&example.days[k-1].values[i]>0);
  assert.ok(firstGap>0);
  assert.equal(history.incomplete,true);
  assert.ok(history.contribution.slice(0,firstGap).every(Number.isFinite));
  assert.ok(history.contribution.slice(firstGap).every(x=>x===null));
  assert.ok(history.weights.at(-1)>0);
  assert.equal(payload.series.TECH,undefined);
});

test('one missing stock leaves a labeled covered group with its original capital and complete holdings',()=>{
  const dates=['2026-11-27','2026-11-30','2026-12-01','2026-12-02'];
  const points=prices=>prices.map((close,i)=>({date:dates[i],close}));
  const payload={asOf:dates[3],series:{SPY:{points:points([100,100,100,100])},B:{points:points([100,110,110,121])}}};
  const account={tickers:['A','B'],rows:[
    [dates[0],1,[[0,.5],[1,.5]],false,0],
    [dates[1],1.1,[[0,.5],[1,.5]],false,0],
    [dates[2],1.1,[[1,1]],true,0],
    [dates[3],1.21,[[1,1]],false,0]]};
  const example=researchPortfolio(account,payload,dates[0]);
  const groups=()=>buildPortfolioGroups(payload,example,{A:'Finance',B:'Finance'}).groups[0];
  const group=groups();
  assert.equal(group.partial,true);
  assert.deepEqual(group.missing,{A:dates[2]});
  assert.deepEqual(group.tickers,['A','B']);
  assert.ok(Math.abs(group.contribution.at(-1)-.16)<1e-10);
  assert.ok(Math.abs(group.curve.at(-1)-1.21)<1e-10);
  const history=securityHoldingHistory(payload,example,'A',dates[0],dates[3]);
  assert.deepEqual(history.contribution,[0,.05,null,null]);
  assert.equal(history.weights.at(-1),0);
  // A shorter, fully covered period must be evaluated independently.
  const early=securityHoldingHistory(payload,example,'A',dates[0],dates[1]);
  assert.equal(early.incomplete,false);
  assert.equal(early.contribution.at(-1),.05);
  payload.series.A={points:points([100,110,110,110])};
  const complete=buildPortfolioGroups(payload,researchPortfolio(account,payload,dates[0]),{A:'Finance',B:'Finance'}).groups[0];
  assert.ok(!complete.incomplete&&!complete.partial);
  assert.ok(Math.abs(complete.contribution.at(-1)-.21)<1e-10);
});

test('a cash settlement without a price cannot become a zero return or a complete loss',()=>{
  const rows=[['2026-12-01',1,[[0,1]],false,0],['2026-12-02',1.05,[],false,0,1]];
  const payload={asOf:rows[1][0],series:{SPY:{points:rows.map(([date])=>({date,close:100}))}}};
  const example=researchPortfolio({tickers:['A'],rows},payload,rows[0][0]);
  const group=buildPortfolioGroups(payload,example,{A:'One'}).groups[0];
  assert.deepEqual(group.contribution,[0,null]);
  assert.deepEqual(group.curve,[1,null]);
  assert.equal(group.partial,false);
  assert.equal(example.days[1].cash,1050000);
});
