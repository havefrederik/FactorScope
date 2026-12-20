import type {MarketPayload, CovarianceForecastAnalytics, AnalyticsHolding} from './analytics.ts';
import {benchmarkRiskModel, allocationBenchmarkRisk} from './benchmark-risk-model.ts';
import type {MonitoringHistory} from './benchmark-monitor.ts';
import {benchmarkPath, benchmarkTicker, type BenchmarkId, type TrackingRisk} from './tracking-benchmark.ts';
import {defaultRiskEstimator} from './default-risk.ts';
import {defaultForecastOptions} from './forecast-horizon.ts';

export type BetaEstimator = typeof defaultRiskEstimator | 'Ledoit–Wolf' | 'CM-IEWMA';
export type BetaBook = {asOf:string; weights:Record<string,number>};
export type BetaRequest = {
  payload:MarketPayload; book:BetaBook; benchmark:BenchmarkId; model:BetaEstimator;
  history?:MonitoringHistory;
};
export type BetaReport = {
  benchmark:BenchmarkId; asOf:string; start:string; observations:number; sessions:number;
  historical:number|null; predicted:number|null; byTicker:Record<string,number>;
  grossCoverage:number|null; excluded:string[]; forecastError?:string;
};
export const betaReferenceName = (id:BenchmarkId) =>
  benchmarkTicker(id) ?? (id==='Current allocation'?'Starting portfolio':'Equal weight');

export function currentBetaBook(holdings:AnalyticsHolding[], asOf:string):BetaBook {
  const capital=holdings.reduce((sum,h)=>sum+h.value,0);
  if(!Number.isFinite(capital)||capital<=0)throw Error('Beta requires positive portfolio capital.');
  const stocks=holdings.filter(h=>h.ticker!=='CASH'&&h.value!==0);
  return {asOf,weights:Object.fromEntries(stocks.map(h=>[h.ticker,h.value/capital]))};
}

export function savedBetaBook(history:MonitoringHistory):BetaBook {
  const {holdings,dates}=history, asOf=dates.at(-1);
  const weights=asOf&&holdings?.weights[holdings.dates.indexOf(asOf)];
  if(!asOf||!holdings||!weights||weights.length!==holdings.tickers.length)
    throw Error('This run has no closing holdings for beta estimation.');
  return {asOf,weights:Object.fromEntries(holdings.tickers.map((ticker,i)=>[ticker,weights[i]]))};
}

const dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
const center=(r:number[])=>{
  const mean=r.reduce((a,b)=>a+b,0)/r.length;
  return r.map(v=>v-mean);
};

/** OLS slope with intercept. A constant benchmark has undefined beta. */
export function historicalBeta(portfolio:number[], benchmark:number[]):number|null {
  if(portfolio.length!==benchmark.length||portfolio.length<2||!portfolio.every(Number.isFinite)||!benchmark.every(Number.isFinite))
    throw Error('Beta requires matching finite daily returns.');
  const x=center(benchmark),ss=dot(x,x);
  return ss>1e-20?dot(center(portfolio),x)/ss:null;
}

/** The joint risk model supplies cov(r_i, r_b) and var(r_b) in the same units. */
export function predictedBetas(risk:TrackingRisk,weights:number[]) {
  if(!Number.isFinite(risk.variance)||risk.variance< -1e-14||weights.length!==risk.covariance.length||
    !weights.every(Number.isFinite)||!risk.covariance.every(Number.isFinite))throw Error('Invalid benchmark covariance.');
  if(risk.variance<=1e-14)return null;
  const stocks=risk.covariance.map(c=>c/risk.variance);
  return {stocks,portfolio:dot(weights,stocks)};
}

// A buy-and-hold reference drifts from its starting weights independently of portfolio trades.
function referenceWeights({benchmark,history,payload,book}:BetaRequest):Record<string,number>{
  const etf=benchmarkTicker(benchmark);
  if(etf)return {[etf]:1};
  const holdings=history?.holdings, dates=history?.dates.filter(d=>d<=book.asOf);
  if(!dates||dates.at(-1)!==book.asOf||!holdings)throw Error('No benchmark allocation on the holdings date.');
  const first=holdings.weights[holdings.dates.indexOf(dates[0])];
  if(!first)throw Error('Starting holdings are unavailable.');
  const path=benchmarkPath(payload,holdings.tickers,first,benchmark,dates,history?.carry);
  const last=path.weightsHistory.at(-1)!;
  return Object.fromEntries(holdings.tickers.map((t,i)=>[t,last[i]]));
}

export function compareBeta(request:BetaRequest):BetaReport {
  const {payload,book,benchmark,model}=request, {asOf,weights}=book;
  const reference=referenceWeights(request),etf=benchmarkTicker(benchmark);
  const entries=Object.entries(weights).filter(([t,w])=>t!=='CASH'&&w!==0);
  if(entries.some(([,w])=>!Number.isFinite(w)))throw Error('Invalid holding weights.');
  const needed=new Set([...entries.map(([t])=>t),...Object.keys(reference).filter(t=>reference[t]!==0)]);
  const calendar=(payload.academicFactors?.rows??payload.series.SPY?.points??[]).filter(r=>r.date<=asOf).map(r=>r.date);
  const dates=calendar.slice(-253);
  if(dates.length!==253||dates[252]!==asOf)throw Error('Beta needs 252 aligned daily returns through the holdings date.');
  const series=new Map<string,number[]>(),excluded:string[]=[];
  for(const ticker of needed){
    const stock=payload.series[ticker],points=stock?.points.filter(p=>p.date<=asOf).slice(-253);
    if(!points||points.length!==253||stock.currency&&stock.currency!=='USD'||
      points.some((p,i)=>p.date!==dates[i]||!Number.isFinite(p.close)||p.close<=0)){
      if(reference[ticker])throw Error(`Benchmark beta requires 252 aligned USD returns for ${ticker}.`);
      excluded.push(ticker);
      continue;
    }
    series.set(ticker,points.slice(1).map((p,i)=>p.close/points[i].close-1));
  }
  const gross=entries.reduce((s,[,w])=>s+Math.abs(w),0);
  const covered=entries.reduce((s,[t,w])=>s+(series.has(t)?Math.abs(w):0),0);
  if(gross>0&&!covered)throw Error('No portfolio positions have enough history for beta.');
  const returns=(w:Record<string,number>)=>dates.slice(1).map((_,i)=>{
    let sum=0;
    for(const [ticker,r] of series)sum+=(w[ticker]??0)*r[i];
    return sum;
  });
  const result:BetaReport={benchmark,asOf,start:dates[0],observations:252,sessions:defaultForecastOptions.sessions,
    historical:historicalBeta(returns(weights),returns(reference)),predicted:null,byTicker:{},
    grossCoverage:gross?covered/gross:null,excluded};
  // Keep the historical estimate available when a longer forecast warm-up is missing.
  try{
    if(!Object.values(reference).some(Boolean))throw Error('A cash-only benchmark has zero modeled variance.');
    const tickers=[...series.keys()].filter(t=>!etf||t!==etf||weights[t]);
    if(!tickers.length&&etf)tickers.push(etf);
    const w=tickers.map(t=>weights[t]??0);
    if(model==='CM-IEWMA'){
      const eligible=[...series.keys()];
      const aligned=calendar.slice(-502);
      if(aligned.length<502||eligible.some(t=>{
        const pts=payload.series[t].points.filter(p=>p.date<=asOf).slice(-502);
        return pts.length!==502||pts.some((p,i)=>p.date!==aligned[i]||!(p.close>0)||!Number.isFinite(p.close));
      }))throw Error('CM-IEWMA needs 501 aligned daily returns for the covered holdings and benchmark.');
    }
    const fit=benchmarkRiskModel(payload,{asOf,tickers} as CovarianceForecastAnalytics,w,benchmark,{
      riskEstimator:model,academic:payload.academicFactors??null,selected:[],shrinkage:null,options:defaultForecastOptions
    });
    const target=fit.benchmark??allocationBenchmarkRisk(benchmark,fit.forecast.covarianceMatrix,w,tickers.map(t=>reference[t]??0));
    const beta=predictedBetas(target,w);
    if(!beta)throw Error('Benchmark forecast variance is zero.');
    result.predicted=beta.portfolio;
    result.byTicker=Object.fromEntries(tickers.map((t,i)=>[t,beta.stocks[i]]));
  }catch(error){result.forecastError=error instanceof Error?error.message:'Benchmark forecast unavailable.';}
  return result;
}
