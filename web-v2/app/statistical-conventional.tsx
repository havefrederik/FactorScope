"use client";
import {useEffect,useState} from 'react';
import {strongestConventionalFactors,type StatisticalConventional} from '@/lib/statistical-public';
import {statisticalApiUrl} from '@/lib/statistical-client';

const format=(value:number|null)=>value===null?'—':`${value>=0?'+':''}${value.toFixed(2)}`;
export default function StatisticalConventionalPanel({asOf,variant,selected,onSelect}:{asOf:string;variant:string;selected:number;onSelect:(factor:number)=>void}){
 const [result,setResult]=useState<StatisticalConventional|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setResult(null);setError('');
  fetch(statisticalApiUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({view:'conventional',asOf,variant}),signal:controller.signal})
   .then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error??'Factor relationships could not be loaded.');return body as StatisticalConventional;})
   .then(value=>{if(!controller.signal.aborted)setResult(value);})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return()=>controller.abort();
 },[asOf,variant,retry]);
 // Never pair a previous date's relationships with a newly selected model date.
 const current=result?.asOf===asOf&&result.variant===variant?result:null,c=current?.conventional;
 const ranked=current?strongestConventionalFactors(current,selected):[];
 return <section className="panel stat-panel stat-conventional" aria-label="Conventional factor relationships">
  <header><div><h2>Conventional factor relationships</h2><span>Model as of {asOf}</span></div><label>Statistical factor<select aria-label="Compare statistical factor with conventional factors" value={selected} onChange={e=>onSelect(Number(e.target.value))}>{Array.from({length:20},(_,k)=><option key={k} value={k}>F{k+1}</option>)}</select></label></header>
  {error?<p className="stat-error" role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>Retry comparison</button></p>:!current?<p className="stat-note" aria-live="polite">Loading conventional factor relationships…</p>:!c?<p className="stat-note">Conventional factor comparisons are unavailable for this model date.</p>:<>
   <div className="stat-conventional-matches"><div><strong>F{selected+1} · strongest relationships</strong><span>{c.observations} daily observations · {c.startDate} — {c.endDate}</span></div>{ranked.slice(0,2).map(item=><article key={item.name}><span>{item.name}</span><strong className={item.correlation<0?'negative':'positive'}>{format(item.correlation)}</strong><small>correlation</small></article>)}</div>
   <div className="stat-conventional-bars">{ranked.map(item=><div key={item.name}><span>{item.name}</span><i><b style={{left:item.correlation<0?`${50+50*item.correlation}%`:'50%',width:`${50*Math.abs(item.correlation)}%`,background:item.correlation<0?'#e49b76':'#63b5ff'}}/></i><strong>{format(item.correlation)}</strong></div>)}</div>
   <p className="stat-note">Ranked by correlation strength; signs show direction. These are historical relationships, not fixed factor identities. <button className="text-link" onClick={()=>window.dispatchEvent(new Event('factorscope-open-about'))}>Methodology in About ↗</button></p>
   <details className="stat-conventional-all"><summary>Compare all 20 statistical factors</summary><div className="stat-table-scroll"><table className="stat-heatmap"><caption>Signed correlations · {c.startDate} — {c.endDate}</caption><thead><tr><th>Statistical factor</th>{c.names.map(name=><th key={name}>{name}</th>)}</tr></thead><tbody>{c.correlations.map((row,k)=><tr key={k}><th><button aria-label={`Inspect conventional relationships for F${k+1}`} aria-pressed={selected===k} onClick={()=>onSelect(k)}>F{k+1}</button></th>{row.map((value,j)=><td key={j} style={{background:value===null?'transparent':`rgba(${value>=0?'65,157,224':'224,126,88'},${Math.abs(value)*.65})`}}>{format(value)}</td>)}</tr>)}</tbody></table></div></details>
  </>}
 </section>;
}
