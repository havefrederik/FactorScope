import type {AnalyticsHolding,CovarianceForecastAnalytics,MarketPayload} from './analytics.ts';
import {academicRisk} from './academic-factors.ts';
import {defaultForecastOptions,type ForecastOptions} from './forecast-horizon.ts';
import {summarizeCovariance} from './covariance-comparison.ts';

export const defaultRiskEstimator='Fama–French 5 + momentum' as const;

/** Require adjacent closes on the factor calendar. Dropping an interior
 * session would compare a multi-day stock return to a daily factor return. */
export function factorWindow(payload:MarketPayload, requested:string, tickers:string[]) {
  const rows=payload.academicFactors?.rows.filter(r=>r.date<=requested).slice(-253);
  if(!rows||rows.length<253)throw Error('The model needs 252 aligned daily returns. Choose a later date.');
  const asOf=rows[252].date;
  const prices=new Map<string,number[]>(),missing:string[]=[];
  for(const ticker of new Set(tickers)){
    const series=payload.series[ticker];
    const points=series?.points.filter(p=>p.date<=asOf).slice(-253);
    if(!points||series.currency&&series.currency!=='USD'||points.length!==253||
       points.some((p,i)=>p.date!==rows[i].date||!Number.isFinite(p.close)||p.close<=0)){
      missing.push(ticker);
    }else prices.set(ticker,points.map(p=>p.close));
  }
  return {asOf,rows,prices,missing,tickers:[...prices.keys()]};
}

// The replay also needs the fitted loadings to measure subsequent residual P&L.
export function fitPublishedRisk(payload:MarketPayload,tickers:string[],weights:number[],asOf:string,options:ForecastOptions=defaultForecastOptions) {
  return academicRisk(payload,{tickers,asOf,references:[]},weights,payload.academicFactors!,undefined,[],null,options,false);
}

export function defaultRiskForecast(payload:MarketPayload,holdings:AnalyticsHolding[],date?:string,
    includeCandidates=false, options:ForecastOptions=defaultForecastOptions, withReferences=false):CovarianceForecastAnalytics{
  const capital=holdings.reduce((a,h)=>a+h.value,0);
  if(!(capital>0)||!Number.isFinite(capital))throw Error('Positive portfolio capital is required.');
  const stocks=holdings.filter(h=>h.ticker!=='CASH'&&(includeCandidates||h.value!==0));
  const {tickers,asOf,rows,prices}=factorWindow(payload,date||payload.asOf||payload.academicFactors?.through||'',stocks.map(h=>h.ticker));
  const weights=tickers.map(t=>stocks.find(h=>h.ticker===t)!.value/capital);
  if(!tickers.length||(!includeCandidates&&!weights.some(Boolean)))throw Error('No held stocks have 252 aligned returns on this date.');
  const estimate=(end:string)=>fitPublishedRisk(payload,tickers,weights,end,options).forecast;
  const forecast:CovarianceForecastAnalytics=estimate(asOf);
  if(withReferences){
    // Historical references use the same positions and daily excess-return units.
    for(const n of [63,126,252]){
      const centered=tickers.map(t=>{
        const p=prices.get(t)!;
        const r=rows.slice(253-n).map((row,i)=>p[253-n+i]/p[252-n+i]-1-row.rf);
        const mean=r.reduce((a,b)=>a+b,0)/n;
        return r.map(v=>v-mean);
      });
      const matrix=centered.map(x=>centered.map(y=>252*x.reduce((s,v,i)=>s+v*y[i],0)/(n-1)));
      forecast.references.push({id:'historical-'+n,label:n+'-session historical estimate',asOf,startDate:rows[252-n].date,observations:n,...summarizeCovariance(matrix,tickers,weights)});
    }
    const previous=rows[251].date;
    if(payload.academicFactors!.rows[0].date<rows[0].date && !factorWindow(payload,previous,tickers).missing.length)
      forecast.references.push({...estimate(previous),id:'previous',label:'Previous-session forecast',startDate:null});
  }
  return forecast;
}
