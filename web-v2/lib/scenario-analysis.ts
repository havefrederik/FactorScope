import type {MarketPayload} from './analytics.ts';
export type ScenarioHolding = {ticker:string;value:number;sector?:string;name?:string};
const active=(h:ScenarioHolding)=>h.ticker!=='CASH'&&h.value!==0;

function coverage(stocks:ScenarioHolding[],missing:string[]){
  const gross=stocks.reduce((s,h)=>s+Math.abs(h.value),0);
  const uncovered=stocks.reduce((s,h)=>s+(missing.includes(h.ticker)?Math.abs(h.value):0),0);
  return {missing,grossCoverage:gross>0?(gross-uncovered)/gross:null};
}

export function modeledScenario(holdings:ScenarioHolding[],betas:Record<string,number>,market:number,technology:number){
  const stocks=holdings.filter(active),missing:string[]=[];
  const positions=stocks.flatMap(h=>{
    const beta=betas[h.ticker];
    if((market!==0&&!Number.isFinite(beta))||(technology!==0&&(!h.sector||h.sector==='Unclassified'))){
      missing.push(h.ticker);
      return [];
    }
    const marketImpact=market===0?0:h.value*beta*market/100;
    const sectorImpact=h.sector==='Technology'?h.value*technology/100:0;
    return [{...h,marketImpact,sectorImpact,impact:marketImpact+sectorImpact}];
  }).sort((a,b)=>a.impact-b.impact);
  const factors=[{name:'Market beta',impact:positions.reduce((s,p)=>s+p.marketImpact,0)},
    {name:'Technology overlay',impact:positions.reduce((s,p)=>s+p.sectorImpact,0)}];
  return {...coverage(stocks,missing),positions,factors,impact:positions.length?positions.reduce((s,p)=>s+p.impact,0):null};
}

// Require the full SPY calendar and every close for each included security.
// Keep the original capital denominator even when the covered set changes.
export function coveredHistoricalScenario(payload:MarketPayload,holdings:ScenarioHolding[],start:string,end:string){
  const points=(payload.series.SPY?.points??[]).filter(p=>p.date>=start&&p.date<=end);
  const dates=points.map(p=>p.date);
  const stocks=holdings.filter(active),missing:string[]=[];
  const windowCovered=dates.length>1&&dates[0]===start&&dates.at(-1)===end&&
    points.every((p,i)=>Number.isFinite(p.close)&&p.close>0&&(!i||dates[i-1]<p.date));
  const total=holdings.reduce((sum,h)=>sum+h.value,0);
  const changes=dates.map(()=>0);
  const positions=stocks.flatMap(h=>{
    const series=payload.series[h.ticker];
    const prices=new Map((series?.points??[]).map(p=>[p.date,p.close]));
    if(!windowCovered||series?.currency&&series.currency!=='USD'||dates.some(d=>!Number.isFinite(prices.get(d))||prices.get(d)!<=0)){
      missing.push(h.ticker);
      return [];
    }
    const impact=(d:string)=>h.value*(prices.get(d)!/prices.get(start)!-1);
    dates.forEach((d,i)=>changes[i]+=impact(d));
    return [{...h,impact:impact(end)}];
  }).sort((a,b)=>a.impact-b.impact);
  const available=windowCovered&&positions.length>0&&total>0;
  const path=available?{dates,curve:changes.map(v=>1+v/total),benchmarkCurve:points.map(p=>p.close/points[0].close),startDate:start,endDate:end}:null;
  return {...coverage(stocks,missing),available,windowCovered,positions,impact:available?changes.at(-1)!:null,path};
}
