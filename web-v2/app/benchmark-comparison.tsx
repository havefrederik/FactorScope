"use client";
import {useEffect,useRef,useState} from 'react';
import {benchmarkMonthlyCsv,type BenchmarkResult} from '@/lib/tracking-benchmark';

const pct=(v:number|null)=>v===null?'—':`${(v*100).toFixed(2)}%`;
const pp=(v:number)=>`${v>0?'+':''}${(v*100).toFixed(2)} pp`;
export default function BenchmarkComparison({benchmark:b,portfolio,name}:{benchmark:BenchmarkResult;portfolio:number[];name:string}){
  const [view,setView]=useState<'performance'|'tracking'>('performance'),[hover,setHover]=useState<number|null>(null);
  const chartRef=useRef<SVGSVGElement>(null),[chartWidth,setChartWidth]=useState(980);
  useEffect(()=>{const el=chartRef.current;if(!el)return;const observer=new ResizeObserver(([entry])=>setChartWidth(Math.max(280,entry.contentRect.width)));observer.observe(el);return ()=>observer.disconnect();},[]);
  const tracking=view==='tracking',dates=tracking?b.monthly.map(m=>m.month):b.dates;
  const lines=tracking?[b.monthly.map(m=>m.forecast),b.monthly.map(m=>m.realized)]:[portfolio.map(v=>v/portfolio[0]-1),b.curve.map(v=>v/b.curve[0]-1)];
  const labels=tracking?['Forecast · 21 sessions','Realized · 21-session scale']:[name,b.label];
  const colors=['#d0cbbb','#55c6e8'];
  const values=lines.flat().filter((v):v is number=>v!==null),low=Math.min(0,...values),high=Math.max(.001,...values),pad=(high-low)*.08;
  const y=(v:number)=>280-(v-low+pad)/(high-low+2*pad)*240,x=(i:number)=>60+i/Math.max(1,dates.length-1)*(chartWidth-90);
  const selected=Math.min(hover??dates.length-1,dates.length-1);
  function path(values:(number|null)[]){let active=false;return values.map((v,i)=>{if(v===null){active=false;return '';}const prefix=active?'L':'M';active=true;return `${prefix}${x(i)},${y(v)}`;}).join(' ');}
  function exportRows(){const url=URL.createObjectURL(new Blob([benchmarkMonthlyCsv(b)],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=`benchmark-${b.id.replaceAll(' ','-')}-monthly.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <section className="panel benchmark-comparison" aria-label="Benchmark comparison">
    <header className="panel-title"><div><h3>Benchmark comparison</h3><span>{b.label} · {b.dates[0]} — {b.dates.at(-1)}</span></div><button onClick={exportRows}>Export monthly results</button></header>
    <div className="benchmark-metrics">
      <div><span>{name} return</span><strong>{pct(portfolio.at(-1)!/portfolio[0]-1)}</strong></div>
      <div><span>Benchmark return</span><strong>{pct(b.curve.at(-1)!/b.curve[0]-1)}</strong></div>
      <div><span>Return difference</span><strong>{pp(b.activeReturn)}</strong></div>
      <div><span>Realized tracking error</span><strong>{pct(b.realizedMonthly)}</strong><small>21-session scale · selected period</small></div>
    </div>
    <div className="benchmark-chart-controls" role="group" aria-label="Benchmark chart view"><button aria-pressed={!tracking} onClick={()=>{setView('performance');setHover(null);}}>Performance</button><button aria-pressed={tracking} onClick={()=>{setView('tracking');setHover(null);}}>Monthly tracking error</button><a href="#about-benchmark" onClick={()=>window.dispatchEvent(new CustomEvent('factorscope-open-about'))}>Methodology</a></div>
    <div className="benchmark-chart" tabIndex={0} role="group" aria-label={`${tracking?'Monthly tracking error':'Portfolio and benchmark cumulative returns'}. Use arrow keys to inspect dates.`} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();setHover(e.key==='Home'?0:e.key==='End'?dates.length-1:Math.max(0,Math.min(dates.length-1,selected+(e.key==='ArrowRight'?1:-1))));}}}>
      <div className="benchmark-legend" aria-live="polite"><span>{dates[selected]}</span>{labels.map((label,j)=><span key={label}><i style={{background:colors[j]}}/>{label} <b>{pct(lines[j][selected]??null)}</b></span>)}</div>
      {tracking&&b.monthly[selected]?.forecastNote&&<p className="benchmark-coverage">{b.monthly[selected].forecastNote}</p>}
      <svg ref={chartRef} viewBox={`0 0 ${chartWidth} 330`} role="img" aria-label={tracking?'Forecast and realized monthly tracking error':'Cumulative portfolio and benchmark returns'} onMouseLeave={()=>setHover(null)} onMouseMove={e=>{const r=e.currentTarget.getBoundingClientRect();setHover(Math.max(0,Math.min(dates.length-1,Math.round(((e.clientX-r.left)/r.width*chartWidth-60)/(chartWidth-90)*(dates.length-1)))));}}>
        {Array.from({length:5},(_,i)=>low+(high-low)*i/4).map(v=><g key={v}><line x1="60" x2={chartWidth-30} y1={y(v)} y2={y(v)} stroke="#2c3437"/><text x="50" y={y(v)+4} textAnchor="end">{(v*100).toFixed(1)}%</text></g>)}
        {lines.map((values,j)=><path key={j} d={path(values)} fill="none" stroke={colors[j]} strokeWidth="2.5" strokeDasharray={tracking&&j===0?'7 4':undefined}/>)}
        {selected>=0&&<line x1={x(selected)} x2={x(selected)} y1="30" y2="280" stroke="#718087" strokeDasharray="3 4"/>}
        {lines.map((values,j)=>values[selected]!=null&&<circle key={j} cx={x(selected)} cy={y(values[selected]!)} r="4" fill={colors[j]}/>)}
        {[...new Set([0,Math.floor((dates.length-1)/2),dates.length-1])].map(i=><text key={i} x={x(i)} y="315" textAnchor={i===0?'start':i===dates.length-1?'end':'middle'}>{dates[i]}</text>)}
      </svg>
    </div>
    <details className="benchmark-months"><summary>Monthly results · {b.monthly.length} months</summary><div className="table-scroll"><table><thead><tr><th>Month</th><th>Forecast as of</th><th>Forecast TE · 21 sessions</th><th>Realized TE · 21-session scale</th><th>{name} return</th><th>Benchmark return</th><th>Difference</th><th>Sessions</th></tr></thead><tbody>{b.monthly.map(m=><tr key={m.month}><th>{m.month}{m.partial&&<small>Partial month</small>}</th><td>{m.forecastDate}</td><td>{pct(m.forecast)}{m.forecastNote&&<small>{m.forecastNote}</small>}{m.forecastError&&<small>{m.forecastError}</small>}</td><td>{pct(m.realized)}{m.realized===null&&<small>Fewer than 10 sessions</small>}</td><td>{pct(m.portfolioReturn)}</td><td>{pct(m.benchmarkReturn)}</td><td>{pp(m.activeReturn)}</td><td>{m.observations}</td></tr>)}</tbody></table></div></details>
  </section>;
}
