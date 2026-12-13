import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmarkPath,benchmarkResults,benchmarkMonthlyCsv,monthlyTrackingError,trackingRisk,trackingVariance,validateBenchmark} from '../lib/tracking-benchmark.ts';
import {benchmarkRiskModel} from '../lib/benchmark-risk-model.ts';
import {backtestOptimizer} from '../lib/optimizer-backtest.ts';
import {optimizePortfolio} from '../lib/portfolio-optimizer.ts';
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const dates=[];for(let i=0;i<500;i++){const d=new Date(Date.UTC(2024,0,i+1));if(![0,6].includes(d.getUTCDay()))dates.push(d.toISOString().slice(0,10));}
const series=(fn)=>{let p=100;return {currency:'USD',points:dates.map((date,i)=>({date,close:p*=1+fn(i)}))};};
const payload={asOf:dates.at(-1),series:{A:series(i=>.001+Math.sin(i*.3)*.008),B:series(i=>.0003+Math.cos(i*.47)*.005),SPY:series(i=>.0005+Math.sin(i*.3)*.004+Math.cos(i*.47)*.003),BIL:series(()=>.0001)}};
const policy={interval:'Monthly',trigger:'Interval',drift:.02,volatility:.3,costBps:0,costGate:false,riskAversion:3,horizon:21,borrowRate:0,financingRate:0};
const base={covariance:[[.04,0],[0,.09]],current:[.5,.5],objective:'Minimum tracking error',longOnly:true,net:1,gross:1,positionCap:1,turnoverCap:null,changeCap:null,locked:[],exposures:[]};
test('external benchmark objective matches analytic projection; invalid joint risk is rejected',()=>{
 const risk=trackingRisk(base.covariance,[.2,.8]);const r=optimizePortfolio({...base,trackingBenchmark:risk});assert.equal(r.status,'Solved',r.message);near(r.weights[0],.2,2e-6);near(r.weights[1],.8,2e-6);near(trackingVariance(r.weights,base.covariance,risk),0);
 const capped=optimizePortfolio({...base,trackingBenchmark:risk,positionBounds:[{min:.4,max:null},{min:null,max:null}]});near(capped.weights[0],.4,2e-6);
 assert.equal(optimizePortfolio({...base,trackingBenchmark:{covariance:[1,1],variance:0}}).status,'Invalid inputs');
 assert.equal(optimizePortfolio({...base,trackingBenchmark:{covariance:[0],variance:1}}).status,'Invalid inputs');
});
test('buy-and-hold allocation benchmark keeps original units and cash; equal weight includes candidates',()=>{
 const d=dates.slice(-45),r=benchmarkPath(payload,['A','B'],[.6,0],'Current allocation',d),eq=benchmarkPath(payload,['A','B'],[1,0],'Equal weight',d);
 const price=(t,date)=>payload.series[t].points.find(p=>p.date===date).close;
 near(r.curve.at(-1),.6*price('A',d.at(-1))/price('A',d[0])+.4*price('BIL',d.at(-1))/price('BIL',d[0]));
 assert.equal(r.weightsHistory.at(-1)[1],0);assert.notEqual(r.weightsHistory.at(-1)[0],.6);assert.deepEqual(eq.initialWeights,{A:.5,B:.5,CASH:0});
 const etf=benchmarkPath(payload,['A','B'],[.6,0],'SPY',d);near(etf.curve.at(-1),price('SPY',d.at(-1))/price('SPY',d[0]));
});
test('missing or non-USD benchmark prices fail explicitly, without substituting cash',()=>{
 const p=structuredClone(payload);p.series.SPY.points.pop();assert.throws(()=>benchmarkPath(p,['A','B'],[.5,.5],'SPY',dates),/SPY.*missing/);
 p.series.SPY.currency='EUR';assert.throws(()=>benchmarkPath(p,['A','B'],[.5,.5],'SPY',dates),/USD/);assert.throws(()=>validateBenchmark('invalid'),/Choose/);
});
test('realized TE is demeaned sample volatility with explicit 21-session scaling and minimum sample',()=>{
 const x=[.01,-.01,.02,-.02,.03,-.03,.04,-.04,.05,-.05];near(monthlyTrackingError(x),Math.sqrt(21*x.reduce((s,v)=>s+v*v,0)/9));
 near(monthlyTrackingError(x.map(v=>v+.03)),monthlyTrackingError(x));near(monthlyTrackingError(Array(12).fill(.01)),0);assert.equal(monthlyTrackingError(x.slice(0,9)),null);
});
test('monthly performance compounds each account separately and flags partial periods',()=>{
 const d=dates.slice(-30),b=benchmarkPath(payload,['A','B'],[.5,.5],'SPY',d),p=b.curve.map((v,i)=>v*1.001**i),f=new Map();
 const r=benchmarkResults('SPY',d,p,b,f,dates);near(r.activeReturn,p.at(-1)-b.curve.at(-1));assert.ok(r.monthly[0].partial);assert.equal(r.monthly[0].forecast,null);
 for(const m of r.monthly){const a=d.indexOf(m.start),z=d.indexOf(m.end);near(m.activeReturn,p[z]/p[a]-b.curve[z]/b.curve[a]);}
 const identical=benchmarkResults('SPY',d,b.curve,b,f,dates);near(identical.realizedMonthly,0);near(identical.activeReturn,0);
});
test('joint model preserves the tradable universe and uses no future observations',()=>{
 const asOf=dates[300],forecast={asOf,tickers:['A','B'],references:[],expertWeights:[]},settings={riskEstimator:'Ledoit–Wolf',academic:null,selected:[],shrinkage:null,options:{sessions:21,weighting:'Equal-weight'}};
 const a=benchmarkRiskModel(payload,forecast,[.5,.5],'SPY',settings);assert.deepEqual(a.forecast.tickers,['A','B']);assert.equal(a.benchmark.covariance.length,2);
 const p=structuredClone(payload);for(const s of Object.values(p.series))for(const point of s.points)if(point.date>asOf)point.close*=100;
 const b=benchmarkRiskModel(p,forecast,[.5,.5],'SPY',settings);assert.deepEqual(a,b);assert.ok(trackingVariance([.5,.5],a.forecast.covarianceMatrix,a.benchmark)>=0);
});
test('historical allocation benchmark never resets to strategy trades; monthly forecasts precede outcomes',async()=>{
 const d=dates.slice(-48),seen=[];
 const model=(date,weights,context)=>{seen.push({date,weights:weights.slice(),context:structuredClone(context)});return {...base,current:weights,positionCap:.6,trackingBenchmark:trackingRisk(base.covariance,context.benchmarkWeights)};};
 const r=await backtestOptimizer(payload,['A','B'],d[0],d.at(-1),[.9,.1],policy,model,undefined,'Current allocation');
 assert.ok(r.events.some(e=>e.status==='Traded'));const expected=benchmarkPath(payload,['A','B'],[.9,.1],'Current allocation',d);
 assert.deepEqual(r.benchmark.curve,expected.curve);
 for(const point of seen)assert.deepEqual(point.context.benchmarkWeights,expected.weightsHistory[d.indexOf(point.date)]);
 for(const m of r.benchmark.monthly){assert.equal(m.forecastDate,m.start);assert.ok(m.forecast!==null);assert.ok(m.forecastDate<m.end);}
 const changed=structuredClone(payload);changed.series.A.points.at(-1).close*=4;
 const b=await backtestOptimizer(changed,['A','B'],d[0],d.at(-1),[.9,.1],policy,model,undefined,'Current allocation');
 assert.deepEqual(r.benchmark.monthly.map(m=>m.forecast),b.benchmark.monthly.map(m=>m.forecast));assert.deepEqual(r.events,b.events);
});
test('monthly forecast is produced even with no rebalance, and unavailable forecasts remain gaps',async()=>{
 const d=dates.slice(-48),model=(date,w,context)=>{if(context.sessions===21)throw Error('Insufficient model history');return {...base,objective:'Minimum volatility',current:w};};
 const r=await backtestOptimizer(payload,['A','B'],d[0],d.at(-1),[.5,.5],{...policy,interval:'Once'},model,undefined,'SPY');
 assert.equal(r.decisions,1);assert.ok(r.benchmark.monthly.length>=2);assert.ok(r.benchmark.monthly.every(m=>m.forecast===null&&m.forecastError==='Insufficient model history'));assert.ok(r.benchmark.monthly.some(m=>m.realized!==null));
});
test('tracking-error cost gate allows lower active risk even when total risk rises',async()=>{
 const d=dates.slice(-15),model=(date,w)=>({...base,current:w,trackingBenchmark:trackingRisk(base.covariance,[0,1])});
 const r=await backtestOptimizer(payload,['A','B'],d[0],d.at(-1),[1,0],{...policy,interval:'Once',costGate:true,costBps:5},model,undefined,'SPY');
 const trade=r.events.find(e=>e.status==='Traded');assert.ok(trade);
 assert.ok(trade.forecastVolatility>trade.currentVolatility);
 assert.ok(trade.riskBenefit>trade.estimatedCost);
 near(trade.weights[1],1,2e-6);
});
test('CSV preserves benchmark, dates, numeric precision, zero risk and missing forecasts',()=>{
 const d=dates.slice(-45),b=benchmarkPath(payload,['A','B'],[.5,.5],'SPY',d);
 const result=benchmarkResults('SPY',d,b.curve,b,new Map(),dates),csv=benchmarkMonthlyCsv(result).split('\n').map(row=>row.split(','));
 assert.equal(csv.length,result.monthly.length+1);
 for(let i=1;i<csv.length;i++){
  const row=csv[i],m=result.monthly[i-1];assert.equal(row.length,csv[0].length);
  assert.equal(row[0],'SPY');assert.equal(row[1],m.month);assert.equal(row[2],m.forecastDate);assert.equal(row[3],'');
  assert.equal(row[4],m.realized===null?'':'0');near(Number(row[5]),m.portfolioReturn);near(Number(row[6]),m.benchmarkReturn);assert.equal(row[7],'0');
  assert.equal(Number(row[8]),m.observations);assert.equal(row[9],String(m.partial));
 }
});
