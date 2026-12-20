import {compareBeta, type BetaRequest,type BetaReport} from '../lib/benchmark-beta.ts';

export type BetaReply = {result:BetaReport}|{error:string};
const scope=self as unknown as {
  onmessage:(event:MessageEvent<BetaRequest>)=>void;
  postMessage:(value:BetaReply)=>void;
};
scope.onmessage=({data})=>{
  try{scope.postMessage({result:compareBeta(data)});}
  catch(e){scope.postMessage({error:e instanceof Error?e.message:'Benchmark beta is unavailable.'});}
};
