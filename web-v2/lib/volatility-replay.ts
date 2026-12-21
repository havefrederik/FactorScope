import type {AnalyticsHolding, MarketPayload} from './analytics.ts';
import type {ExamplePortfolioResult} from './example-portfolio.ts';
import {validateAcademicFactors} from './academic-factors.ts';
import {factorWindow,fitPublishedRisk} from './default-risk.ts';
import {historicalSharpe} from './historical-sharpe.ts';
import {riskMix,riskRate,sizePortfolio,sum,type TargetSettings} from './volatility-targeting.ts';

export type ReplayInput = {
  payload:MarketPayload;
  holdings:AnalyticsHolding[];
  history?:Pick<ExamplePortfolioResult,'days'|'tickers'> | null;
  start:string;
  end:string;
};
const average = (a:number[]) => sum(a)/a.length;
function annualRisk(a:number[]) {
  const mean=average(a);
  return Math.sqrt(252*sum(a.map(v => (v-mean)**2))/(a.length-1));
}

function week(date:string) {
  const day=Date.parse(date)/86400000;
  return Math.floor((day+3)/7); // Weeks begin on Monday.
}

export function targetCalendar(input:ReplayInput) {
  const {payload,start,end,history}=input;
  const rows=payload.academicFactors?.rows ?? [];
  const first = history?.days.find(day => day.date>=start && day.values.some(v => v>0))?.date;
  const from = first ?? (start || rows.at(-999)?.date || '');
  const dates = rows.filter(r => r.date>=from && r.date<=end).map(r=>r.date);
  const initial = history ? history.days.find(d=>d.date===dates[0])?.nav : sum(input.holdings.map(h=>h.value));
  return {dates, initial:initial??0};
}

type Decision = {
  asOf:string; effective:string; nav:number; gross:number; outside:number; omitted:string[];
  cash:number; turnover:number; cost:number; risk:number; total:number; beta:number; binding:string[];
};

// Cache per-date fits only within a single book, so a change of risk budget or
// funding limits never refits the same factor model or borrows a later mix.
export function createVolatilityReplay(input: ReplayInput) {
  const {payload,history,holdings}=input;
  const data=payload.academicFactors;
  if (!data) throw Error('Published factor history is required for this comparison.');
  validateAcademicFactors(data);
  const {dates,initial}=targetCalendar(input);
  if (!(initial>0) || dates.length<22) throw Error('Choose a period with at least 21 daily returns and dated holdings.');
  const index=new Map(data.rows.map((r,i)=>[r.date,i]));
  const days=new Map(history?.days.map(d=>[d.date,d]));
  const priceMaps=new Map<string,Map<string,number>>();
  function price(ticker:string,date:string) {
    if (!priceMaps.has(ticker)) priceMaps.set(ticker,new Map(payload.series[ticker].points.map(p=>[p.date,p.close])));
    const p=priceMaps.get(ticker)!.get(date);
    if (!p || p<=0 || !Number.isFinite(p)) throw Error('Missing price for '+ticker+' on '+date+'. Choose a period with complete holding returns.');
    return p;
  }
  function fit(date:string) {
    const day=days.get(date);
    if (history && !day) throw Error('Recorded holdings are missing on '+date+'.');
    const book=history && day ? [
      ...history.tickers.map((ticker,j)=>({ticker,value:day.values[j]})).filter(h=>h.value!==0),
      {ticker:'CASH',value:day.cash},
    ] : holdings;
    const nav=sum(book.map(h=>h.value));
    const positions=new Map(book.filter(h=>h.ticker!=='CASH'&&h.value>0).map(h=>[h.ticker,h.value]));
    const i=index.get(date)!;
    // The longest input is 1,008 factor returns. Retain the preceding close.
    const dated={...payload,academicFactors:{...data!,through:date,rows:data!.rows.slice(Math.max(0,i-1008),i+1)}};
    const {tickers}=factorWindow(dated,date,[...positions.keys()]);
    if (!tickers.length) throw Error('No held stock has 252 aligned returns on '+date+'. Choose a later start.');
    const {forecast,factors}=fitPublishedRisk(dated,tickers,tickers.map(t=>positions.get(t)!/nav),date);
    return {mix:riskMix(book,forecast),loadings:tickers.map((_,j)=>factors.map(f=>f.values[j]))};
  }
  const cache=new Map<string,ReturnType<typeof fit>>();
  function forecast(date:string) {
    if (!cache.has(date)) cache.set(date,fit(date));
    return cache.get(date)!;
  }

  return function compare(settings:TargetSettings) {
    const firstMix=forecast(dates[0]).mix;
    const fixedGross=settings.budget/riskRate(firstMix,settings);
    function simulate(constant:boolean) {
      let nav=initial,peak=nav,drawdown=0,cash=initial,outside=0,totalCost=0;
      let active=forecast(dates[0]);
      const positions=new Map<string,number>();
      const events:Decision[]=[], curve=[1], daily:number[]=[], realized:number[]=[], grossHeld:number[]=[];
      const byMonth=new Map<string,number[]>();
      for(let i=0;i<dates.length-1;i++) {
        const date=dates[i], next=dates[i+1], startNav=nav;
        const month=date.slice(0,7);
        const decision=i===0 || (settings.frequency==='Weekly'
          ? week(date)!==week(dates[i-1]) : month!==dates[i-1].slice(0,7));
        if (decision) {
          active=forecast(date);
          const {mix}=active;
          // Dated books reserve the reported uncovered share at each decision.
          // An undated snapshot keeps its uncovered dollars throughout.
          outside=history ? nav*mix.outside/mix.nav : mix.outside;
          const allocation=sizePortfolio(mix,settings,{nav,outside,positions,costRate:.001},constant?fixedGross:undefined);
          cash=allocation.cash;
          positions.clear();
          for(const row of allocation.positions) positions.set(row.ticker,row.value);
          totalCost+=allocation.cost;
          const {gross,turnover,cost,risk,total,beta,binding}=allocation;
          events.push({asOf:date,effective:next,nav,gross,outside,omitted:mix.excluded,cash,turnover,cost,risk,total,beta,binding});
        }
        const row=data!.rows[index.get(next)!];
        let excess=0,common=0;
        grossHeld.push(sum([...positions.values()]));
        active.mix.tickers.forEach((t,j)=>{
          const before=positions.get(t)!;
          if (!before) return;
          const ret=price(t,next)/price(t,date)-1;
          excess+=before*(ret-row.rf);
          common+=before*sum(active.loadings[j].map((loading,k)=>loading*row.values[k]));
          positions.set(t,before*(1+ret));
        });
        // Use the last decision's fitted loadings, never a full-period fit.
        const pnl=settings.basis==='Residual' ? excess-common : excess;
        realized.push(pnl);
        const period=next.slice(0,7);
        if (!byMonth.has(period)) byMonth.set(period,[]);
        byMonth.get(period)!.push(pnl);
        nav=cash+outside+sum([...positions.values()]);
        if (!(nav>0) || !Number.isFinite(nav)) throw Error('The simulated portfolio ran out of capital.');
        peak=Math.max(peak,nav);
        drawdown=Math.min(drawdown,nav/peak-1);
        curve.push(nav/initial);
        daily.push(nav/startNav-1);
      }
      const months=[...byMonth].flatMap(([month,pnl])=>pnl.length>=2?[{month,risk:annualRisk(pnl),sessions:pnl.length}]:[]);
      return {
        events,curve,months,drawdown,totalCost,annualVolatility:annualRisk(daily),sharpe:historicalSharpe(dates,daily,payload),
        averageGross:average(grossHeld),averageForecast:average(events.map(e=>e.risk)),realized:annualRisk(realized),
        meanMiss:months.length?average(months.map(m=>Math.abs(m.risk-settings.budget))):null,
        constrained:events.filter(e=>e.binding.length>0).length,
      };
    }
    const target=simulate(false), fixed=simulate(true);
    return {dates,initial,fixedGross,settings,target,fixed,dated:!!history};
  };
}

export type VolatilityReplay=ReturnType<ReturnType<typeof createVolatilityReplay>>;
