"use client";
import MethodologyLink from "./methodology-link";
import {useEffect,useMemo,useState} from 'react';
import type {MarketPayload,PortfolioAnalytics} from '@/lib/analytics';
import type {ExamplePortfolioResult} from '@/lib/example-portfolio';
import type {HindsightRun} from '@/lib/hindsight-runs';
import type {BenchmarkReport,BenchmarkRequest} from './benchmark-monitor.worker';
import {portfolioMonitoringHistory,type MonitoringHistory} from '@/lib/benchmark-monitor';
import {benchmarkChoices,validateBenchmark,type BenchmarkId,type BenchmarkResult} from '@/lib/tracking-benchmark';
import {defaultRiskEstimator} from '@/lib/default-risk';
import {defaultForecastOptions} from '@/lib/forecast-horizon';
import BenchmarkComparison from './benchmark-comparison';
import {useBenchmarkBeta,type BetaSource,type BetaState} from './use-benchmark-beta';
import {betaReferenceName,type BetaEstimator} from '../lib/benchmark-beta';

export function BetaComparison({state}:{state:BetaState}){
  const {result:beta,pending,error,benchmark}=state;
  const fmt=(v:number|null)=>v==null?'—':v.toFixed(3);
  return <section className="beta-comparison" aria-label="Benchmark beta">
    <div><h3>Beta vs {betaReferenceName(benchmark)}</h3>
      {beta&&<small>Fixed weights at {beta.asOf}{beta.grossCoverage!==null&&` · ${(100*beta.grossCoverage).toFixed(2)}% gross covered`}</small>}
    </div>
    {beta?<><div><span>Historical · {beta.observations} sessions</span><strong>{fmt(beta.historical)}</strong><small>{beta.start} – {beta.asOf}</small></div>
      <div><span>Predicted · next {beta.sessions} sessions</span><strong>{fmt(beta.predicted)}</strong><small>Forecast as of {beta.asOf}</small></div>
      {(beta.excluded.length>0||beta.forecastError||beta.historical===null)&&<p role="status">
        {beta.excluded.length>0&&`Both estimates exclude ${beta.excluded.join(', ')}. `}
        {beta.historical===null&&'Historical benchmark variance is zero. '}{beta.forecastError}
      </p>}</>:<p role="status">{pending?'Calculating beta…':error||'Holdings are unavailable for beta estimation.'}</p>}
  </section>;
}

export default function BenchmarkMonitor({active,payload,reference,history,portfolioName,runs,selectedId,onSelect,betaSource,benchmark,setBenchmark,model,setModel}:{model:BetaEstimator;setModel:(model:BetaEstimator)=>void;betaSource:BetaSource|null;benchmark:BenchmarkId;setBenchmark:(id:BenchmarkId)=>void;active:boolean;payload:MarketPayload;reference:PortfolioAnalytics;history?:ExamplePortfolioResult|null;portfolioName:string;runs:HindsightRun[];selectedId:string;onSelect:(id:string)=>void}){
  const [report,setReport]=useState<{key:string;result?:BenchmarkResult;error?:string;progress:number}>({key:'',progress:0});
  const run=runs.find(r=>r.id===selectedId);
  const name=run?.name??portfolioName;
  const account=useMemo<{data?:MonitoringHistory;error?:string}>(()=>{
    try{return {data:run?{dates:run.dates,curve:run.curve,holdings:run.monitoringHoldings,carry:run.policy}:portfolioMonitoringHistory(payload,reference,history)};}
    catch(e){return {error:e instanceof Error?e.message:'Portfolio history is unavailable.'};}
  },[run,payload,reference,history]);
  const beta=useBenchmarkBeta(active?payload:null,run?null:betaSource,benchmark,model,run?account.data:undefined);
  const key=JSON.stringify([run?.id??portfolioName,benchmark,model,account.data?.dates,account.data?.curve]);
  useEffect(()=>{
    if(!active)return;
    setReport({key,progress:0});
    if(!account.data)return;
    const request:BenchmarkRequest={payload,history:account.data,benchmark,settings:{
      riskEstimator:model,academic:payload.academicFactors??null,selected:[],shrinkage:null,
      options:{...defaultForecastOptions,sessions:21}
    }};
    let worker:Worker|undefined,live=true;
    const update=(report:BenchmarkReport)=>{
      if(!live)return;
      setReport({key,...report});
      if(report.error||report.result){live=false;worker?.terminate();}
    };
    const fail=()=>update({progress:1,error:"Benchmark comparison failed. Change the benchmark or risk model to retry."});
    try{
      worker=new Worker(new URL('./benchmark-monitor.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=({data}:MessageEvent<BenchmarkReport>)=>update(data);
      worker.onerror=worker.onmessageerror=fail;
      worker.postMessage(request);
    }catch{fail();}
    return ()=>{live=false;worker?.terminate();};
  },[active,key,account,payload,benchmark,model]);
  const current=report.key===key?report:null,error=account.error??current?.error;
  return <section className="benchmark-workspace">
    <section className="panel benchmark-controls">
      <header className="panel-title"><div><h2>Benchmarks</h2><span>{account.data?.dates[0]} — {account.data?.dates.at(-1)}</span></div><MethodologyLink section="benchmark"/></header>
      <div className="optimizer-config-controls">
        <label>Portfolio or strategy<select aria-label="Benchmark portfolio or strategy" value={run?.id??''} onChange={e=>onSelect(e.target.value)}><option value="">{portfolioName} · portfolio history</option>{runs.slice().reverse().map(r=><option key={r.id} value={r.id}>{r.name} · {r.start} — {r.end}{r.portfolioName?` · ${r.portfolioName}`:''}</option>)}</select></label>
        <label>Benchmark<select aria-label="Monitoring benchmark" value={benchmark} onChange={e=>setBenchmark(validateBenchmark(e.target.value))}>{benchmarkChoices.map(b=><option key={b.id} value={b.id} disabled={!account.data?.holdings&&(b.id==='Current allocation'||b.id==='Equal weight')}>{b.label}</option>)}</select></label>
        <label>Forecast risk model<select aria-label="Benchmark risk model" value={model} onChange={e=>setModel(e.target.value as typeof model)}><option>{defaultRiskEstimator}</option><option value="Ledoit–Wolf">Ledoit–Wolf · stock returns</option><option value="CM-IEWMA">CM-IEWMA · stock returns</option></select></label>
        <span className="benchmark-horizon">Beta · 5 sessions<br/>Tracking error · 21 sessions</span>
      </div>
      {(!error||error!==beta.error)&&<BetaComparison state={beta}/>}
    </section>
    {error?<div className="panel"><p className="lab-note" role="alert">{error}</p></div>:current?.result&&account.data?<BenchmarkComparison key={key} benchmark={current.result} portfolio={account.data.curve} name={name}/>:<p className="lab-note" role="status">Calculating benchmark comparison… {Math.round((current?.progress??0)*100)}%</p>}
  </section>;
}
