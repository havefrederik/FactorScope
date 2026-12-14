import type {MarketPayload} from './analytics.ts';

export const benchmarkChoices = [
  {id:'SPY',label:'S&P 500 · SPY'},
  {id:'IWM',label:'Russell 2000 · IWM'},
  {id:'IWD',label:'Russell 1000 Value · IWD'},
  {id:'IWF',label:'Russell 1000 Growth · IWF'},
  {id:'Current allocation',label:'Starting portfolio · buy & hold'},
  {id:'Equal weight',label:'Equal-weight universe · buy & hold'},
] as const;
export type BenchmarkId = typeof benchmarkChoices[number]['id'];
export type TrackingRisk = {covariance:number[];variance:number};
export type MonthlyTracking = {month:string;start:string;end:string;observations:number;partial:boolean;forecastDate:string;forecast:number|null;forecastError?:string;forecastNote?:string;realized:number|null;portfolioReturn:number;benchmarkReturn:number;activeReturn:number};
export type BenchmarkResult = {id:BenchmarkId;label:string;initialWeights:Record<string,number>;dates:string[];curve:number[];relativeCurve:number[];monthly:MonthlyTracking[];realizedMonthly:number|null;activeReturn:number;relativeReturn:number};
export const benchmarkLabel=(id:BenchmarkId)=>benchmarkChoices.find(b=>b.id===id)!.label;
export const benchmarkTicker=(id:BenchmarkId)=>id==='Current allocation'||id==='Equal weight'?null:id;
export function validateBenchmark(id:unknown):BenchmarkId {
  if(!benchmarkChoices.some(b=>b.id===id))throw Error('Choose an available benchmark.');
  return id as BenchmarkId;
}
const dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
export function trackingRisk(covariance:number[][],weights:number[]):TrackingRisk {
  const cross=covariance.map(row=>dot(row,weights));
  return {covariance:cross,variance:dot(weights,cross)};
}
export function trackingVariance(weights:number[],covariance:number[][],benchmark:TrackingRisk) {
  if(weights.length!==benchmark.covariance.length||!Number.isFinite(benchmark.variance)||benchmark.variance<0)throw Error('Benchmark risk coverage is incomplete.');
  const v=dot(weights,covariance.map(row=>dot(row,weights)))-2*dot(weights,benchmark.covariance)+benchmark.variance;
  if(!Number.isFinite(v)||v < -1e-8)throw Error('The joint portfolio and benchmark covariance is invalid.');
  return Math.max(0,v);
}
/** Buy-and-hold benchmark; never resets to the strategy's subsequent allocation. */
export function benchmarkPath(payload:MarketPayload,tickers:string[],initial:number[],id:BenchmarkId,dates:string[],carry={borrowRate:0,financingRate:0}) {
  validateBenchmark(id);
  const etf=benchmarkTicker(id),symbols=etf?[etf]:tickers;
  const weights=etf?[1]:id==='Equal weight'?tickers.map(()=>1/tickers.length):initial.slice();
  if(!dates.length||!weights.length||weights.length!==symbols.length||weights.some(w=>!Number.isFinite(w)))throw Error('Benchmark starting allocation is invalid.');
  const cashWeight=1-weights.reduce((s,w)=>s+w,0);
  const maps=symbols.map((t,i)=>{
    const series=payload.series[t];
    if(weights[i]!==0&&series?.currency&&series.currency!=='USD')throw Error(`Benchmark ${t} must have USD prices.`);
    const map=new Map(series?.points.map(p=>[p.date,p.close])??[]);
    if(weights[i]!==0&&dates.some(d=>!(map.get(d)!>0)))throw Error(`Benchmark ${t} is missing adjusted prices in the test period. Choose another benchmark or date range.`);
    return map;
  });
  const cashMap=new Map(payload.series.BIL?.points.map(p=>[p.date,p.close])??[]);
  if(cashWeight>1e-12&&dates.some(d=>!(cashMap.get(d)!>0)))throw Error('Benchmark cash requires complete BIL prices.');
  let values=weights.slice(),cash=cashWeight;
  const curve=[1],weightsHistory=[weights.slice()];
  for(let d=1;d<dates.length;d++){
    values=values.map((v,i)=>v===0?0:v*maps[i].get(dates[d])!/maps[i].get(dates[d-1])!);
    cash*=cash>=0?(cash===0?1:cashMap.get(dates[d])!/cashMap.get(dates[d-1])!):1+carry.financingRate/252;
    cash-=values.reduce((s,v)=>s+Math.max(0,-v),0)*carry.borrowRate/252;
    const nav=cash+values.reduce((s,v)=>s+v,0);
    if(!(nav>0)||!Number.isFinite(nav))throw Error(`Benchmark capital is exhausted on ${dates[d]}.`);
    curve.push(nav);weightsHistory.push(values.map(v=>v/nav));
  }
  return {curve,weightsHistory,initialWeights:Object.fromEntries([...symbols.map((t,i)=>[t,weights[i]]),['CASH',cashWeight]])};
}
export function monthlyTrackingError(returns:number[]):number|null {
  if(returns.length<10)return null;
  const mean=returns.reduce((s,v)=>s+v,0)/returns.length;
  return Math.sqrt(21*returns.reduce((s,v)=>s+(v-mean)**2,0)/(returns.length-1));
}
export function benchmarkMonthlyCsv(result:BenchmarkResult):string {
  const rows=[['benchmark','month','forecast_as_of','forecast_te_21_sessions','realized_te_21_session_scale','portfolio_return','benchmark_return','active_return','daily_observations','partial_month','forecast_coverage','forecast_error'],
    ...result.monthly.map(m=>[result.id,m.month,m.forecastDate,m.forecast??'',m.realized??'',m.portfolioReturn,m.benchmarkReturn,m.activeReturn,m.observations,m.partial,m.forecastNote??'',m.forecastError??''])];
  return rows.map(row=>row.map(v=>/[",\n]/.test(String(v))?'"'+String(v).replaceAll('"','""')+'"':String(v)).join(',')).join('\n');
}
/** Daily active-return sample volatility, shown in 21-session units. */
export function benchmarkResults(id:BenchmarkId,dates:string[],portfolio:number[],benchmark:ReturnType<typeof benchmarkPath>,forecasts:Map<string,{date:string;value:number|null;error?:string;note?:string}>,calendar:string[]):BenchmarkResult {
  if(dates.length!==portfolio.length||dates.length!==benchmark.curve.length||portfolio.some(v=>!Number.isFinite(v)||v<=0))throw Error('Portfolio and benchmark dates must align.');
  const active=dates.slice(1).map((_,i)=>portfolio[i+1]/portfolio[i]-benchmark.curve[i+1]/benchmark.curve[i]);
  const groups=new Map<string,number[]>();
  dates.slice(1).forEach((date,i)=>{const month=date.slice(0,7);groups.set(month,[...(groups.get(month)??[]),i+1]);});
  const monthly=[...groups].map(([month,indices])=>{
    const first=indices[0],last=indices.at(-1)!,f=forecasts.get(month);
    const portfolioReturn=portfolio[last]/portfolio[first-1]-1,benchmarkReturn=benchmark.curve[last]/benchmark.curve[first-1]-1;
    const expected=calendar.filter(d=>d.slice(0,7)===month);
    // At a data cutoff within a month, the last weekday is not yet observed.
    const next=new Date(dates[last]+'T00:00:00Z');do{next.setUTCDate(next.getUTCDate()+1);}while(next.getUTCDay()===0||next.getUTCDay()===6);
    return {month,start:dates[first-1],end:dates[last],observations:indices.length,partial:dates[first]!==expected[0]||dates[last]!==expected.at(-1)||(calendar.at(-1)?.slice(0,7)===month&&next.toISOString().slice(0,7)===month),forecastDate:f?.date??dates[first-1],forecast:f?.value??null,forecastError:f?.error,forecastNote:f?.note,realized:monthlyTrackingError(indices.map(i=>active[i-1])),portfolioReturn,benchmarkReturn,activeReturn:portfolioReturn-benchmarkReturn};
  });
  const relativeCurve=portfolio.map((v,i)=>(v/portfolio[0])/(benchmark.curve[i]/benchmark.curve[0]));
  return {id,label:benchmarkLabel(id),initialWeights:benchmark.initialWeights,dates,curve:benchmark.curve,relativeCurve,monthly,realizedMonthly:monthlyTrackingError(active),activeReturn:portfolio.at(-1)!/portfolio[0]-benchmark.curve.at(-1)!/benchmark.curve[0],relativeReturn:relativeCurve.at(-1)!-1};
}
