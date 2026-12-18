import type { MarketPayload } from "./analytics.ts";
import type { ExampleDay, ExamplePortfolioResult } from "./example-portfolio.ts";

export type PortfolioGrouping = "Stocks" | "Sectors" | "Long / short";
export type ReturnGroup = {
  name: string;
  indexes: number[];
  tickers: string[];
  curve: (number | null)[]; // Compounded wealth within the group, starting at one.
  contribution: (number | null)[]; // Cumulative signed P&L per dollar of starting portfolio NAV.
  held: boolean[]; // Exposure during each return interval. The anchor uses its closing holdings.
  incomplete: boolean;
  partial: boolean; // Only the fully covered names contribute to a partial basket.
  missing: Record<string,string>; // First unresolved session for each stock.
};

export type HoldingPeriod = {
  ticker: string;
  side: "Long" | "Short";
  firstClose: string;
  exitClose: string | null;
};

export function sectorHoldingPeriods(example: Pick<ExamplePortfolioResult, "tickers" | "days">, indexes: number[]) {
  const periods: HoldingPeriod[] = [];
  for (const index of indexes) {
    let previousSide: HoldingPeriod["side"] | null = null;
    for (const day of example.days) {
      const value = day.values[index];
      const side = value > 0 ? "Long" : value < 0 ? "Short" : null;
      if (side === previousSide) continue;
      if (previousSide) periods[periods.length - 1].exitClose = day.date;
      if (side) periods.push({ticker: example.tickers[index], side, firstClose: day.date, exitClose: null});
      previousSide = side;
    }
  }
  return periods.sort((a,b) => b.firstClose.localeCompare(a.firstClose) || a.ticker.localeCompare(b.ticker));
}

// Only adjacent market sessions can define a daily contribution. A closing
// rebalance changes the investment, so it always needs both stock prices.
export function holdingInterval(day:ExampleDay,previous:ExampleDay,index:number,prior:string|undefined,prices:Map<string,number>){
  const end=(day.returnValues??day.values)[index];
  const opening=previous.values[index];
  if(end===0){
    // Cash settlement can remove a holding even on a day without a rebalance.
    if(day.noRebalance&&opening!==0)return null;
    return {begin:0,pnl:0};
  }
  if(!prior||prior!==previous.date||!Number.isFinite(end))return null;
  const before=prices.get(prior),after=prices.get(day.date);
  if(before!==undefined&&after!==undefined&&Number.isFinite(before)&&Number.isFinite(after)&&before>0&&after>0){
    const begin=end*before/after;
    if(Number.isFinite(begin))return {begin,pnl:end-begin};
  }
  // With no trade or exit, the two public closing balances describe the
  // same shares. This cannot supply standalone returns or a risk forecast.
  return day.noRebalance&&!day.returnValues&&Number.isFinite(opening)&&opening*end>0
    ? {begin:opening,pnl:end-opening}:null;
}

export function buildPortfolioGroups(payload: MarketPayload, example: Pick<ExamplePortfolioResult,"tickers"|"days">, sectors: Record<string,string>, grouping: PortfolioGrouping = "Sectors") {
  const dates=example.days.map(day=>day.date);
  const benchmark=payload.series.SPY?.points??[];
  const previousDate=new Map(benchmark.slice(1).map((point,i)=>[point.date,benchmark[i].date]));
  const prices=example.tickers.map(ticker=>new Map((payload.series[ticker]?.points??[]).map(point=>[point.date,point.close])));
  const bySector=new Map<string,number[]>();
  example.tickers.forEach((ticker,i)=>{const name=grouping==="Stocks"?ticker:sectors[ticker]??"Unclassified";const indexes=bySector.get(name)??[];indexes.push(i);bySector.set(name,indexes);});
  if(grouping==="Long / short"){
    bySector.clear();
    for(const [name,sign] of [["Long",1],["Short",-1]] as const){
      const indexes=example.tickers.map((_,i)=>i).filter(i=>example.days.some(day=>
        day.values[i]*sign>0||(day.returnValues?.[i]??0)*sign>0));
      if(indexes.length)bySector.set(name,indexes);
    }
  }
  const startingNav = example.days[0]?.nav;
  const groups: ReturnGroup[] = [...bySector].sort(([a],[b])=>a.localeCompare(b)).map(([name,indexes])=>({
    name, indexes, tickers: indexes.map(i=>example.tickers[i]),
    curve: [1], contribution: [0], held: [indexes.some(i=>belongs(example.days[0]?.values[i] ?? 0, name))],
    incomplete:false, partial:false, missing:{}
  }));
  function belongs(value:number,name:string){
    return Number.isFinite(value)&&value!==0&&(grouping!=="Long / short"||(name==="Long"?value>0:value<0));
  }
  // Select a constant set of covered names for each multi-stock curve.
  // Never drop a stock only on its missing days or redistribute its capital.
  for(const group of groups){
    const intervals=group.indexes.map(i=>{
      const ticker=example.tickers[i];
      const byDay=example.days.slice(1).map((day,k)=>{
        const previous=example.days[k];
        const interval=holdingInterval(day,previous,i,previousDate.get(day.date),prices[i]);
        if(interval)return belongs(interval.begin,group.name)?interval:null;
        const exposure=(day.returnValues??day.values)[i];
        const side=Number.isFinite(exposure)&&exposure!==0?exposure:previous.values[i];
        if(grouping!=="Long / short"||belongs(side,group.name))group.missing[ticker]??=day.date;
        return null;
      });
      return {i,ticker,byDay};
    });
    const covered=intervals.filter(s=>!group.missing[s.ticker]);
    const gap=Object.values(group.missing).sort()[0];
    group.incomplete=!!gap;
    group.partial=!!gap&&covered.some(s=>s.byDay.some(Boolean));
    const included=group.partial?covered:intervals;
    group.held[0]=included.some(({i})=>belongs(example.days[0]?.values[i]??0,group.name));
    for(let d=1;d<example.days.length;d++){
      let capital=0,pnl=0;
      for(const stock of included){
        const interval=stock.byDay[d-1];
        if(!interval)continue;
        capital+=Math.abs(interval.begin);
        pnl+=interval.pnl;
      }
      const unavailable=!!gap&&!group.partial&&dates[d]>=gap;
      group.held.push(capital>0);
      group.curve.push(unavailable?null:group.curve[d-1]!*(1+(capital>0?pnl/capital:0)));
      group.contribution.push(unavailable||!(startingNav>0)?null:group.contribution[d-1]!+pnl/startingNav);
    }
  }
  return {dates,groups};
}

export function groupHoldingsSnapshot(example: Pick<ExamplePortfolioResult,"days"|"rebalances">, groups: ReturnGroup[], index: number) {
  const day=example.days[index],targets=example.rebalances[day.rebalance]?.targets??[];
  return groups.map(group=>({name:group.name,count:group.indexes.filter(i=>day.values[i]!==0).length,value:group.indexes.reduce((sum,i)=>sum+day.values[i],0),weight:group.indexes.reduce((sum,i)=>sum+day.values[i],0)/day.nav,target:group.indexes.reduce((sum,i)=>sum+(targets[i]??0),0)})).sort((a,b)=>b.value-a.value);
}
