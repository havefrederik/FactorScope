import type {MarketPayload} from './analytics.ts';
import type {ExampleDay,ExamplePortfolioResult} from './example-portfolio.ts';
import {timeSeriesExposures,validateAcademicFactors} from './academic-factors.ts';
import {factorWindow} from './default-risk.ts';

export type Episode={peak:number;trough:number;recovery:number|null;depth:number};

// A return to the high-water mark closes an episode. A flat high moves the
// starting close forward. In a tie for the minimum use the first trough.
export function drawdownPath(days:Pick<ExampleDay,'nav'|'date'>[]){
  const episodes:Episode[]=[];
  let peak=0,current:Episode|undefined;
  const depths=days.map(({nav,date},i)=>{
    if(!Number.isFinite(nav)||nav<0||(!i&&nav===0)||(i&&date<=days[i-1].date))
      throw Error('Drawdowns require dated portfolio values in chronological order.');
    if(nav>=days[peak].nav){
      if(current)current.recovery=i;
      current=undefined;
      peak=i;
      return 0;
    }
    const depth=nav/days[peak].nav-1;
    if(!current){
      current={peak,trough:i,recovery:null,depth};
      episodes.push(current);
    }else if(depth<current.depth){
      current.depth=depth;
      current.trough=i;
    }
    return depth;
  });
  return {depths,episodes:episodes.sort((a,b)=>a.depth-b.depth||a.peak-b.peak)};
}

type History=Pick<ExamplePortfolioResult,'tickers'|'days'|'rebalances'>;
export type DrawdownRequest={payload:MarketPayload;history:History;episode:Episode};
export type Contribution={
  factors:number[];rf:number;unexplained:number;unmodeled:number;costs:number;unresolved:number;pnl:number;
  gross:number;priced:number;covered:number;
};
export type StockContribution=Contribution & {ticker:string;opening:number;issue?:string};
export type DrawdownSession=Contribution & {date:string;previous:string;stocks:StockContribution[]};
export type DrawdownResult={peakNav:number;total:Contribution;days:DrawdownSession[];names:string[]};

const blank=():Contribution=>({
  factors:[0,0,0,0,0,0],rf:0,unexplained:0,unmodeled:0,costs:0,unresolved:0,pnl:0,gross:0,priced:0,covered:0
});
export const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
export function combine(rows:Contribution[]){
  const result=blank();
  for(const row of rows){
    row.factors.forEach((v,k)=>result.factors[k]+=v);
    for(const k of ['rf','unexplained','unmodeled','costs','unresolved','pnl','gross','priced','covered'] as const)result[k]+=row[k];
  }
  return result;
}

export function byHolding(days:DrawdownSession[],sectors?:Record<string,string>){
  const groups=new Map<string,StockContribution[]>();
  for(const day of days)for(const stock of day.stocks){
    const key=sectors?(sectors[stock.ticker]||'Unclassified'):stock.ticker;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(stock);
  }
  return [...groups].map(([label,rows])=>({label,...combine(rows)}))
    .sort((a,b)=>Number(!a.priced)-Number(!b.priced)||a.pnl-b.pnl||a.label.localeCompare(b.label));
}

// The return being attributed is deliberately outside this 252-session fit.
// A single joint regression keeps the market and style terms additive.
function openingLoadings(payload:MarketPayload,previous:string,tickers:string[]){
  const {rows,prices,tickers:covered}=factorWindow(payload,previous,tickers);
  if(!covered.length||rows.at(-1)?.date!==previous)return new Map<string,number[]>();
  const sample=rows.slice(1);
  const assets=covered.map(t=>{
    const p=prices.get(t)!;
    return sample.map((r,j)=>p[j+1]/p[j]-1-r.rf);
  });
  const factors=payload.academicFactors!.names.map((_,k)=>sample.map(r=>r.values[k]));
  const betas=timeSeriesExposures(assets,factors);
  return new Map(covered.map((t,i)=>[t,betas[i]]));
}

export function attributeDrawdown({payload,history,episode}:DrawdownRequest):DrawdownResult {
  const {tickers,days,rebalances}=history;
  const {peak,trough}=episode;
  if(!days[peak]||!days[trough]||peak>=trough||!(days[peak].nav>0)||days[trough].nav>=days[peak].nav)
    throw Error('Choose a decline from a peak to a later trough.');
  if(new Set(tickers).size!==tickers.length)throw Error('Historical holdings must have unique tickers.');
  const data=payload.academicFactors;
  if(data)validateAcademicFactors(data);
  const indices=new Map(data?.rows.map((r,i)=>[r.date,i]));
  const sessions=new Map(payload.series.SPY?.points.map((p,i)=>[p.date,i]));
  const prices=tickers.map(t=>new Map(payload.series[t]?.points.map((p,i)=>[p.date,{i,close:p.close}])));
  const costs=new Map<string,number>();
  for(const r of rebalances)costs.set(r.date,(costs.get(r.date)??0)+r.cost);
  const result:DrawdownSession[]=[];
  for(let i=peak+1;i<=trough;i++){
    const day=days[i],prev=days[i-1],date=day.date;
    const opening=day.openingValues??prev.values;
    if(date<=prev.date||!Number.isFinite(day.nav)||opening.length!==tickers.length||!opening.every(Number.isFinite))
      throw Error('Missing opening holdings or portfolio value for '+date+'.');
    const fi=indices.get(date),si=sessions.get(date);
    const adjacent=!!data&&fi!==undefined&&fi>0&&data.rows[fi-1].date===prev.date;
    const aligned=sessions.size?si!==undefined&&si>0&&sessions.get(prev.date)===si-1:adjacent;
    const row=adjacent?data.rows[fi]:undefined;
    const held=tickers.filter((_,j)=>opening[j]!==0);
    let loadings=new Map<string,number[]>();
    let problem=!row?'Missing factor interval':'Fewer than 252 aligned returns';
    if(row&&fi!==undefined&&fi>=253&&aligned&&held.length){
      try{loadings=openingLoadings(payload,prev.date,held);}
      catch(error){
        if(!(error instanceof Error)||!error.message.includes('rank deficient'))throw error;
        problem='Factor regression unavailable';
      }
    }
    const stocks:StockContribution[]=[];
    opening.forEach((value,j)=>{
      if(value===0)return;
      const ticker=tickers[j],gross=Math.abs(value);
      const stock:StockContribution={ticker,opening:value,...blank(),gross};
      stocks.push(stock);
      const p=prices[j].get(prev.date),q=prices[j].get(date),currency=payload.series[ticker]?.currency;
      if(!aligned||!p||!q||q.i!==p.i+1||![p.close,q.close].every(v=>Number.isFinite(v)&&v>0)||currency&&currency!=='USD'){
        stock.issue='Missing adjacent USD prices';
        return;
      }
      stock.priced=gross;
      stock.pnl=value*(q.close/p.close-1);
      const b=loadings.get(ticker);
      if(!row||!b){
        stock.issue=problem;
        stock.unmodeled=stock.pnl;
        return;
      }
      stock.covered=gross;
      stock.rf=value*row.rf;
      stock.factors=b.map((exposure,k)=>value*exposure*row.values[k]);
      stock.unexplained=stock.pnl-stock.rf-sum(stock.factors);
    });
    const combined=combine(stocks);
    const pnl=day.nav-prev.nav,fee=costs.get(date)??0;
    if(!Number.isFinite(fee)||!Number.isFinite(combined.pnl))throw Error('Invalid cost or price on '+date+'.');
    // Keep discrepancies and unpriced returns outside modeled stock residuals.
    result.push({...combined,date,previous:prev.date,stocks,costs:-fee,pnl,unresolved:pnl+fee-combined.pnl});
  }
  return {peakNav:days[peak].nav,days:result,total:combine(result),names:data?.names??[]};
}
