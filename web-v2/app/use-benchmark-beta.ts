"use client";
import {useEffect,useMemo,useState} from 'react';
import {currentBetaBook,savedBetaBook,type BetaRequest,type BetaEstimator} from '../lib/benchmark-beta';
import type {AnalyticsHolding,MarketPayload,PortfolioAnalytics} from '../lib/analytics';
import type {ExamplePortfolioResult} from '../lib/example-portfolio';
import {benchmarkTicker,type BenchmarkId} from '../lib/tracking-benchmark';
import {portfolioMonitoringHistory,type MonitoringHistory} from '../lib/benchmark-monitor';
import type {BetaReply} from './benchmark-beta.worker';

export type BetaSource={asOf:string;holdings:AnalyticsHolding[];reference:PortfolioAnalytics;history?:ExamplePortfolioResult|null};

export function useBenchmarkBeta(payload:MarketPayload|null,source:BetaSource|null,
  benchmark:BenchmarkId,model:BetaEstimator,run?:MonitoringHistory) {
  const input=useMemo<{request?:BetaRequest;error?:string}>(()=>{
    if(!payload||(!source&&!run))return {};
    try{
      const book=run?savedBetaBook(run):currentBetaBook(source!.holdings,source!.asOf);
      const history=benchmarkTicker(benchmark)?undefined:run??portfolioMonitoringHistory(payload,source!.reference,source!.history);
      return {request:{payload,book,benchmark,model,history}};
    }catch(error){return {error:error instanceof Error?error.message:'Holdings are unavailable.'};}
  },[payload,source,benchmark,model,run]);
  const {request}=input;
  const [reply,setReply]=useState<{request:BetaRequest;message:BetaReply}|null>(null);
  useEffect(()=>{
    if(!request)return;
    let active=true,worker:Worker|undefined;
    function finish(message:BetaReply){
      if(!active)return;
      active=false;
      worker?.terminate();
      setReply({request:request!,message});
    }
    const fail=()=>finish({error:'Beta calculation failed. Retry by selecting the benchmark again.'});
    try{
      worker=new Worker(new URL('./benchmark-beta.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=({data}:MessageEvent<BetaReply>)=>finish(data);
      worker.onerror=worker.onmessageerror=fail;
      worker.postMessage(request);
    }catch{fail();}
    return ()=>{active=false;worker?.terminate();};
  },[request]);
  const message=request&&reply?.request===request?reply.message:null;
  return {benchmark,result:message&&'result' in message?message.result:null,
    error:input.error??(message&&'error' in message?message.error:''),pending:!!request&&!message};
}
export type BetaState=ReturnType<typeof useBenchmarkBeta>;
