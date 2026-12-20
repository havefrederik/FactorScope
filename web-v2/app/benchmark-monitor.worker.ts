import {monitorBenchmark,type MonitoringHistory} from '../lib/benchmark-monitor.ts';
import type {MarketPayload} from '../lib/analytics.ts';
import type {BenchmarkId,BenchmarkResult} from '../lib/tracking-benchmark.ts';
import type {BenchmarkModelSettings} from '../lib/benchmark-risk-model.ts';

export type BenchmarkRequest={payload:MarketPayload;history:MonitoringHistory;benchmark:BenchmarkId;settings:BenchmarkModelSettings};
export type BenchmarkReport={progress:number;result?:BenchmarkResult;error?:string};

const scope=self as unknown as {
  onmessage:(event:MessageEvent<BenchmarkRequest>)=>void;
  postMessage:(value:BenchmarkReport)=>void;
};
scope.onmessage=async({data:{payload,history,benchmark,settings}})=>{
  try{
    const result=await monitorBenchmark(payload,history,benchmark,settings,progress=>scope.postMessage({progress}));
    scope.postMessage({result,progress:1});
  }catch(error){
    scope.postMessage({error:error instanceof Error?error.message:'Benchmark comparison failed.',progress:1});
  }
};
