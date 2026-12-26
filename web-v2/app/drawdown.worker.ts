import {attributeDrawdown,type DrawdownRequest,type DrawdownResult} from '../lib/drawdown-attribution.ts';

export type DrawdownReply={result:DrawdownResult}|{error:string};
const scope=self as unknown as {onmessage:(e:MessageEvent<DrawdownRequest>)=>void;postMessage:(reply:DrawdownReply)=>void};
scope.onmessage=({data})=>{
  try{scope.postMessage({result:attributeDrawdown(data)});}
  catch(error){scope.postMessage({error:error instanceof Error?error.message:'Drawdown attribution unavailable.'});}
};
