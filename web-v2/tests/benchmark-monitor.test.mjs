import test from 'node:test';
import assert from 'node:assert/strict';
import {monitorBenchmark,monitoringSnapshots,portfolioMonitoringHistory} from '../lib/benchmark-monitor.ts';
import {portfolioRiskModel} from '../lib/optimizer-risk-model.ts';
import {buildAnalytics} from '../lib/analytics.ts';
import {backtestOptimizer} from '../lib/optimizer-backtest.ts';
import {optimizePortfolio} from '../lib/portfolio-optimizer.ts';
import {objectiveChoices} from '../lib/optimizer-controls.ts';

const dates=[];for(let i=0;dates.length<340;i++){const d=new Date(Date.UTC(2024,0,i+1));if(![0,6].includes(d.getUTCDay()))dates.push(d.toISOString().slice(0,10));}
const series=fn=>{let p=100;return {currency:'USD',points:dates.map((date,i)=>({date,close:p*=1+fn(i)}))};};
const payload={asOf:dates.at(-1),series:{A:series(i=>.001+Math.sin(i*.3)*.008),B:series(i=>.0003+Math.cos(i*.47)*.005),SPY:series(i=>.0005+Math.sin(i*.3)*.004+Math.cos(i*.47)*.003),IWM:series(i=>.0002+Math.cos(i*.2)*.01),BIL:series(()=>.0001)}};
const settings={riskEstimator:'Ledoit–Wolf',academic:null,selected:[],shrinkage:null,options:{sessions:21,weighting:'Equal-weight'}};
const policy={interval:'Monthly',trigger:'Interval',drift:.02,volatility:.3,costBps:0,costGate:false,riskAversion:3,horizon:21,borrowRate:0,financingRate:0};
const input={current:[.5,.5],objective:'Minimum volatility',longOnly:true,net:1,gross:1,positionCap:1,turnoverCap:null,changeCap:null,locked:[],exposures:[]};
const base={asOf:dates[280],tickers:['A','B']};
const history=()=>portfolioMonitoringHistory(payload,buildAnalytics(payload,[{ticker:'A',value:60},{ticker:'B',value:30},{ticker:'CASH',value:10}],{startDate:dates[260],endDate:dates.at(-1)}));

test('benchmark selection changes only monitoring; optimizer covariance and trades are independent',async()=>{
  assert.ok(!objectiveChoices.includes('Minimum tracking error'));
  const first=portfolioRiskModel(payload,base,input.current,settings);
  const before=optimizePortfolio({...input,covariance:first.forecast.covarianceMatrix});
  const h=history(),saved=structuredClone(h);
  const spy=await monitorBenchmark(payload,h,'SPY',settings),iwm=await monitorBenchmark(payload,h,'IWM',settings);
  assert.notDeepEqual(spy.curve,iwm.curve);assert.notEqual(spy.realizedMonthly,iwm.realizedMonthly);
  assert.deepEqual(h,saved);
  const changed=structuredClone(payload);changed.series.IWM.points.forEach(p=>p.close*=5);delete changed.series.SPY;
  const after=portfolioRiskModel(changed,base,input.current,settings);
  assert.deepEqual(after,first);assert.deepEqual(optimizePortfolio({...input,covariance:after.forecast.covarianceMatrix}),before);
});
test('snapshot storage retains exact monthly close weights, including drift and executed trades',async()=>{
  const d=dates.slice(-60);
  const run=await backtestOptimizer(payload,['A','B'],d[0],d.at(-1),[.9,.1],policy,(_,w)=>({...input,current:w,covariance:[[.01,0],[0,.09]]}));
  const snapshots=monitoringSnapshots(['A','B'],run.dates,run.weightsHistory);
  assert.ok(snapshots.dates.length<run.dates.length/2);
  for(let i=0;i<run.dates.length-1;i++)if(i===0||run.dates[i].slice(0,7)!==run.dates[i+1].slice(0,7))assert.deepEqual(snapshots.weights[snapshots.dates.indexOf(run.dates[i])],run.weightsHistory[i]);
  const report=await monitorBenchmark(payload,{dates:run.dates,curve:run.curve,holdings:snapshots},'SPY',settings);
  assert.ok(report.monthly.every(m=>m.forecast!==null));
  assert.ok(report.monthly.every(m=>m.forecastDate===m.start&&m.forecastDate<m.end));
  assert.equal(run.benchmark,undefined);
});
test('future prices cannot alter earlier monthly forecasts',async()=>{
  const h=history(),first=await monitorBenchmark(payload,h,'SPY',settings),lastDate=h.dates.at(-1);
  const changed=structuredClone(payload);for(const series of Object.values(changed.series))series.points.at(-1).close*=3;
  const after=await monitorBenchmark(changed,h,'SPY',settings);
  assert.ok(first.monthly.every(m=>m.forecastDate<lastDate));
  assert.deepEqual(first.monthly.map(m=>m.forecast),after.monthly.map(m=>m.forecast));
});
test('unavailable benchmark data does not block the independent historical optimizer test',async()=>{
  const missing=structuredClone(payload);delete missing.series.IWM;
  await assert.rejects(monitorBenchmark(missing,history(),'IWM',settings),/IWM.*missing/);
  const d=dates.slice(-35);
  const run=await backtestOptimizer(missing,['A','B'],d[0],d.at(-1),[.9,.1],policy,(_,w)=>({...input,current:w,covariance:[[.01,0],[0,.09]]}));
  assert.equal(run.curve.length,d.length);assert.ok(run.events.some(e=>e.status==='Traded'));
});
test('older runs retain realized comparisons without fabricating dated holdings or forecasts',async()=>{
  const {dates,curve}=history();const report=await monitorBenchmark(payload,{dates,curve},'SPY',settings);
  assert.ok(report.realizedMonthly>0);assert.ok(report.monthly.every(m=>m.forecast===null&&/not saved/.test(m.forecastError)));
  await assert.rejects(monitorBenchmark(payload,{dates,curve},'Current allocation',settings),/no starting holdings/);
});
test('static replay weights follow fixed shares and zero-return cash; identical allocation has zero active risk',async()=>{
  const analytics=buildAnalytics(payload,[{ticker:'A',value:60},{ticker:'B',value:40}],{startDate:dates[260],endDate:dates.at(-1)});
  const h=portfolioMonitoringHistory(payload,analytics);
  const report=await monitorBenchmark(payload,h,'Current allocation',settings);
  assert.ok(Math.abs(report.realizedMonthly)<1e-12);assert.ok(report.monthly.every(m=>m.forecast<1e-7));
  const j=h.holdings.dates.length-1,i=analytics.dates.indexOf(h.holdings.dates[j]),prices=payload.series.A.points;
  assert.ok(Math.abs(h.holdings.weights[j][0]-.6*prices.at(-1).close/prices[260].close/analytics.curve[i])<1e-12);
});
test('cash-only portfolio has benchmark risk, while identical cash allocation has zero active risk',async()=>{
  const d=dates.slice(-35),h={dates:d,curve:d.map(()=>1),holdings:monitoringSnapshots(['A'],d,d.map(()=>[0]))};
  const spy=await monitorBenchmark(payload,h,'SPY',settings);assert.ok(spy.monthly.every(m=>m.forecast>0));
  const cash=await monitorBenchmark(payload,h,'Current allocation',settings);assert.ok(cash.monthly.every(m=>m.forecast===0));
});
test('cancellation stops monitoring without changing the historical account',async()=>{
  const controller=new AbortController();controller.abort();const h=history(),saved=structuredClone(h);
  await assert.rejects(monitorBenchmark(payload,h,'SPY',settings,undefined,controller.signal),{name:'AbortError'});assert.deepEqual(h,saved);
});

test('missing position history is excluded with dated coverage, without rescaling other holdings',async()=>{
  const h=history(),covered=structuredClone(h);
  h.holdings.tickers.push('MISSING');h.holdings.weights.forEach(w=>w.push(.05));
  const report=await monitorBenchmark(payload,h,'SPY',settings),baseline=await monitorBenchmark(payload,covered,'SPY',settings);
  assert.deepEqual(report.monthly.map(m=>m.forecast),baseline.monthly.map(m=>m.forecast));
  assert.ok(report.monthly.every(m=>m.forecastNote.includes('MISSING')&&m.forecastNote.includes('5.00%')));
  assert.deepEqual(report.relativeCurve,baseline.relativeCurve);
});
