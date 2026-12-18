"use client";
import {useState} from "react";
import {auditTolerance,isStockTrade,weightChangeLabel, type constraintDetails,type tradeEffects} from "@/lib/proposal-analysis";

type Details=ReturnType<typeof constraintDetails>;
type Effects=ReturnType<typeof tradeEffects>;
const change=(v:number)=>Math.abs(v)<.00000001?"0.00 pp":Math.abs(v)<.00005?(v<0?"−":"+")+"<0.01 pp":(v>0?"+":"")+(v*100).toFixed(2)+" pp";
const pct=(v:number)=>(Math.abs(v)<.00005?0:v*100).toFixed(2)+"%";
const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);
function bound(row:Details[number]){
  const isWeight=/^(Net exposure|Gross exposure|Largest absolute position|Smallest stock weight|Largest stock weight|Combined new-name gross allocation|Traded weight \/ NAV|Largest position change|Lock \S+|\S+ weight)$/.test(row.name)||row.name.endsWith(" net weight");
  const limit=row.status==="At max"?row.max:row.min;
  return limit===null?"—":isWeight?pct(limit):limit.toFixed(4);
}
export default function ProposalAnalysis({audit,effects,forecastReturns,beforeVol,afterVol,ratios,costBps,capital,turnover,partial}:{
  beforeVol:number;afterVol:number;ratios:{currentRatio:number|null;proposedRatio:number|null}|null;
  audit:Details;effects:Effects;forecastReturns:boolean;costBps:number;capital:number;turnover:number;partial:boolean;
}){
  const [expanded,setExpanded]=useState(false);
  const hits=audit.filter(r=>r.status==="At min"||r.status==="At max");
  const fixed=audit.filter(r=>r.status==="Fixed");
  const trades=effects.filter(t=>isStockTrade(t.change));
  const numerator=effects.some(t=>t.numerator!==null);
  const displayRatio=(value:number|null)=>value===null?"—":value.toFixed(3);
  const allowBefore=forecastReturns||effects.every(t=>t.before>=-auditTolerance);
  return <article className="panel proposal-analysis" aria-label="Proposal drivers">
    <header className="panel-title"><h3>Proposal drivers</h3>
      <span>{partial?"Covered positions · ":""}{ratios&&<>{forecastReturns?"Expected Sharpe":"Diversification ratio"} <b>{allowBefore?displayRatio(ratios.currentRatio):"—"} → {displayRatio(ratios.proposedRatio)}</b> · </>}
        Annual volatility <b>{pct(beforeVol)} → {pct(afterVol)}</b> ({change(afterVol-beforeVol)}) · Traded {pct(turnover)} of NAV · Execution {money(capital*turnover*costBps/10000)} at {costBps} bps</span>
      <button type="button" className="proposal-link" onClick={()=>window.dispatchEvent(new CustomEvent("factorscope-open-about",{detail:{section:"about-proposal"}}))}>Methodology ↗</button>
    </header>
    <div className="proposal-constraints">
      <div><strong>Binding limits · {hits.length}</strong>
        {hits.length?hits.map(row=><span key={row.name} title={row.atLimit.join(", ")}>
          {row.name} · {row.status==="At max"?"max":"min"} {bound(row)}
          {!!row.atLimit.length&&" · "+(row.atLimit.length>3?row.atLimit.length+" stocks":row.atLimit.join(", "))}
        </span>):<span>No bounds reached</span>}
      </div>
      {!!fixed.length&&<div><strong>Fixed targets · {fixed.length}</strong>
        {fixed.slice(0,3).map(row=><span key={row.name}>{row.name} {bound(row)}</span>)}
        {fixed.length>3&&<span>+{fixed.length-3} more</span>}</div>}
      <button type="button" className="proposal-link" onClick={()=>{
        const el=document.getElementById("constraint-audit") as HTMLDetailsElement|null;
        if(el){el.open=true;el.scrollIntoView({block:"start"});el.querySelector("summary")?.focus({preventScroll:true});}
      }}>Full audit ↓</button>
    </div>
    {trades.length?<><div className="trade-table-scroll"><table>
      <caption>Trades by absolute effect on annual forecast volatility</caption>
      <thead><tr><th>Stock</th><th>Current</th><th>Proposed</th><th>Change</th>
        {numerator&&<th>{forecastReturns?"Excess return Δ":"Weighted stock volatility Δ"}</th>}<th>Portfolio volatility Δ</th>
      </tr></thead>
      <tbody>{trades.slice(0,expanded?trades.length:5).map(t=><tr key={t.ticker}>
        <th scope="row">{t.ticker}</th><td>{pct(t.before)}</td><td>{pct(t.after)}</td><td>{weightChangeLabel(t.change)}</td>
        {numerator&&<td>{change(t.numerator??0)}</td>}<td className={t.volatility<0?"risk-down":"risk-up"}>{change(t.volatility)}</td>
      </tr>)}</tbody>
    </table></div>
    {trades.length>5&&<button type="button" className="proposal-link trade-expand" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Show top 5":"Show all "+trades.length+" trades"}</button>}</>
    :<p className="lab-note">No stock trades.</p>}
  </article>;
}
