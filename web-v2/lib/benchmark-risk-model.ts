import {buildCovarianceForecast,type CovarianceForecastAnalytics,type MarketPayload} from './analytics.ts';
import {academicRisk,type AcademicFactors} from './academic-factors.ts';
import {alternativeRisk,type RiskEstimator} from './shrinkage-risk.ts';
import {summarizeCovariance} from './covariance-comparison.ts';
import type {ForecastOptions} from './forecast-horizon.ts';
import {benchmarkTicker,trackingRisk,type BenchmarkId,type TrackingRisk} from './tracking-benchmark.ts';

export type BenchmarkModelSettings={riskEstimator:RiskEstimator;academic:AcademicFactors|null;named?:number[];selected:number[];shrinkage:number|null;options:ForecastOptions};
/** Fit the assets and ETF jointly. Benchmark-only assets are never solver variables. */
export function benchmarkRiskModel(payload:MarketPayload,base:CovarianceForecastAnalytics,weights:number[],id:BenchmarkId,settings:BenchmarkModelSettings){
  const etf=benchmarkTicker(id),tickers=[...base.tickers];
  if(etf&&!tickers.includes(etf))tickers.push(etf);
  if(etf&&(!payload.series[etf]||payload.series[etf].currency&&payload.series[etf].currency!=='USD'))throw Error(`USD benchmark history is unavailable for ${etf}.`);
  const allWeights=tickers.map((_,i)=>weights[i]??0),holdings=tickers.map((ticker,i)=>({ticker,value:allWeights[i]}));
  holdings.push({ticker:'CASH',value:1-allWeights.reduce((s,w)=>s+w,0)});
  const jointBase=settings.riskEstimator==='CM-IEWMA'?buildCovarianceForecast(payload,holdings,base.asOf,true,false):{...base,tickers};
  if(!jointBase||jointBase.asOf!==base.asOf||jointBase.tickers.join('|')!==tickers.join('|'))throw Error('The joint benchmark model needs complete history through the forecast date.');
  const choice:ReturnType<typeof alternativeRisk>&Partial<Pick<ReturnType<typeof academicRisk>,'factors'|'specificVolatility'>>=settings.riskEstimator==='Fama–French 5 + momentum'
    ?academicRisk(payload,jointBase,allWeights,settings.academic!,settings.named,settings.selected,settings.shrinkage,settings.options,false)
    :alternativeRisk(payload,jointBase,allWeights,settings.riskEstimator,settings.selected,settings.shrinkage,settings.named);
  const n=weights.length,slice=(matrix:number[][])=>matrix.slice(0,n).map(row=>row.slice(0,n)),matrix=slice(choice.forecast.covarianceMatrix);
  const joint=choice.forecast.covarianceMatrix,j=etf?tickers.indexOf(etf):-1;
  const benchmark:TrackingRisk|undefined=etf?{covariance:joint.slice(0,n).map(row=>row[j]),variance:joint[j][j]}:undefined;
  const forecast:CovarianceForecastAnalytics={...choice.forecast,tickers:base.tickers,...summarizeCovariance(matrix,base.tickers,weights),riskBreakdown:choice.forecast.riskBreakdown?{common:slice(choice.forecast.riskBreakdown.common),residual:slice(choice.forecast.riskBreakdown.residual)}:undefined,marketBetas:choice.forecast.marketBetas?.slice(0,n)};
  return {forecast,benchmark,components:choice.components.map(f=>({...f,values:f.values.slice(0,n)})),factors:choice.factors?.map(f=>({...f,values:f.values.slice(0,n)})),specificVolatility:choice.specificVolatility?.slice(0,n)};
}
export function allocationBenchmarkRisk(id:BenchmarkId,covariance:number[][],current:number[],fixed?:number[]) {
  return trackingRisk(covariance,fixed??(id==='Equal weight'?current.map(()=>1/current.length):current));
}
