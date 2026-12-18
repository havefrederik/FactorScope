import type {MarketPayload} from "./analytics.ts";
import type {ExampleDay, ExamplePortfolioResult, ExampleRebalance} from "./example-portfolio.ts";
import {pathAnalytics} from "./comparison-history.ts";
import {historicalSharpe} from "./historical-sharpe.ts";

export const diversificationName = "Default Portfolio";
export type AccountRow = [date:string, wealth:number, holdings:[number,number][], executed:boolean, feeFraction:number, cashWeight?:number];
type ClosingMark = {start:string; date:string; positions:[number,number][]; cash:number};
export type ResearchAccount = {tickers:string[]; rows:AccountRow[]; valuation?:ClosingMark};
export type PortfolioValuation = {start:string; date:string; nav:number; cash:number; change:number; limited:boolean};

// Separate a live Yahoo quote from the most recent completed US close.
export function completedPriceDate(raw:MarketPayload, now=new Date()){
  const clock=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",
    year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});
  const ny=Object.fromEntries(clock.formatToParts(now).map(p=>[p.type,p.value]));
  const today=[ny.year,ny.month,ny.day].join("-");
  return raw.series.SPY?.points.findLast(p=>p.date<today || (p.date===today && Number(ny.hour)>=16))?.date;
}

// The published mark incorporates reviewed corporate actions. Only complete,
// common closes can advance it. The result never becomes an account row.
export function latestValuation(account:ResearchAccount, raw:MarketPayload, through=completedPriceDate(raw)):PortfolioValuation|null {
  const mark=account.valuation, last=account.rows.at(-1);
  if(!mark || !last || mark.start!==last[0] || mark.date<=mark.start || !(last[1]>0)
    || !Number.isFinite(mark.cash) || mark.cash<0) return null;
  const seen=new Set<number>();
  let nav=mark.cash, date=mark.date, limited=false;
  const positions:{value:number; prices:Map<string,number>; anchor:number|undefined}[]=[];
  for(const [index,value] of mark.positions){
    if(!account.tickers[index] || seen.has(index) || !Number.isFinite(value) || value<=0) return null;
    seen.add(index);
    nav+=value;
    const series=raw.series[account.tickers[index]];
    const prices=new Map((series?.points??[]).filter(p=>p.date>=mark.date).map(p=>[p.date,p.close]));
    positions.push({value,prices,anchor:prices.get(mark.date)});
  }
  if(!(nav>0))return null;
  for(const point of raw.series.SPY?.points??[]){
    if(!through || point.date>through)break;
    if(point.date<=date)continue;
    let total=mark.cash;
    for(const {value,prices,anchor} of positions){
      const close=prices.get(point.date);
      if(!anchor || anchor<=0 || !close || close<=0 || !Number.isFinite(close/anchor)){
        limited=true;
        break;
      }
      total+=value*close/anchor;
    }
    if(limited)break;
    date=point.date;
    nav=total;
  }
  return {date,start:mark.start,nav,cash:mark.cash,change:nav/(last[1]*1_000_000)-1,limited};
}

export function researchPortfolio(account:ResearchAccount, payload:MarketPayload, start:string):ExamplePortfolioResult|null {
  const prices = account.tickers.map(t => new Map(payload.series[t]?.points.map(p=>[p.date,p.close])));
  const benchmark = new Map(payload.series.SPY?.points.map(p=>[p.date,p.close]));
  const days: ExampleDay[] = [], rebalances:ExampleRebalance[] = [];
  let totalCosts=0;
  let weights:number[]=[];
  for (const [date,wealth,sparse,executed,fee,cashWeight=0] of account.rows) {
    if (date>(payload.asOf??"")) break;
    const previous=days.at(-1);
    const nav=wealth*1_000_000;
    const beforeFee=nav/(1-fee);
    const cost=beforeFee-nav;
    const beforeWeights=weights;
    weights=account.tickers.map(()=>0);
    for (const [j,w] of sparse) weights[j]=w;
    const sum=weights.reduce((a,b)=>a+b,0);
    weights=weights.map(w=>sum ? (1-cashWeight)*(w/sum) : 0);
    if(executed) rebalances.push({date,month:date.slice(0,7),targets:weights,scores:weights.map(()=>null),eligible:account.tickers.length,cost,traded:cost/.0005});
    if(date<start) continue;
    const values=weights.map(w=>w*nav);
    // Sleeve performance on execution dates belongs to the holdings carried into the close.
    const returnValues=previous && executed ? beforeWeights.map((w,j)=>{
      if(!w) return 0;
      const before=prices[j].get(previous.date), after=prices[j].get(date);
      return before && after ? w*previous.nav*after/before : NaN;
    }) : undefined;
    if(previous)totalCosts+=cost;
    days.push({date,nav,values,returnValues,noRebalance:!executed,cash:cashWeight*nav,rebalance:rebalances.length-1});
  }
  if(days.length<2 || days.some(d=>!(benchmark.get(d.date)!>0))) return null;
  const dates=days.map(d=>d.date), curve=days.map(d=>d.nav/days[0].nav);
  const analytics=pathAnalytics(dates,curve,dates.map(d=>benchmark.get(d)!/benchmark.get(dates[0])!),days[0].nav);
  const years=(Date.parse(analytics.endDate)-Date.parse(analytics.startDate))/(365.25*86400000);
  return {tickers:account.tickers,days,rebalances,analytics,totalCosts,annualReturn:curve.at(-1)!**(1/years)-1,sharpe:historicalSharpe(dates,analytics.dailyReturns,payload)};
}
