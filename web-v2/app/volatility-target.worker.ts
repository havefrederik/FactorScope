import {createVolatilityReplay,type ReplayInput,type VolatilityReplay} from '../lib/volatility-replay.ts';
import type {TargetSettings} from '../lib/volatility-targeting.ts';

export type ReplayMessage={id:number; input?:ReplayInput; settings:TargetSettings};
export type ReplayReply={id:number; result:VolatilityReplay} | {id:number; error:string};

let compare:ReturnType<typeof createVolatilityReplay> | undefined;
const scope=self as unknown as {onmessage:(e:MessageEvent<ReplayMessage>)=>void; postMessage:(value:ReplayReply)=>void};
scope.onmessage=({data:{input,settings,id}})=>{
  try {
    if (input) compare=createVolatilityReplay(input);
    if (!compare) throw Error('The portfolio history could not be loaded.');
    scope.postMessage({id,result:compare(settings)});
  } catch (error) {
    scope.postMessage({id,error:error instanceof Error?error.message:'Unable to run the historical comparison.'});
  }
};
