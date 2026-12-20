import {buildCovarianceForecast,type CovarianceForecastAnalytics,type MarketPayload} from './analytics.ts';
import {academicRisk,type AcademicFactors} from './academic-factors.ts';
import {alternativeRisk,type RiskEstimator} from './shrinkage-risk.ts';
import type {ForecastOptions} from './forecast-horizon.ts';

export type PortfolioModelSettings={riskEstimator:RiskEstimator;academic:AcademicFactors|null;named?:number[];selected:number[];shrinkage:number|null;options:ForecastOptions};

/** Fit the investment universe only. Monitoring benchmarks are not model inputs. */
export function portfolioRiskModel(payload:MarketPayload,base:CovarianceForecastAnalytics,weights:number[],settings:PortfolioModelSettings):ReturnType<typeof alternativeRisk>&Partial<Pick<ReturnType<typeof academicRisk>,'factors'|'specificVolatility'>>{
  const holdings=base.tickers.map((ticker,i)=>({ticker,value:weights[i]}));
  holdings.push({ticker:'CASH',value:1-weights.reduce((sum,w)=>sum+w,0)});
  const dated=settings.riskEstimator==='CM-IEWMA'?buildCovarianceForecast(payload,holdings,base.asOf,true,false):base;
  if(!dated||dated.asOf!==base.asOf||dated.tickers.join('|')!==base.tickers.join('|'))throw Error('The risk model needs complete history through the forecast date.');
  return settings.riskEstimator==='Fama–French 5 + momentum'
    ?academicRisk(payload,dated,weights,settings.academic!,settings.named,settings.selected,settings.shrinkage,settings.options)
    :alternativeRisk(payload,dated,weights,settings.riskEstimator,settings.selected,settings.shrinkage,settings.named);
}
