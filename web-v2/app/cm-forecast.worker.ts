import {buildCovarianceForecast,type AnalyticsHolding,type CovarianceForecastAnalytics,type MarketPayload} from '../lib/analytics.ts';
import {buildConstructionFactors} from '../lib/portfolio-construction.ts';

export type ForecastRequest = {
  payload:MarketPayload;
  holdings:AnalyticsHolding[];
  date?:string;
  mode:'optimizer'|'matrix';
};
export type ForecastResult = {
  forecast:CovarianceForecastAnalytics;
  constraints?:ReturnType<typeof buildConstructionFactors>;
};
export type ForecastMessage = {result:ForecastResult}|{error:string};

const scope=self as unknown as {
  onmessage:(event:MessageEvent<ForecastRequest>)=>void;
  postMessage:(value:ForecastMessage)=>void;
};
scope.onmessage=({data:{payload,holdings,date,mode}})=>{
  try {
    const forecast=buildCovarianceForecast(payload,holdings,date,mode==='optimizer',mode==='matrix');
    if(!forecast)throw Error('CM-IEWMA needs at least 501 overlapping daily returns. Choose a later date or another model.');
    // Exposures are for constraints only. They never enter the covariance fit.
    const constraints=mode==='optimizer'?buildConstructionFactors(payload,forecast):undefined;
    scope.postMessage({result:{forecast,constraints}});
  }catch(error){
    scope.postMessage({error:error instanceof Error?error.message:'CM-IEWMA forecast failed.'});
  }
};
