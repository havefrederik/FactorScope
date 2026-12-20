"use client";
import {openMethodology} from "./methodology-link";
import {useState} from 'react';
import type {CovarianceForecastAnalytics} from '@/lib/analytics';
import {portfolioRiskSummary} from '@/lib/portfolio-risk-summary';
import {horizonLabel} from '@/lib/forecast-horizon';
import type {ExcludedHolding} from '@/lib/optimizer-coverage';

const pct=(v:number|null,digits=1)=>v===null?'—':`${(Math.abs(v)<.00005?0:100*v).toFixed(digits)}%`;
const betaValue=(v:number|null)=>v===null?'—':(Math.abs(v)<.0005?0:v).toFixed(3);
const usd=(v:number|null)=>v===null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}).format(Math.abs(v)<.5?0:v);
type Summary=ReturnType<typeof portfolioRiskSummary>;
function change(a:number|null,b:number|null,unit:"pp"|"beta"|"count"|"effective"="pp"){
  if(a===null||b===null)return "—";
  const v=(b-a)*(unit==="pp"?100:1);
  const digits=unit==="count"?0:unit==="beta"?3:2;
  const amount=Math.abs(v).toFixed(digits);
  const suffix=unit==="pp"?" pp":"";
  if(Math.abs(v)<1e-8)return amount+suffix;
  return (v<0?"−":"+")+(Number(amount)===0?Math.abs(v).toPrecision(2):amount)+suffix;
}
type Props={showExclusions?:boolean;excludedHoldings?:ExcludedHolding[];forecast:CovarianceForecastAnalytics|null;weights:Record<string,number>;capital:number;alternative?:Record<string,number>;alternativeLabel?:string;error?:string;onSelectTicker?:(ticker:string)=>void;onMethodology?:()=>void};
export default function CompactRiskSummary({showExclusions=true,excludedHoldings=[],forecast,weights,capital,alternative,alternativeLabel='Proposed',error,onSelectTicker,onMethodology}:Props){
  const [basis,setBasis]=useState<'capital'|'gross'>('capital');
  let current:Summary|null=null,after:Summary|null=null,issue=error;
  try{if(forecast&&!issue){current=portfolioRiskSummary(forecast,weights,capital,basis,excludedHoldings);if(alternative)after=portfolioRiskSummary(forecast,alternative,capital,basis,excludedHoldings)}}catch(e){issue=(e as Error).message}
  const basisName=basis==='gross'?'Gross':'Capital';
  const basisDollars=(s:Summary)=>basis==='gross'?s.grossDollars:capital;
  const matchesCapital=(s:Summary)=>Math.abs(s.grossDollars/capital-1)<1e-8;
  const sameBasis=current&&matchesCapital(current)&&(!after||matchesCapital(after));
  const noGross=current&&(current.grossDollars<=capital*1e-10||after&&after.grossDollars<=capital*1e-10);
  const basisNotice=basis==='gross'&&current?(noGross?'Gross-based measures are unavailable for an allocation with no stock exposure.':sameBasis?`Gross equals capital${after?' in both portfolios':''}; values are unchanged.`:null):null;
  const coverageLabel=(s:Summary)=>s.grossCoverage!==null&&s.grossCoverage<1-1e-10
    ?" · "+pct(s.grossCoverage)+" covered":"";
  const betaTitle=forecast?.marketBetaLabel==="French market excess return"?"Predicted market beta · Mkt−RF":"Predicted market beta";
  const rows:{label:string;value:(s:Summary)=>string;detail?:(s:Summary)=>string;delta:(a:Summary,b:Summary)=>string}[]=[
    {label:`Volatility · ${horizonLabel(forecast?.forecastSessions??1).toLowerCase()}`,value:s=>pct(s.volatility,2),detail:s=>`${usd(s.dollarRisk)} · ${pct(s.annualVolatility,2)} annualized${coverageLabel(s)}`,delta:(a,b)=>change(a.volatility,b.volatility)},
    {label:'Common / residual variance',value:s=>`${pct(s.commonShare)} / ${pct(s.residualShare)}`,delta:(a,b)=>change(a.commonShare,b.commonShare,'pp')+" / "+change(a.residualShare,b.residualShare,'pp')},
    {label:betaTitle,value:s=>betaValue(s.beta),detail:s=>s.dollarBeta===null?'':`${usd(s.dollarBeta)} equivalent`,delta:(a,b)=>change(a.beta,b.beta,'beta')},
    {label:'Beta contribution · long / short',value:s=>`${betaValue(s.longBeta)} / ${betaValue(s.shortBeta)}`,delta:(a,b)=>change(a.longBeta,b.longBeta,'beta')+" / "+change(a.shortBeta,b.shortBeta,'beta')},
    {label:'Model coverage · % gross',value:s=>pct(s.grossCoverage),detail:s=>s.modeledPositions+' of '+s.positions+' positions'+(s.grossCoverage!==null&&s.grossCoverage<1-1e-10?' · '+pct(1-s.grossCoverage)+' uncovered':''),delta:(a,b)=>change(a.grossCoverage,b.grossCoverage,'pp')},
    {label:'Gross / net exposure',value:s=>`${pct(s.gross)} / ${pct(s.net)}`,detail:s=>`${usd(s.grossDollars)} / ${usd(s.netDollars)}`,delta:(a,b)=>change(a.gross,b.gross,'pp')+" / "+change(a.net,b.net,'pp')},
    {label:'Long / short exposure',value:s=>`${pct(s.long)} / ${pct(s.short)}`,delta:(a,b)=>change(a.long,b.long,'pp')+" / "+change(a.short,b.short,'pp')},
    {label:'Positions · actual / effective',value:s=>`${s.positions} / ${s.effectivePositions.toFixed(after?2:1)}`,delta:(a,b)=>change(a.positions,b.positions,'count')+" / "+change(a.effectivePositions,b.effectivePositions,'effective')},
    {label:'Top 5 weight · % gross',value:s=>pct(s.topFiveWeight),delta:(a,b)=>change(a.topFiveWeight,b.topFiveWeight,'pp')},
    {label:'Top 5 share of modeled variance',value:s=>pct(s.topFiveRisk),delta:(a,b)=>change(a.topFiveRisk,b.topFiveRisk,'pp')},
  ];
  return <section className={`panel compact-risk-summary ${alternative?'risk-summary-comparison':''}`} aria-label={alternative?'Before and after risk summary':'Portfolio forecast risk summary'}>
    <header className="risk-summary-heading"><h3>{alternative?'Before & after risk':'Forecast risk'}</h3><div className="risk-summary-basis" role="group" aria-label="Risk display basis"><button title="Use net portfolio capital as the denominator" aria-pressed={basis==='capital'} onClick={()=>setBasis('capital')}>% Capital</button><button title="Use absolute stock exposure, excluding cash, as the denominator" aria-pressed={basis==='gross'} onClick={()=>setBasis('gross')}>% Gross</button></div></header>
    <div className="risk-summary-context">{forecast?`${forecast.asOf} · ${forecast.modelLabel??'CM-IEWMA'}`:'Forecast unavailable'}</div>
    {!current||alternative&&!after?<p className="risk-summary-unavailable" role="status">{issue||'Complete dated risk data is unavailable for these holdings.'}</p>:<>
      {showExclusions&&excludedHoldings.some(h=>h.value!==0)&&<p className="risk-summary-coverage" role="status" aria-label="Forecast coverage"><strong>Partial coverage</strong> {excludedHoldings.filter(h=>h.value!==0).map(h=>h.ticker).join(", ")} excluded from forecast risk. {usd(excludedHoldings.reduce((sum,h)=>sum+h.value,0))} net value remains in portfolio exposure.</p>}
      <div className="risk-summary-basis-notice" role="status">{basisNotice}</div>
      <div className="risk-summary-table"><table><thead><tr><th>Measure</th><th>{alternative?'Current':`${basisName} basis`}<small>{alternative?`${basisName} · `:''}{usd(basisDollars(current))}</small></th>{after&&<><th>{alternativeLabel}<small>{basisName} · {usd(basisDollars(after))}</small></th><th>Change</th></>}</tr></thead><tbody>{rows.map(row=><tr key={row.label}><th>{row.label}</th><td>{row.value(current!)}{row.detail&&<small>{row.detail(current!)}</small>}</td>{after&&<><td>{row.value(after)}{row.detail&&<small>{row.detail(after)}</small>}</td><td>{row.delta(current!,after)}</td></>}</tr>)}</tbody></table></div>
      <details className="risk-summary-contributors"><summary>Largest risk contributors</summary><table><thead><tr><th>Stock</th><th>Current</th>{after&&<><th>{alternativeLabel}</th><th>Change</th></>}</tr></thead><tbody>{(after??current).contributors.slice(0,5).map(p=>{const before=current!.contributors.find(c=>c.ticker===p.ticker)?.riskShare??(current!.annualDollarRisk>1e-8?0:null);return <tr key={p.ticker}><th>{onSelectTicker?<button onClick={()=>onSelectTicker(p.ticker)}>{p.ticker} ↗</button>:p.ticker}</th><td>{pct(before)}</td>{after&&<><td>{pct(p.riskShare)}</td><td>{change(before,p.riskShare)}</td></>}</tr>})}</tbody></table></details>
    </>}
    <footer><button onClick={onMethodology??(()=>openMethodology("risk-summary"))}>Definitions in About ↗</button>{current&&current.commonShare===null&&<span>Factor split unavailable</span>}{current&&current.beta===null&&<span>Market beta unavailable</span>}</footer>
  </section>;
}
