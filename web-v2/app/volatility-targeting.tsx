"use client";

import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {riskMix,sizePortfolio,type RiskMix,type TargetSettings} from '../lib/volatility-targeting';
import {targetCalendar,type ReplayInput,type VolatilityReplay} from '../lib/volatility-replay';
import type {CovarianceForecastAnalytics} from '../lib/analytics';
import type {ReplayReply} from './volatility-target.worker';
import MethodologyLink from './methodology-link';

const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const money=(n:number)=>usd.format(n);
const pct=(n:number)=>(n*100).toFixed(2)+'%';
const number=(n:number)=>n.toFixed(2);
const shortMoney=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1}).format(n);
const monthLabel=(month:string)=>new Date(month+'-01T00:00:00Z').toLocaleDateString('en-US',{month:'short',year:'numeric',timeZone:'UTC'});
type Performance=(result:VolatilityReplay)=>ReactNode;
type Props=ReplayInput & {forecast:CovarianceForecastAnalytics; renderPerformance:Performance; select:(ticker:string)=>void};
type Row=[string,number|null,number|null,(value:number)=>string];

function Comparison({headers,rows}:{headers:[string,string,string];rows:Row[]}) {
  return <div className="vt-scroll"><table><thead><tr>{headers.map(text=><th key={text} scope="col">{text}</th>)}</tr></thead>
    <tbody>{rows.map(([name,left,right,format])=><tr key={name}><th scope="row">{name}</th>
      <td>{left===null?'—':format(left)}</td><td>{right===null?'—':format(right)}</td></tr>)}</tbody></table></div>;
}

function Preview({mix,proposal,settings,asOf,select}:{mix:RiskMix;proposal:ReturnType<typeof sizePortfolio>;settings:TargetSettings;asOf:string;select:Props['select']}) {
  const [detail,setDetail]=useState(false);
  const target=proposal;
  const rows:Row[]=[
    ['Residual risk',mix.gross*mix.residual,target.residual,money],
    ['Total risk',mix.gross*mix.total,target.total,money],
    ['Total volatility',mix.gross*mix.total/mix.nav,target.total/mix.nav,pct],
    ['Predicted beta · Mkt−RF',mix.beta*mix.gross/mix.nav,target.beta,number],
    ['Gross exposure',mix.gross+mix.outside,target.invested,money],
    ['Cash',mix.nav-mix.gross-mix.outside,target.cash,money],
  ];
  if(mix.outside>0)rows.push(['Outside model',mix.outside,target.outside,money]);
  if(settings.basis==='Total')rows.unshift(...rows.splice(1,1));
  return <article className="panel vt-proposal">
    <header className="panel-title"><h3>Proposed allocation</h3><span>{asOf} · next session</span></header>
    <div className="vt-lead" aria-live="polite">
      <div><span>Annual {settings.basis.toLowerCase()} target</span><strong>{money(settings.budget)}</strong></div>
      <div><span>Attainable risk</span><strong className={target.binding.length?'vt-warn':'vt-ok'}>{money(target.risk)}</strong></div>
      <div><span>Position multiplier</span><strong>{target.scale.toFixed(3)}×</strong></div>
    </div>
    <div className="vt-status">{target.binding.length?<b className="vt-warn">{target.binding.join(' + ')} · {money(target.gap)} shortfall</b>:<b className="vt-ok">Target reached in forecast</b>}
      <span>{money(target.gross)} covered gross · {pct(target.turnover/mix.nav)} turnover</span></div>
    <Comparison headers={['Annual risk & allocation','Current','Proposed']} rows={rows}/>
    <details open={detail} onToggle={e=>setDetail(e.currentTarget.open)}>
      <summary>Proposed trades · {target.positions.length} covered holdings</summary>
      {detail&&<div className="vt-scroll vt-trades"><table><thead><tr><th>Stock</th><th>Current</th><th>Proposed</th><th>Trade</th><th>% covered gross</th></tr></thead>
        <tbody>{target.positions.slice().sort((a,b)=>b.previous-a.previous).map(row=><tr key={row.ticker}>
          <th><button className="lab-stock" onClick={()=>select(row.ticker)}>{row.ticker} ↗</button></th><td>{money(row.previous)}</td><td>{money(row.value)}</td>
          <td>{money(row.value-row.previous)}</td><td>{pct(row.previous/mix.gross)}</td></tr>)}
        </tbody></table></div>}
    </details>
  </article>;
}

function RiskPlot({result}:{result:VolatilityReplay}) {
  const [hover,setHover]=useState<number|null>(null);
  const {target,fixed,settings}=result;
  const count=target.months.length;
  if (!count) return <p className="vt-note">At least two daily returns in a month are needed.</p>;
  const selected=Math.max(0,Math.min(count-1,hover??count-1));
  const high=Math.max(settings.budget,...target.months.map(p=>p.risk),...fixed.months.map(p=>p.risk));
  const unit=10**Math.floor(Math.log10(high/4));
  const step=unit*([1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(v=>v*unit>=high/4)??10);
  const peak=step*4;
  const x=(i:number)=>count===1?50:i*100/(count-1),y=(risk:number)=>100-100*risk/peak;
  const month=target.months[selected];
  return <div className="vt-chart">
    <div className="vt-legend">
      <strong>{monthLabel(month.month)}</strong>
      <span><i/>Targeting {money(month.risk)}</span><span><i/>Fixed gross {money(fixed.months[selected].risk)}</span><span><i/>Budget {money(settings.budget)}</span>
    </div>
    <div className="vt-plot" role="slider" aria-label="Monthly realized risk, annualized in dollars" tabIndex={0} aria-valuemin={1} aria-valuemax={count} aria-valuenow={selected+1}
      aria-valuetext={monthLabel(month.month)+', targeting '+money(month.risk)+', fixed gross '+money(fixed.months[selected].risk)}
      onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setHover(Math.min(count-1,Math.max(0,selected+(e.key==='ArrowLeft'?-1:1))));}}}
      onPointerMove={e=>{const box=e.currentTarget.getBoundingClientRect();setHover(Math.round((e.clientX-box.left)/box.width*(count-1)));}}
      onPointerLeave={()=>setHover(null)} onBlur={()=>setHover(null)}>
      {[0,.25,.5,.75,1].map(f=><div className="vt-gridline" key={f} style={{bottom:f*100+'%'}}><span>{shortMoney(f*peak)}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" x2="100" y1={y(settings.budget)} y2={y(settings.budget)} stroke="var(--amber)" strokeDasharray="5 4"/>
        {[fixed,target].map((s,k)=><polyline key={k} points={s.months.map((p,i)=>x(i)+','+y(p.risk)).join(' ')} stroke={k?'var(--vt-primary)':'var(--vt-reference)'} strokeWidth={k?2:1.6} fill="none"/>)}
        <line x1={x(selected)} x2={x(selected)} y1="0" y2="100" stroke="var(--muted)" strokeDasharray="2 3"/>
      </svg>
      {[target,fixed].map((s,k)=><i key={k} style={{left:x(selected)+'%',top:y(s.months[selected].risk)+'%',background:k?'var(--vt-reference)':'var(--vt-primary)'}}/>)}
      <div className="vt-axis"><span>{monthLabel(target.months[0].month)}</span>{count>1&&<span>{monthLabel(target.months[count-1].month)}</span>}</div>
    </div>
    <p className="vt-note">Monthly realized {settings.basis.toLowerCase()} risk · annualized dollars · {month.sessions} sessions in {monthLabel(month.month)}</p>
  </div>;
}

function Results({result,renderPerformance}:{result:VolatilityReplay;renderPerformance:Performance}) {
  const [tab,setTab]=useState('Risk tracking');
  const {target,fixed,settings,dates}=result;
  const coveredOnly=target.events.filter(e=>e.omitted.length>0);
  const names=[...new Set(coveredOnly.flatMap(e=>e.omitted))];
  const same=target.events.every((e,i)=>Math.abs(e.gross-fixed.events[i].gross)<.005);
  const rows:Row[]=[
    ['Average forecast risk',fixed.averageForecast,target.averageForecast,money],
    ['Realized '+settings.basis.toLowerCase()+' risk',fixed.realized,target.realized,money],
    ['Mean monthly miss',fixed.meanMiss,target.meanMiss,money],
    ['Average covered gross',fixed.averageGross,target.averageGross,money],
    ['Total return',fixed.curve.at(-1)!-1,target.curve.at(-1)!-1,pct],
    ['Annualized volatility',fixed.annualVolatility,target.annualVolatility,pct],
    ['Sharpe ratio',fixed.sharpe,target.sharpe,number],
    ['Max drawdown',fixed.drawdown,target.drawdown,pct],
    ['Trading costs',fixed.totalCost,target.totalCost,money],
    ['Limited rebalances',fixed.constrained,target.constrained,n=>n+' / '+target.events.length],
  ];
  return <>
    <div className="vt-applied">
      <b>{settings.basis} · {money(settings.budget)} per year</b><span>{settings.frequency}</span>
      <span>Gross ≤ {pct(settings.maxGross)}</span>
      {settings.maxPosition!==undefined&&<span>Stock ≤ {pct(settings.maxPosition)}</span>}
      {settings.maxBeta!==undefined&&<span>Beta ≤ {number(settings.maxBeta)}</span>}
      {settings.maxVolatility!==undefined&&<span>Volatility ≤ {pct(settings.maxVolatility)}</span>}
      <span>{dates[0]} — {dates.at(-1)}</span><span>{result.dated?'Dated holdings':'Selected snapshot throughout · hindsight'}</span>
    </div>
    {same&&<div className="vt-note vt-warn">Both rules produced the same exposure at every rebalance.</div>}
    <div className="vt-results">
      <div className="vt-graph">
        <div className="segmented">{['Risk tracking','Performance','Rebalances'].map(t=>
          <button key={t} aria-pressed={tab===t} className={tab===t?'on':''} onClick={()=>setTab(t)}>{t}</button>)}</div>
        {tab==='Risk tracking'?<RiskPlot result={result}/>:tab==='Performance'?renderPerformance(result):
          <div className="vt-scroll vt-events"><table><thead><tr><th>Forecast close</th><th>Effective</th><th>Forecast risk</th><th>Covered gross</th><th>Beta</th><th>Limiting factor</th></tr></thead>
            <tbody>{target.events.slice().reverse().map(e=><tr key={e.asOf}><th>{e.asOf}</th><td>{e.effective}</td><td>{money(e.risk)}</td><td>{money(e.gross)}</td><td>{number(e.beta)}</td><td>{e.binding.join(' + ')||'Target met'}</td></tr>)}</tbody>
          </table></div>}
      </div>
      <Comparison headers={['Simulation','Fixed gross','Targeting']} rows={rows}/>
    </div>
    <p className="vt-note">Starting capital {money(result.initial)} · fixed gross request {money(result.fixedGross)} · 10 bps per unit of turnover · cash earns 0%
      {names.length>0&&<> · {names.join(', ')} outside the model at {coveredOnly.length} of {target.events.length} rebalances</>}</p>
  </>;
}

function useReplay(input:ReplayInput, applied:TargetSettings) {
  const worker=useRef<Worker|null>(null);
  const seq=useRef(0);
  const sent=useRef<ReplayInput|null>(null);
  const [reply,setReply]=useState<{input:ReplayInput;settings:TargetSettings;message:ReplayReply}|null>(null);
  useEffect(()=>{
    try {worker.current=new Worker(new URL('./volatility-target.worker.ts',import.meta.url),{type:'module'});}
    catch {worker.current=null;}
    return ()=>{worker.current?.terminate();worker.current=null;sent.current=null;};
  },[input]);
  useEffect(()=>{
    const id=++seq.current;
    const finish=(message:ReplayReply)=>{if(message.id===id&&seq.current===id)setReply({input,settings:applied,message});};
    const fail=()=>finish({id,error:'The comparison could not run. Reload to try again.'});
    const w=worker.current;
    if(!w){fail();return;}
    w.onmessage=({data}:MessageEvent<ReplayReply>)=>finish(data);
    w.onerror=w.onmessageerror=fail;
    try{w.postMessage({id,settings:applied,input:sent.current===input?undefined:input});sent.current=input;}
    catch{fail();}
    return ()=>{w.onmessage=null;w.onerror=null;w.onmessageerror=null;};
  },[input,applied]);
  return reply?.input===input && reply.settings===applied ? reply.message : null;
}

function Limit({label,value,onChange,unit='%',max,required=false}:{label:string;value?:number;onChange:(v?:number)=>void;unit?:string;max?:number;required?:boolean}) {
  return <label className="vt-field">{label}<span><input type="number" min="0.01" required={required} max={max} step="any" placeholder={required?"Required":"Off"} value={value??''}
    onChange={e=>onChange(e.target.value===''?undefined:e.target.valueAsNumber)}/>{unit}</span></label>;
}

export default function VolatilityTargeting({payload,history,holdings,start,end,forecast,select,renderPerformance}:Props) {
  const input=useMemo(()=>({payload,history,holdings,start,end}),[payload,history,holdings,start,end]);
  const [applied,setApplied]=useState<TargetSettings>(()=>({
    frequency:'Weekly',basis:'Residual',budget:Math.max(1,Math.round((targetCalendar(input).initial||sumHoldings(holdings))*.10)),maxGross:1
  }));
  const [draft,setDraft]=useState(applied);
  function change(update:Partial<TargetSettings>){setDraft(prev=>({...prev,...update}));}
  const pending=(Object.keys({...applied,...draft}) as (keyof TargetSettings)[]).some(k=>draft[k]!==applied[k]);
  const reply=useReplay(input,applied);
  const preview=useMemo(()=>{
    try {
      const mix=riskMix(holdings,forecast);
      return {mix,proposal:sizePortfolio(mix,draft)};
    } catch(e) {return {error:e instanceof Error?e.message:'Unable to size these positions.'};}
  },[draft,forecast,holdings]);
  const limits=[draft.maxPosition,draft.maxBeta,draft.maxVolatility].filter(x=>x!==undefined).length;
  return <section className="vt">
    <div className="vt-top">
      <form className="panel vt-settings" onSubmit={e=>{e.preventDefault();if(pending&&preview.proposal)setApplied(draft);}}>
        <header className="panel-title"><h3>Risk target</h3><MethodologyLink section="risk-targeting"/></header>
        <div className="vt-fields">
          <div className="vt-field">Risk measure<div className="segmented">{(['Residual','Total'] as const).map(b=>
            <button type="button" key={b} aria-pressed={b===draft.basis} className={b===draft.basis?'on':''} onClick={()=>change({basis:b})}>{b}</button>)}</div></div>
          <label className="vt-field">Annual target (USD)<span>$<input aria-label="Annual risk target in dollars" required type="number" min="0.01" step="any" value={Number.isFinite(draft.budget)?draft.budget:''}
            onChange={e=>change({budget:e.target.valueAsNumber})}/></span></label>
          <Limit label="Maximum gross" required max={100} value={Number.isFinite(draft.maxGross)?asPercent(draft.maxGross):undefined} onChange={v=>change({maxGross:fraction(v)??NaN})}/>
          <div className="vt-field">Rebalance<div className="segmented">{(['Weekly','Monthly'] as const).map(f=>
            <button type="button" key={f} aria-pressed={f===draft.frequency} className={f===draft.frequency?'on':''} onClick={()=>change({frequency:f})}>{f}</button>)}</div></div>
          <details className="vt-extra"><summary>Additional limits · {limits?limits+' active':'off'}</summary>
            <Limit label="Stock (% of capital)" max={100} value={asPercent(draft.maxPosition)} onChange={v=>change({maxPosition:fraction(v)})}/>
            <Limit label="Total volatility" value={asPercent(draft.maxVolatility)} onChange={v=>change({maxVolatility:fraction(v)})}/>
            <Limit label="Market beta · Mkt−RF" value={draft.maxBeta} unit="" onChange={v=>change({maxBeta:v})}/>
            <button type="button" className="vt-link" onClick={()=>change({maxBeta:undefined,maxPosition:undefined,maxVolatility:undefined})}>Clear additional limits</button>
          </details>
          <p>Long-only · no borrowing · same relative stock weights</p>
          <div className="lab-actions"><button type="submit" className="lab-run" disabled={!pending||!preview.proposal}>Run comparison</button>
            <button type="button" disabled={!pending} onClick={()=>setDraft(applied)}>Reset changes</button></div>
        </div>
      </form>
      {preview.proposal?<Preview mix={preview.mix} proposal={preview.proposal} settings={draft} asOf={forecast.asOf} select={select}/>:<div role="alert" className="panel vt-note vt-warn">{preview.error}</div>}
    </div>
    <article className="panel vt-history">
      <header className="panel-title"><h3>Historical comparison</h3>
        <span role="status" className={pending?'vt-warn':''}>{pending?'Unapplied changes · previous settings shown':reply?'error' in reply?'Comparison unavailable':'Simulated · applied settings':'Calculating forecasts…'}</span></header>
      {!reply?<p className="vt-note">Estimating risk at each rebalance…</p>:'error' in reply?<p className="vt-note vt-warn" role="alert">{reply.error}</p>:
        <Results result={reply.result} renderPerformance={renderPerformance}/>}
    </article>
  </section>;
}

const fraction=(value?:number)=>value===undefined?undefined:value/100;
const asPercent=(value?:number)=>value===undefined?undefined:Number((value*100).toFixed(6));
const sumHoldings=(holdings:ReplayInput['holdings'])=>holdings.reduce((a,h)=>a+h.value,0);
