import test from 'node:test';
import assert from 'node:assert/strict';
import {securityHoldingHistory, securityPortfolioDecomposition, alignSecurityOverlay} from '../lib/security-holding-history.ts';

const dates=['2026-01-05','2026-01-06','2026-01-07','2026-01-08','2026-01-09'];
const payload={series:{SPY:{points:dates.map(date=>({date,close:100}))},A:{points:dates.map((date,i)=>({date,close:[100,110,220,110,121][i]}))}}};
const history={tickers:['A'],days:[
  {date:dates[0],nav:100,values:[10]},
  {date:dates[1],nav:100.5,values:[0],returnValues:[11]}, // sell at close; $1 gain and $0.50 cost
  {date:dates[2],nav:100.5,values:[0]}, // doubling while absent earns nothing
  {date:dates[3],nav:100.5,values:[55],returnValues:[0]}, // buy at close, after the price decline
  {date:dates[4],nav:106,values:[60.5]},
]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);

test('security history separates closing weights, buy/hold returns and actual gross contribution',()=>{
  const result=securityHoldingHistory(payload,history,'A',dates[0],dates.at(-1));
  near(result.weights[0],.1); assert.equal(result.weights[1],0);
  near(result.weights[3],55/100.5); near(result.weights[4],60.5/106);
  result.contribution.forEach((v,i)=>near(v,[0,.01,.01,.01,.065][i]));
  assert.deepEqual(result.held,[true,true,false,false,true]);
  near(result.contribution.at(-1)-(history.days.at(-1).nav/100-1),.005); // portfolio cost excluded
  assert.notEqual(result.contribution.at(-1),121/100-1);
});

test('changing dates rebases contributions and never includes later holdings',()=>{
  const result=securityHoldingHistory(payload,history,'A',dates[2],dates[4]);
  assert.deepEqual(result.dates,dates.slice(2));
  assert.equal(result.startingCapital,100.5);
  near(result.contribution[2],5.5/100.5);
  const clipped=securityHoldingHistory(payload,history,'A',dates[0],dates[1]);
  assert.deepEqual(clipped.values,[10,0]);near(clipped.contribution.at(-1),.01);
});

test('short and leveraged positions retain signed weights and P&L',()=>{
  const short={tickers:['A'],days:[{date:dates[0],nav:100,values:[-150]},{date:dates[1],nav:85,values:[-165]}]};
  const result=securityHoldingHistory(payload,short,'A',dates[0],dates[1]);
  near(result.weights[0],-1.5);near(result.weights[1],-165/85);near(result.contribution[1],-.15);
});

test('unavailable history is not fabricated from a current allocation',()=>{
  assert.equal(securityHoldingHistory(payload,null,'A',dates[0],dates[4]),null);
  assert.equal(securityHoldingHistory(payload,history,'OTHER',dates[0],dates[4]),null);
  assert.equal(securityHoldingHistory(payload,history,'A',dates[4],dates[4]),null);
});

test('missing held prices stop contribution; no-holding gaps remain valid zeros',()=>{
  const missing=structuredClone(payload);missing.series.A.points=missing.series.A.points.filter(p=>p.date!==dates[1]);
  const result=securityHoldingHistory(missing,history,'A',dates[0],dates[4]);
  assert.deepEqual(result.contribution,[0,null,null,null,null]);
  assert.equal(result.incomplete,true);assert.equal(result.weights[1],0);
  const absent=structuredClone(payload);absent.series.A.points=absent.series.A.points.filter(p=>p.date!==dates[2]);
  const valid=securityHoldingHistory(absent,history,'A',dates[0],dates[4]);
  assert.equal(valid.incomplete,false);near(valid.contribution.at(-1),.065);
});

test('unavailable closing values and nonpositive capital never become weights',()=>{
  const bad=structuredClone(history);bad.days[1].values=[NaN];bad.days[2].nav=0;
  const result=securityHoldingHistory(payload,bad,'A',dates[0],dates[4]);
  assert.equal(result.weights[1],null);assert.equal(result.values[1],null);assert.equal(result.weights[2],null);
});

// Daily factor returns: 2%, 3%, -1%, 4%. Buy-and-hold wealth links these to
// .02, .053, .031, .075; held contribution must instead use actual positions.
const security={dates,curve:[1,1.1,2.2,1.1,1.21],decomposition:{
  dates:dates.slice(1), factors:[{name:'Market',group:'Core',periodBeta:.8,values:[.02,.053,.031,.075]}],
  observed:[.1,1.2,.1,.21],systematic:[.02,.053,.031,.075],
  idiosyncratic:[.08,1.147,.069,.135],market:[.02,.053,.031,.075],
  style:[0,0,0,0],sector:[0,0,0,0],
}};

test('portfolio decomposition uses the position earning the daily return, including sale and purchase timing',()=>{
  const held=securityHoldingHistory(payload,history,'A',dates[0],dates[4]);
  held.beginningExposure.forEach((v,i)=>near(v,[0,.1,0,0,.55][i]));
  const before=structuredClone(security);
  const result=securityPortfolioDecomposition(security,held);
  assert.equal(result.factors[0].periodBeta, undefined);
  assert.deepEqual(result.dates,dates);
  result.systematic.forEach((v,i)=>near(v,[0,.002,.002,.002,.024][i]));
  result.observed.forEach((v,i)=>{
    near(v,[0,.01,.01,.01,.065][i]);
    near(result.factors[0].values[i]+result.idiosyncratic[i],v);
  });
  near(result.idiosyncratic.at(-1),.041);
  assert.deepEqual(security,before); // Basis changes never refit or mutate the model.
});

test('short holding decomposition retains signed factor and residual contributions',()=>{
  const short={tickers:['A'],days:[{date:dates[0],nav:100,values:[-150]},{date:dates[1],nav:85,values:[-165]}]};
  const result=securityPortfolioDecomposition(security,securityHoldingHistory(payload,short,'A',dates[0],dates[1]));
  near(result.systematic[1],-.03);near(result.idiosyncratic[1],-.12);near(result.observed[1],-.15);
});

test('a later holding window rebases all components to its own starting capital',()=>{
  const result=securityPortfolioDecomposition(security,securityHoldingHistory(payload,history,'A',dates[2],dates[4]));
  assert.deepEqual(result.dates,dates.slice(2));
  assert.deepEqual(result.observed.slice(0,2),[0,0]);
  near(result.systematic.at(-1),55*.04/100.5);
  near(result.observed.at(-1),5.5/100.5);
});

test('an entirely held stock reconciles to its buy-and-hold decomposition',()=>{
  const full={tickers:['A'],days:dates.map((date,i)=>({date,nav:100*security.curve[i],values:[100*security.curve[i]]}))};
  const result=securityPortfolioDecomposition(security,securityHoldingHistory(payload,full,'A',dates[0],dates[4]));
  for(const field of ['observed','systematic','idiosyncratic'])result[field].slice(1).forEach((v,i)=>near(v,security.decomposition[field][i]));
});

test('missing daily alignment, incomplete history and invalid accounting fail closed',()=>{
  const held=securityHoldingHistory(payload,history,'A',dates[0],dates[4]);
  assert.equal(securityPortfolioDecomposition(security,null),null);
  assert.equal(securityPortfolioDecomposition(security,{...held,incomplete:true}),null);
  const gap=structuredClone(security);gap.decomposition.dates[1]='2026-01-10';
  assert.equal(securityPortfolioDecomposition(gap,held),null);
  for(const bad of [null,NaN,Infinity]){
    const invalid=structuredClone(held);invalid.contribution[2]=bad;
    assert.equal(securityPortfolioDecomposition(security,invalid),null);
  }
  const mismatch=structuredClone(held);mismatch.contribution[1]=.9;
  assert.equal(securityPortfolioDecomposition(security,mismatch),null);
});

test('overlays align only to observed dates and keep gaps unavailable',()=>{
  const held=securityHoldingHistory(payload,history,'A',dates[1],dates[3]);
  const aligned=alignSecurityOverlay(dates,held,'weights');
  assert.deepEqual(aligned,[null,0,0,55/100.5,null]);
  assert.deepEqual(alignSecurityOverlay(dates,null,'contribution'),dates.map(()=>null));
  held.contribution[1]=null;
  assert.deepEqual(alignSecurityOverlay(dates,held,'contribution'),[null,0,null,0,null]);
});
