import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withPublishedFactors} from '../lib/academic-factors.ts';
import {researchPortfolio} from '../lib/diversification-portfolio.ts';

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
test('Default Portfolio stops at the last strategy row even when prices extend beyond it',()=>{
  const october=published.rows.filter(r=>r[0].startsWith('2026-10'));
  assert.equal(october.length,22);
  assert.deepEqual(october.filter(r=>r[3]).map(r=>r[0]),['2026-10-05','2026-10-12','2026-10-19','2026-10-26']);
  assert.ok(Math.abs(october.at(-1)[1]-3.167032625226)<1e-9);
  const last=published.rows.at(-1);
  assert.deepEqual(Object.keys(published).sort(),['rows','tickers']);
  const later=new Date(Date.parse(last[0])+86400000).toISOString().slice(0,10);
  const roster=JSON.parse(readFileSync(new URL('../lib/diversification-roster.json',import.meta.url)));
  const series={SPY:{points:[...published.rows.map(([date])=>({date,close:100})),{date:later,close:200}]}};
  const h=researchPortfolio(published,{asOf:later,series},'2026-09-30');
  assert.equal(h.analytics.endDate,last[0]);
  assert.equal(h.days.at(-1).nav,last[1]*1e6);
  for(const [i,ticker] of published.tickers.entries()){
    assert.equal(roster[i].ticker,ticker);
    assert.ok(Math.abs(roster[i].value-h.days.at(-1).values[i])<=.0051);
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

test('earlier analysis dates cap holdings and portfolio returns together',()=>{
  const series={SPY:{points:published.rows.map(([date])=>({date,close:100}))}};
  const h=researchPortfolio(published,{asOf:'2026-10-11',series},'2026-09-30');
  assert.equal(h.analytics.endDate,'2026-10-09');
  assert.equal(h.days.at(-1).date,h.analytics.endDate);
  assert.equal(h.rebalances.at(-1).date,'2026-10-05');
});

test('strategy cash remains cash until reinvested and stock weights are not rescaled',()=>{
  const rows=[['2026-12-01',1,[[0,.8],[1,.2]],false,0],['2026-12-02',1,[[0,.8]],false,0,.2]];
  const h=researchPortfolio({tickers:['A','B'],rows},{asOf:'2026-12-02',series:{SPY:{points:rows.map(([date])=>({date,close:100}))}}},rows[0][0]);
  assert.equal(h.days[1].cash,200000);
  assert.ok(Math.abs(h.days[1].values[0]-800000)<.00001);
  assert.equal(h.days[1].values[1],0);
});
