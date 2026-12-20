"use client";
import {useEffect,useMemo,useState} from 'react';
import type {AnalyticsHolding,MarketPayload} from '../lib/analytics';
import type {ForecastMessage,ForecastRequest,ForecastResult} from './cm-forecast.worker';

export type CmState={result:ForecastResult|null;pending:boolean;error:string};

export function useCmForecast(payload:MarketPayload|null,holdings:AnalyticsHolding[],date:string|undefined,mode:ForecastRequest['mode']):CmState {
  // The forecast is daily. Changing only the reporting horizon reuses the same fit.
  const request=useMemo(()=>payload?{payload,holdings,date,mode}:null,[payload,holdings,date,mode]);
  const [reply,setReply]=useState<{request:ForecastRequest;message:ForecastMessage}|null>(null);
  useEffect(()=>{
    if(!request)return;
    let active=true;
    let worker:Worker|undefined;
    const finish=(message:ForecastMessage)=>{
      if(!active)return;
      active=false;
      worker?.terminate();
      setReply({request,message});
    };
    const fail=()=>finish({error:'Could not calculate CM-IEWMA. Retry by selecting the model again.'});
    try{
      worker=new Worker(new URL('./cm-forecast.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=({data}:MessageEvent<ForecastMessage>)=>finish(data);
      worker.onerror=worker.onmessageerror=fail;
      worker.postMessage(request);
    }catch{fail();}
    return ()=>{active=false;worker?.terminate();};
  },[request]);
  // Reject stale responses even on the first render after a date or portfolio change.
  const message=request&&reply?.request===request?reply.message:null;
  return {result:message&&'result' in message?message.result:null,
    error:message&&'error' in message?message.error:'',pending:!!request&&!message};
}
