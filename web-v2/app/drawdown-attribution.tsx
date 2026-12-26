"use client";

import {useEffect,useMemo,useState,type MouseEvent} from 'react';
import {byHolding,drawdownPath,sum,type Contribution,type DrawdownRequest,type DrawdownResult,type Episode} from '../lib/drawdown-attribution';
import type {OverviewSelection,DrawdownView} from '../lib/analysis-navigation';
import type {DrawdownReply} from './drawdown.worker';
import MethodologyLink from './methodology-link';

type Props=Omit<DrawdownRequest,'episode'> & {
  sectors:Record<string,string>;
  selection:OverviewSelection;
  onSelection:(next:OverviewSelection)=>void;
};
type Period=ReturnType<typeof drawdownPath>;
type Days=Props['history']['days'];
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const money=(v:number)=>Math.abs(v)<.005?'$0':Math.abs(v)<.5?(v<0?'−':'')+'<$1':usd.format(v);
const percent=(v:number)=>(v*100).toFixed(2)+'%';
const points=(v:number,peak:number)=>{
  const pp=100*v/peak;
  return Math.abs(v)<.005?'0.00':(v>0?'+':'−')+(Math.abs(pp)<.005?'<0.01':Math.abs(pp).toFixed(2));
};
const tone=(v:number)=>v<=-.005?'dd-loss':v>=.005?'dd-gain':'';
const formatDate=new Intl.DateTimeFormat('en-US',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const pretty=(date:string)=>formatDate.format(new Date(date+'T00:00:00Z'));

function useAttribution(request:DrawdownRequest|null) {
  const [reply,setReply]=useState<{request:DrawdownRequest;value:DrawdownReply}>();
  useEffect(()=>{
    if(!request)return;
    let worker:Worker|undefined;
    const failed=()=>setReply({request,value:{error:'Could not calculate drawdown attribution. Reload to try again.'}});
    try{
      worker=new Worker(new URL('./drawdown.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=({data}:MessageEvent<DrawdownReply>)=>setReply({request,value:data});
      worker.onerror=worker.onmessageerror=failed;
      worker.postMessage(request);
    }catch{failed();}
    return ()=>worker?.terminate();
  },[request]);
  return request&&reply?.request===request?reply.value:null;
}

function DrawdownChart({days,path,episode,choose}:{days:Days;path:Period;episode:Episode;choose:(episode:Episode)=>void}){
  const [hover,setHover]=useState<number|null>(null);
  const {depths,episodes}=path;
  const last=depths.length-1;
  const x=(i:number)=>1000*i/last;
  const y=(i:number)=>3+91*depths[i]/episodes[0].depth;
  const line=(from:number,to:number)=>depths.slice(from,to+1).map((_,j)=>
    (j?'L':'M')+x(from+j).toFixed(2)+','+y(from+j).toFixed(2)).join('');
  const series=useMemo(()=>line(0,last),[path]);
  const ticks=last<4?[0,1]:[0,.25,.5,.75,1];
  const axisDate=(date:string)=>last<100?pretty(date).split(',')[0]:pretty(date).replace(/ \d+,/,'');
  const {peak,trough,recovery}=episode;
  const selected=line(peak,trough);
  const index=(e:MouseEvent<HTMLDivElement>)=>{
    // Adjacent sessions may be less than a pixel apart on long histories.
    const marker=e.target instanceof HTMLElement?e.target.dataset.session:undefined;
    if(marker!==undefined)return Number(marker);
    const rect=e.currentTarget.getBoundingClientRect();
    return Math.max(0,Math.min(last,Math.round((e.clientX-rect.left)*last/rect.width)));
  };
  const focus=hover!==null&&days[hover]?hover:null;
  return <div className="dd-chart">
    <div className="dd-scale"><span>0%</span><span>{percent(episodes[0].depth)}</span></div>
    <div className="dd-plot" onMouseMove={e=>setHover(index(e))} onMouseLeave={()=>setHover(null)}
      onClick={e=>{
        const i=index(e);
        const hit=episodes.find(p=>p.peak<=i&&(p.recovery===null||p.recovery>i));
        if(hit)choose(hit);
      }}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img"
        aria-label={'Portfolio drawdowns from '+days[0].date+' to '+days[last].date+'. Selected decline '+percent(episode.depth)+' through '+days[trough].date}>
        {[3,48.5,94].map(v=><path key={v} d={'M0 '+v+'H1000'} stroke="var(--line)" strokeDasharray={v===3?'':'3 4'}/>)}
        <path d={series+'L1000,3Z'} fill="var(--dd-muted)" fillOpacity=".15"/>
        <path d={series} fill="none" stroke="var(--dd-muted)" strokeWidth="1.25" vectorEffect="non-scaling-stroke"/>
        <rect x={x(peak)} y="3" width={Math.max(1,x(trough)-x(peak))} height="94" fill="var(--dd-down)" opacity=".09"/>
        <path d={selected+'L'+x(trough)+',3Z'} fill="var(--dd-down)" fillOpacity=".29"/>
        <path d={selected} fill="none" stroke="var(--dd-down)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        {recovery!==null&&<path d={line(trough,recovery)} fill="none" stroke="var(--dd-up)" strokeWidth="1.65" vectorEffect="non-scaling-stroke"/>}
      </svg>
      {[peak,trough,recovery].map((i,k)=>i!==null&&<i key={k} data-session={i} className={'dd-dot dd-dot-'+k} style={{left:x(i)/10+'%',top:y(i)+'%'}}/>)}
      {focus!==null&&<>
        <i className="dd-guide" style={{left:x(focus)/10+'%'}}/>
        <span className="dd-tooltip" style={{left:'clamp(72px, '+x(focus)/10+'%, 100% - 72px)'}}>{days[focus].date} · {percent(depths[focus])}</span>
      </>}
      <div className="dd-axis">{ticks.map(f=><span key={f}>{axisDate(days[Math.round(f*last)].date)}</span>)}</div>
    </div>
  </div>;
}

function FactorTable({amount,names,peakNav,single}:{amount:Contribution;names:string[];peakNav:number;single:boolean}) {
  const [expanded,setExpanded]=useState(false);
  const {factors,covered,rf,unexplained,unmodeled,costs,unresolved,pnl}=amount;
  const rows:{label:string;value:number;sub?:boolean;styles?:boolean}[]=[];
  if(covered){
    rows.push({label:names[0],value:factors[0]},{label:'Style factors',value:sum(factors.slice(1)),styles:true});
    if(expanded)names.slice(1).forEach((label,k)=>rows.push({label,value:factors[k+1],sub:true}));
    rows.push({label:'Risk-free',value:rf},{label:'Unexplained',value:unexplained});
  }
  if(amount.priced>covered)rows.push({label:'Stocks outside model',value:unmodeled});
  if(costs)rows.push({label:'Trading costs',value:costs});
  if(Math.abs(unresolved)>=.005||amount.priced<amount.gross)rows.push({label:'Unresolved',value:unresolved});
  const scale=Math.max(.01,...rows.map(row=>Math.abs(row.value)));
  return <div className="dd-scroll"><table className="dd-factors">
    <thead><tr><th scope="col">Source</th><th aria-hidden="true"/><th scope="col">P&amp;L</th><th scope="col" title="Percentage points of the peak portfolio value">Impact (pp)</th></tr></thead>
    <tbody>{rows.map(({label,value,styles,sub})=><tr key={label} className={sub?'dd-sub':''}>
      <th scope="row">{styles?<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>Style factors <span aria-hidden="true">{expanded?'▴':'▾'}</span></button>:label}</th>
      <td aria-hidden="true"><div className="dd-bars"><i className={tone(value)} style={{width:Math.abs(value)/scale*49+'%',[value<0?'right':'left']:'50%'}}/></div></td>
      <td>{money(value)}</td><td className={tone(value)}>{points(value,peakNav)}</td></tr>)}</tbody>
    <tfoot><tr><th scope="row">{single?'Session P&L':'Peak to trough'}</th><td/><td>{money(pnl)}</td><td className={tone(pnl)}>{points(pnl,peakNav)}</td></tr></tfoot>
  </table></div>;
}

type DetailRow=Contribution & {label:string;opening?:number;adjustment?:boolean};
type BreakdownProps={result:DrawdownResult;sectors:Props['sectors'];selection:OverviewSelection;change:(view:DrawdownView,session?:string)=>void};

function DetailTable({view,days,amount,sectors,peakNav,drill}:{
  view:Exclude<DrawdownView,'Factors'>;days:DrawdownResult['days'];amount:Contribution;
  sectors:Props['sectors'];peakNav:number;drill:(date:string)=>void;
}){
  const [sort,setSort]=useState<{field:string;asc:boolean}>();
  const daily=view==='Days',opening=days.length===1&&view==='Stocks';
  const rows:DetailRow[]=daily?days.map(d=>({...d,label:d.date})):byHolding(days,view==='Sectors'?sectors:undefined);
  if(opening){
    const stocks=new Map(days[0].stocks.map(s=>[s.ticker,s.opening]));
    for(const row of rows)row.opening=stocks.get(row.label);
  }
  const columns:{label:string;get:(r:DetailRow)=>number|null;impact?:boolean}[]=[
    {label:'P&L',get:r=>r.pnl},{label:'Impact (pp)',get:r=>r.pnl,impact:true},
    ...(opening?[{label:'Opening',get:(r:DetailRow)=>r.opening??null}]:[]),
    {label:'Market',get:r=>r.factors[0]},{label:'Styles',get:r=>sum(r.factors.slice(1))},
    {label:'Risk-free',get:r=>r.rf},{label:'Unexplained',get:r=>r.unexplained},
  ];
  if(amount.priced>amount.covered)columns.push({label:'Outside model',get:r=>r.unmodeled});
  if(daily)columns.push({label:'Costs',get:r=>r.costs},{label:'Unresolved',get:r=>r.unresolved});
  const value=(r:DetailRow,c:typeof columns[number])=>{
    if(c.label==='Opening')return c.get(r);
    if(c.label==='P&L'||c.impact)return !daily&&!r.priced&&!r.adjustment&&r.gross?null:c.get(r);
    if(r.adjustment)return null;
    if(['Market','Styles','Risk-free','Unexplained'].includes(c.label)&&!r.covered)return null;
    return c.get(r);
  };
  if(sort){
    const col=columns.find(c=>c.label===sort.field);
    if(col)rows.sort((a,b)=>{
      const x=value(a,col),y=value(b,col);
      return x===null?Number(y!==null):y===null?-1:(x-y)*(sort.asc?1:-1);
    });
  }
  if(!daily){
    if(amount.costs)rows.push({...amount,label:'Trading costs',pnl:amount.costs,adjustment:true});
    if(Math.abs(amount.unresolved)>=.005||amount.priced<amount.gross)
      rows.push({...amount,label:'Unresolved',pnl:amount.unresolved,adjustment:true});
  }
  const cells=(r:DetailRow)=>columns.map(c=>{
    const v=value(r,c);
    return <td key={c.label} className={c.impact&&v!==null?tone(v):''}>{v===null?'—':c.impact?points(v,peakNav):money(v)}</td>;
  });
  return <div className="dd-scroll dd-detail" tabIndex={0} role="region" aria-label={'Contributions by '+view.toLowerCase()}>
    <table><thead><tr><th scope="col">{daily?'Session':view==='Stocks'?'Stock':'Sector'}</th>
      {columns.map(({label})=><th key={label} scope="col" aria-sort={sort?.field===label?(sort.asc?'ascending':'descending'):'none'}>
        <button type="button" onClick={()=>setSort({field:label,asc:sort?.field!==label||!sort.asc})}>{label}{sort?.field===label?(sort.asc?' ↑':' ↓'):''}</button>
      </th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.label}>
        <th scope="row">{daily?<button type="button" title="Inspect stocks on this day" onClick={()=>drill(row.label)}>{row.label} ↗</button>:row.label}
          {!daily&&!row.adjustment&&row.covered<row.gross&&<span className="dd-flag" title="Incomplete model coverage"> *</span>}
        </th>{cells(row)}</tr>)}</tbody>
      <tfoot><tr><th scope="row">{days.length===1?'Session P&L':'Peak to trough'}</th>{cells({...amount,label:'Total'})}</tr></tfoot>
    </table>
  </div>;
}

function Breakdown({result,selection,sectors,change}:BreakdownProps){
  const {days,total,peakNav,names}=result;
  const view=selection.breakdown??'Factors';
  const selected=view==='Days'?undefined:days.find(d=>d.date===selection.session);
  const scope=selected?[selected]:days;
  const amount=selected??total;
  const issues=new Map<string,Set<string>>();
  for(const d of scope)for(const stock of d.stocks)if(stock.issue){
    if(!issues.has(stock.issue))issues.set(stock.issue,new Set());
    issues.get(stock.issue)!.add(stock.ticker);
  }
  const coverage=amount.gross?percent(amount.covered/amount.gross):'—';
  return <>
    <div className="dd-tools">
      <div className="segmented" role="group" aria-label="Drawdown breakdown">
        {(['Factors','Stocks','Sectors','Days'] as const).map(mode=><button type="button" key={mode}
          aria-pressed={mode===view} className={mode===view?'on':''} onClick={()=>change(mode,mode==='Days'?undefined:selected?.date)}>{mode}</button>)}
      </div>
      {view==='Days'?<span>{days.length} {days.length===1?'session':'sessions'}</span>:
        <select aria-label="Attribution interval" value={selected?.date??''} onChange={e=>change(view,e.target.value||undefined)}>
          <option value="">Full decline · {days.length} {days.length===1?'session':'sessions'}</option>
          {days.map(d=><option key={d.date} value={d.date}>{d.date} · {money(d.pnl)}</option>)}
        </select>}
    </div>
    {selected&&<div className="dd-inspect"><button type="button" onClick={()=>change(view)}>← Full decline</button>
      <span>Holdings entering {selected.date} · {money(selected.pnl)}</span></div>}
    {view==='Factors'?<FactorTable amount={amount} names={names} peakNav={peakNav} single={!!selected}/>:
      <DetailTable key={view+(selected?.date??'')} view={view} days={scope} amount={amount} peakNav={peakNav} sectors={sectors} drill={date=>change('Stocks',date)}/>}
    <div className="dd-footer">
      {issues.size?<details><summary>Model coverage · {coverage} <span className="dd-flag">ⓘ</span></summary>
        {[...issues].map(([issue,stocks])=><p key={issue}>{issue} · {[...stocks].join(', ')}</p>)}
      </details>:<span>Model coverage · {coverage}</span>}
      <span>Peak capital · {usd.format(peakNav)}</span>
    </div>
  </>;
}

export default function DrawdownAttribution({payload,history,sectors,selection,onSelection}:Props) {
  const {days}=history;
  const path=useMemo(()=>drawdownPath(days),[days]);
  const {episodes}=path;
  const episode=episodes.find(p=>days[p.trough].date===selection.trough)??episodes[0];
  const request=useMemo(()=>episode?{payload,episode,history:{days,tickers:history.tickers,rebalances:history.rebalances}}:null,
    [payload,episode,days,history.tickers,history.rebalances]);
  const reply=useAttribution(request);
  if(!episode)return <p className="dd-empty" role="status">No drawdowns in this period.</p>;
  const {peak,trough,recovery,depth}=episode;
  const choose=(p:Episode)=>onSelection({chart:'Drawdowns',trough:days[p.trough].date,breakdown:selection.breakdown});
  const change=(breakdown:DrawdownView,session?:string)=>onSelection({chart:'Drawdowns',trough:days[trough].date,breakdown,session});
  return <section className="dd" aria-label="Drawdown attribution">
    <div className="dd-tools">
      <select aria-label="Drawdown episode" value={trough} onChange={e=>choose(episodes.find(p=>p.trough===Number(e.target.value))!)}>
        {episodes.map((p,i)=><option key={p.trough} value={p.trough}>
          {i===0?'Max drawdown':'#'+(i+1)} · {percent(p.depth)} · {days[p.trough].date}
        </option>)}
      </select>
      <MethodologyLink section="drawdowns"/>
    </div>
    <div className="dd-summary">
      <div><span>Peak</span><strong>{pretty(days[peak].date)}</strong><small>{usd.format(days[peak].nav)}</small></div>
      <div><span>Trough</span><strong>{pretty(days[trough].date)}</strong><small>{usd.format(days[trough].nav)}</small></div>
      <div><span>Recovery</span><strong>{recovery===null?'Unrecovered':pretty(days[recovery].date)}</strong>
        <small>{recovery===null?'As of '+days.at(-1)!.date:(recovery-trough)+(recovery-trough===1?' session':' sessions')+' after low'}</small></div>
      <div><span>Drawdown</span><strong className="dd-loss">{percent(depth)}</strong><small>{money(days[trough].nav-days[peak].nav)}</small></div>
    </div>
    <DrawdownChart path={path} days={days} episode={episode} choose={choose}/>
    {!reply?<p className="dd-empty" role="status">Calculating contributions…</p>:'error' in reply?
      <p className="dd-empty" role="alert">{reply.error}</p>:
      <Breakdown result={reply.result} sectors={sectors} selection={selection} change={change}/>}
  </section>;
}
