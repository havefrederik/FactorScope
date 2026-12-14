import type {MarketPayload,CovarianceForecastAnalytics,PortfolioAnalytics} from './analytics.ts';
import type {ExamplePortfolioResult} from './example-portfolio.ts';
import {benchmarkRiskModel,allocationBenchmarkRisk,type BenchmarkModelSettings} from './benchmark-risk-model.ts';
import {benchmarkPath,benchmarkResults,benchmarkTicker,trackingVariance,type BenchmarkId} from './tracking-benchmark.ts';

export type MonitoringHoldings={tickers:string[];dates:string[];weights:number[][]};
export type MonitoringHistory={dates:string[];curve:number[];holdings?:MonitoringHoldings;carry?:{borrowRate:number;financingRate:number}};

/** Preserve only the dated allocations used by monthly monitoring, not a second daily account. */
export function monitoringSnapshots(tickers:string[],dates:string[],weights:number[][]):MonitoringHoldings{
  return {tickers:[...tickers],dates:dates.filter((_,i)=>i===0||i===dates.length-1||dates[i].slice(0,7)!==dates[i+1].slice(0,7)),weights:weights.filter((_,i)=>i===0||i===dates.length-1||dates[i].slice(0,7)!==dates[i+1].slice(0,7)).map(w=>w.slice())};
}

export function portfolioMonitoringHistory(payload:MarketPayload,analytics:PortfolioAnalytics,history?:ExamplePortfolioResult|null):MonitoringHistory{
  if(history){
    const days=new Map(history.days.map(day=>[day.date,day]));
    const weights=analytics.dates.map(date=>{const day=days.get(date);if(!day||!(day.nav>0))throw Error('Dated portfolio holdings are unavailable.');return day.values.map(v=>v/day.nav);});
    return {dates:analytics.dates,curve:analytics.curve,holdings:monitoringSnapshots(history.tickers,analytics.dates,weights)};
  }
  // buildAnalytics treats position.weight as the allocation at the first close.
  const positions=analytics.positions,prices=positions.map(p=>new Map(payload.series[p.ticker]?.points.map(q=>[q.date,q.close])??[]));
  const weights=analytics.dates.map((date,i)=>positions.map((p,j)=>p.weight*prices[j].get(date)!/prices[j].get(analytics.dates[0])!/(analytics.curve[i]/analytics.curve[0])));
  if(!positions.length||weights.some(w=>w.some(v=>!Number.isFinite(v))))return {dates:analytics.dates,curve:analytics.curve};
  return {dates:analytics.dates,curve:analytics.curve,holdings:monitoringSnapshots(positions.map(p=>p.ticker),analytics.dates,weights)};
}

/** Read-only analysis: never calls the optimizer or changes a saved account. */
export async function monitorBenchmark(payload:MarketPayload,history:MonitoringHistory,id:BenchmarkId,settings:BenchmarkModelSettings,onProgress?:(fraction:number)=>void,signal?:AbortSignal){
  const {dates,curve,holdings}=history;
  if(dates.length<3||dates.length!==curve.length)throw Error('At least three matching portfolio dates are required.');
  const snapshots=new Map(holdings?.dates.map((d,i)=>[d,holdings.weights[i]])??[]),initial=snapshots.get(dates[0]);
  if(!benchmarkTicker(id)&&(!holdings||!initial))throw Error('This saved run has no starting holdings. Select an ETF benchmark.');
  const path=benchmarkPath(payload,holdings?.tickers??[],initial??[],id,dates,history.carry);
  const monthly=new Map<string,{date:string;value:number|null;error?:string;note?:string}>();
  const checkpoints=dates.map((date,i)=>({date,i})).filter(({date,i})=>i<dates.length-1&&(i===0||date.slice(0,7)!==dates[i+1].slice(0,7)));
  for(let k=0;k<checkpoints.length;k++){
    if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
    const {date,i}=checkpoints[k],month=dates[i+1].slice(0,7),weights=snapshots.get(date);
    try{
      if(!holdings||!weights)throw Error('Dated holdings were not saved; realized results remain available.');
      if(weights.length!==holdings.tickers.length||weights.some(w=>!Number.isFinite(w)))throw Error('Dated holdings are invalid.');
      const reference=benchmarkTicker(id)?null:path.weightsHistory[i];
      // Include held names and allocation-benchmark names; inactive candidates need no risk history.
      const held=weights.map((_,j)=>j).filter(j=>Math.abs(weights[j])>1e-12||Math.abs(reference?.[j]??0)>1e-12);
      const periods=settings.riskEstimator==='CM-IEWMA'?64:253;
      const calendar=(payload.series[benchmarkTicker(id)??'SPY']?.points??[]).filter(p=>p.date<=date).map(p=>p.date).slice(-periods);
      if(calendar.length<periods||calendar.at(-1)!==date)throw Error(`The risk model needs ${periods-1} daily returns through ${date}.`);
      const excluded=held.filter(j=>{const series=payload.series[holdings.tickers[j]],prices=new Map(series?.points.filter(p=>p.date<=date).map(p=>[p.date,p.close])??[]);return series?.currency&&series.currency!=='USD'||calendar.some(d=>!(prices.get(d)!>0));});
      const indices=held.filter(j=>!excluded.includes(j));
      const gross=(w:number[])=>100*excluded.reduce((s,j)=>s+Math.abs(w[j]??0),0);
      const note=excluded.length?`Forecast excludes ${excluded.map(j=>holdings.tickers[j]).join(', ')}; excluded gross weight: portfolio ${gross(weights).toFixed(2)}%, benchmark ${gross(reference??[]).toFixed(2)}%. Other weights unchanged.`:undefined;
      const etf=benchmarkTicker(id);
      if(!indices.length&&!etf){monthly.set(month,{date,value:excluded.length?null:0,note,error:excluded.length?'No covered positions remain for this forecast.':undefined});continue;}
      const tickers=indices.length?indices.map(j=>holdings.tickers[j]):[etf!],w=indices.length?indices.map(j=>weights[j]):[0];
      const base={asOf:date,tickers} as CovarianceForecastAnalytics;
      const model=benchmarkRiskModel(payload,base,w,id,settings);
      const risk=model.benchmark??allocationBenchmarkRisk(id,model.forecast.covarianceMatrix,w,indices.map(j=>reference![j]));
      monthly.set(month,{date,value:Math.sqrt(trackingVariance(w,model.forecast.covarianceMatrix,risk)*21/252),note});
    }catch(error){monthly.set(month,{date,value:null,error:error instanceof Error?error.message:'Forecast unavailable.'});}
    onProgress?.((k+1)/checkpoints.length);
    await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  return benchmarkResults(id,dates,curve,path,monthly,payload.series.SPY?.points.map(p=>p.date)??dates);
}
