import test from 'node:test';
import assert from 'node:assert/strict';
import {compareBeta,historicalBeta,predictedBetas,currentBetaBook,savedBetaBook} from '../lib/benchmark-beta.ts';
import {academicRisk} from '../lib/academic-factors.ts';
import {trackingRisk} from '../lib/tracking-benchmark.ts';
import {defaultRiskEstimator,defaultRiskForecast} from '../lib/default-risk.ts';
import {defaultForecastOptions,responsiveCovariance} from '../lib/forecast-horizon.ts';
import {forecastAllocation,portfolioRiskSummary,positionForecast} from '../lib/portfolio-risk-summary.ts';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} != ${y}`);
function fixture(){
  let seed=127;
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32-.5)*.02;
  const rows=Array.from({length:555},(_,i)=>{
    const m=noise();
    return {date:new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10),values:[m,.65*m+noise(),noise(),noise(),noise(),noise()],rf:.0001};
  });
  const series={};
  for(const ticker of ['A','B','SPY','IWM','BIL']){
    let price=100;
    series[ticker]={currency:'USD',points:rows.map(({date,values:[m,s]})=>{
      const r=({A:.8*m+.7*s+noise(),B:-.3*m+noise(),SPY:m+.2*s+.2*noise(),IWM:s+noise(),BIL:.0001})[ticker];
      return {date,close:price*=1+r};
    })};
  }
  const asOf=rows[530].date;
  const payload={asOf,series,academicFactors:{names:['Mkt','SMB','HML','RMW','CMA','Mom'],rows,through:rows.at(-1).date}};
  return {payload,book:{asOf,weights:{A:.7,B:-.2}},benchmark:'SPY',model:defaultRiskEstimator};
}

test('historical beta includes an intercept and predicted beta uses signed covariance and consistent units',()=>{
  near(historicalBeta([.01,.03,.05],[0,.01,.02]),2);
  assert.equal(historicalBeta([1,2],[5,5]),null);
  assert.equal(predictedBetas({covariance:[0],variance:0},[1]),null);
  assert.throws(()=>predictedBetas({covariance:[0],variance:-.1},[1]),/Invalid/);
  const c=[[4,1],[1,2]],b=[.4,.6];
  near(predictedBetas(trackingRisk(c,b),b).portfolio,1);
  near(predictedBetas(trackingRisk(c,[1,0]),[.5,-.4]).portfolio,.4);
  near(predictedBetas(trackingRisk(c.map(r=>r.map(v=>v*252)),[1,0]),[.5,-.4]).portfolio,.4);
});

test('predicted market beta reconciles signed positions to Overview using only Mkt−RF and the other French factors',()=>{
  const req=fixture(),{payload,book:{asOf}}=req;
  const holdings=[{ticker:'A',value:70},{ticker:'B',value:-20},{ticker:'OUT',value:12},{ticker:'CASH',value:38}];
  const forecast=defaultRiskForecast(payload,holdings,asOf);
  assert.equal(forecast.marketBetaLabel,'French market excess return');
  assert.equal(forecast.forecastSessions,5);
  const {factors}=academicRisk(payload,{asOf,tickers:['A','B'],references:[]},[.7,-.2],
    payload.academicFactors,undefined,[],null,defaultForecastOptions);
  const history=payload.academicFactors.rows.filter(r=>r.date<=asOf);
  const F=responsiveCovariance(factors.map((_,k)=>history.map(r=>r.values[k])),5,3);
  const expected=forecast.tickers.map((_,i)=>factors.reduce((sum,f,k)=>sum+f.values[i]*F[k][0],0)/F[0][0]);
  assert.ok(Math.abs(expected[0]-factors[0].values[0])>.05); // correlated size factor
  const {rows}=positionForecast(holdings,100,forecast);
  for(const [i,t] of forecast.tickers.entries())near(rows.find(r=>r.holding.ticker===t).beta,expected[i]);
  assert.equal(rows.find(r=>r.holding.ticker==='OUT').beta,null);
  const {weights,excluded}=forecastAllocation(holdings,100,forecast);
  const summary=portfolioRiskSummary(forecast,weights,100,'capital',excluded);
  near(summary.beta,.7*expected[0]-.2*expected[1]);
  near(summary.beta,rows.reduce((s,r)=>s+r.weight*(r.beta??0),0));
  near(summary.dollarBeta,100*summary.beta);
  near(portfolioRiskSummary(forecast,weights,100,'gross',excluded).beta,summary.beta/1.02);
  const spy=compareBeta(req),iwm=compareBeta({...req,benchmark:'IWM'});
  assert.notEqual(spy.predicted,iwm.predicted);
  assert.ok([spy,iwm].every(x=>Math.abs(x.predicted-summary.beta)>.001));
  delete payload.series.SPY;
  delete payload.series.IWM;
  for(const row of payload.academicFactors.rows)if(row.date>asOf)row.values.fill(100);
  assert.deepEqual(defaultRiskForecast(payload,holdings,asOf).marketBetas,forecast.marketBetas);
});

test('same snapshot and ETF enter historical and predicted beta, including the ETF residual',()=>{
  const req=fixture(),{payload,book}=req;
  const result=compareBeta(req);
  const {forecast,factors}=academicRisk(payload,{asOf:book.asOf,tickers:['A','B','SPY'],references:[]},[.7,-.2,0],
    payload.academicFactors,undefined,[],null,defaultForecastOptions);
  const c=forecast.covarianceMatrix;
  near(result.predicted,(.7*c[0][2]-.2*c[1][2])/c[2][2]);
  near(result.predicted,.7*result.byTicker.A-.2*result.byTicker.B);
  assert.ok(Math.abs(result.byTicker.A-factors[0].values[0])>.05);
  assert.ok(Math.abs(result.byTicker.A-forecast.marketBetas[0])>.001);
  const returns=t=>{const p=payload.series[t].points.slice(278,531);return p.slice(1).map((q,i)=>q.close/p[i].close-1);};
  near(result.historical,historicalBeta(returns('A').map((v,i)=>.7*v-.2*returns('B')[i]),returns('SPY')));
  assert.equal(result.observations,252);
  assert.equal(result.sessions,5);
  assert.equal(result.start,payload.series.SPY.points[278].date);
  assert.notEqual(result.predicted,compareBeta({...req,benchmark:'IWM'}).predicted);
});

test('changing future stock or factor returns cannot change either estimate for any benchmark model',()=>{
  for(const model of [defaultRiskEstimator,'Ledoit–Wolf','CM-IEWMA']){
    const req={...fixture(),model};
    const before=compareBeta(req);
    assert.ok(Number.isFinite(before.predicted));
    for(const stock of Object.values(req.payload.series))for(const point of stock.points)if(point.date>req.book.asOf)point.close*=99;
    for(const row of req.payload.academicFactors.rows)if(row.date>req.book.asOf)row.values=row.values.map(x=>200*x);
    assert.deepEqual(compareBeta(req),before);
    const self=compareBeta({...req,book:{...req.book,weights:{SPY:1}}});
    near(self.predicted,1);
    near(self.historical,1);
  }
});

test('missing long and short positions leave capital and covered beta unchanged, no fallback on missing ETF',()=>{
  const req=fixture(),base=compareBeta(req);
  const positions=[{ticker:'A',value:70},{ticker:'B',value:-20},{ticker:'OUT',value:12},{ticker:'SHORT',value:-8},{ticker:'CASH',value:46}];
  const book=currentBetaBook(positions,req.book.asOf);
  const partial=compareBeta({...req,book});
  assert.deepEqual(partial.excluded,['OUT','SHORT']);
  near(partial.grossCoverage,.9/1.1);
  near(partial.predicted,base.predicted);
  near(partial.historical,base.historical);
  req.payload.series.IWM.points.splice(490,1);
  assert.throws(()=>compareBeta({...req,benchmark:'IWM'}),/IWM/);
  req.payload.series.SPY.currency='EUR';
  assert.throws(()=>compareBeta(req),/USD/);
});

test('saved runs use closing weights, allocation reference drifts separately and stale runs cannot borrow current holdings',()=>{
  const req=fixture(),a=req.payload.series.A.points,b=req.payload.series.B.points;
  const dates=a.slice(480,531).map(p=>p.date);
  const av=a[530].close/a[480].close,bv=b[530].close/b[480].close;
  const closing=[av/(av+bv),bv/(av+bv)];
  const history={dates,curve:dates.map(()=>1),holdings:{dates:[dates[0],dates.at(-1)],tickers:['A','B'],weights:[[.5,.5],closing]}};
  const book=savedBetaBook(history);
  for(const benchmark of ['Current allocation','Equal weight']){
    const res=compareBeta({...req,benchmark,history,book});
    near(res.predicted,1);near(res.historical,1);
  }
  history.holdings.dates.pop();
  assert.throws(()=>savedBetaBook(history),/closing holdings/);
});

test('short CM history leaves the historical comparison available and reports the missing warm-up',()=>{
  const req=fixture();
  req.payload.series.A.points.splice(0,120);
  const result=compareBeta({...req,model:'CM-IEWMA'});
  assert.equal(result.predicted,null);
  assert.ok(Number.isFinite(result.historical));
  assert.match(result.forecastError,/501/);
});
