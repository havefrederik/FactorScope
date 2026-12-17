"use client";
import {useEffect,useMemo,useState} from 'react';
import type {MarketPayload,PortfolioAnalytics} from '@/lib/analytics';
import type {ExamplePortfolioResult} from '@/lib/example-portfolio';
import type {HindsightRun} from '@/lib/hindsight-runs';
import {monitorBenchmark,portfolioMonitoringHistory,type MonitoringHistory} from '@/lib/benchmark-monitor';
import {benchmarkChoices,validateBenchmark,type BenchmarkId,type BenchmarkResult} from '@/lib/tracking-benchmark';
import {defaultRiskEstimator} from '@/lib/default-risk';
import {defaultForecastOptions} from '@/lib/forecast-horizon';
import BenchmarkComparison from './benchmark-comparison';

export default function BenchmarkMonitor({active,payload,reference,history,portfolioName,runs,selectedId,onSelect}:{active:boolean;payload:MarketPayload;reference:PortfolioAnalytics;history?:ExamplePortfolioResult|null;portfolioName:string;runs:HindsightRun[];selectedId:string;onSelect:(id:string)=>void}){
  const [benchmark,setBenchmark]=useState<BenchmarkId>('SPY');
  const [model,setModel]=useState<typeof defaultRiskEstimator|'Ledoit–Wolf'|'CM-IEWMA'>(defaultRiskEstimator);
  const [report,setReport]=useState<{key:string;result?:BenchmarkResult;error?:string;progress:number}>({key:'',progress:0});
  const run=runs.find(r=>r.id===selectedId);
  const name=run?.name??portfolioName;
  const account=useMemo<{data?:MonitoringHistory;error?:string}>(()=>{
    try{return {data:run?{dates:run.dates,curve:run.curve,holdings:run.monitoringHoldings,carry:run.policy}:portfolioMonitoringHistory(payload,reference,history)};}
    catch(e){return {error:e instanceof Error?e.message:'Portfolio history is unavailable.'};}
  },[run,payload,reference,history]);
  const key=JSON.stringify([run?.id??portfolioName,benchmark,model,account.data?.dates,account.data?.curve]);
  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();setReport({key,progress:0});
    if(!account.data)return;
    const timer=setTimeout(()=>{void monitorBenchmark(payload,account.data!,benchmark,{riskEstimator:model,academic:payload.academicFactors??null,selected:[],shrinkage:null,options:{...defaultForecastOptions,sessions:21}},progress=>{if(!controller.signal.aborted)setReport({key,progress});},controller.signal)
      .then(result=>{if(!controller.signal.aborted)setReport({key,result,progress:1});})
      .catch(e=>{if(!controller.signal.aborted)setReport({key,error:e.message,progress:1});});},0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[active,key,account,payload,benchmark,model]);
  const current=report.key===key?report:null,error=account.error??current?.error;
  return <section className="benchmark-workspace">
    <section className="panel benchmark-controls">
      <header className="panel-title"><div><h2>Benchmarks</h2><span>{account.data?.dates[0]} — {account.data?.dates.at(-1)}</span></div><a href="#about-benchmark" onClick={()=>window.dispatchEvent(new CustomEvent('factorscope-open-about'))}>Methodology ↗</a></header>
      <div className="optimizer-config-controls">
        <label>Portfolio or strategy<select aria-label="Benchmark portfolio or strategy" value={run?.id??''} onChange={e=>onSelect(e.target.value)}><option value="">{portfolioName} · portfolio history</option>{runs.slice().reverse().map(r=><option key={r.id} value={r.id}>{r.name} · {r.start} — {r.end}{r.portfolioName?` · ${r.portfolioName}`:''}</option>)}</select></label>
        <label>Benchmark<select aria-label="Monitoring benchmark" value={benchmark} onChange={e=>setBenchmark(validateBenchmark(e.target.value))}>{benchmarkChoices.map(b=><option key={b.id} value={b.id} disabled={!account.data?.holdings&&(b.id==='Current allocation'||b.id==='Equal weight')}>{b.label}</option>)}</select></label>
        <label>Forecast risk model<select aria-label="Benchmark risk model" value={model} onChange={e=>setModel(e.target.value as typeof model)}><option>{defaultRiskEstimator}</option><option value="Ledoit–Wolf">Ledoit–Wolf · stock returns</option><option>CM-IEWMA</option></select></label>
        <span className="benchmark-horizon">Tracking error · 21-session scale</span>
      </div>
    </section>
    {error?<div className="panel"><p className="lab-note" role="alert">{error}</p></div>:current?.result&&account.data?<BenchmarkComparison key={key} benchmark={current.result} portfolio={account.data.curve} name={name}/>:<p className="lab-note" role="status">Calculating benchmark comparison… {Math.round((current?.progress??0)*100)}%</p>}
  </section>;
}
