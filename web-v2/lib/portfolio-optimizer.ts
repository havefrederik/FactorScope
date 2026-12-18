import {auditTolerance} from "./proposal-analysis.ts";
import type {TrackingRisk} from './tracking-benchmark.ts';
export type ExposureLimit={name:string;values:number[];min:number|null;max:number|null};
export type OptimizerInput={returnInputKind?:"preferences"|"forecasts";riskHorizonSessions?:number;riskReturnBasis?:'excess'|'total';covariance:number[][];current:number[];objective:"Minimum volatility"|"Maximum Sharpe"|"Minimum tracking error";expectedReturns?:number[];referenceWeights?:number[];trackingBenchmark?:TrackingRisk;longOnly:boolean;shortOnly?:boolean;net:number;netMin?:number;netMax?:number;gross:number;positionCap:number;positionBounds?:{min:number|null;max:number|null}[];newNameGrossCap?:number;turnoverCap:number|null;changeCap:number|null;locked:number[];exposures:ExposureLimit[]};
export type OptimizerAudit={name:string;current:number;proposed:number;min:number|null;max:number|null;passed:boolean};
export type OptimizerResult={status:"Solved"|"Invalid inputs"|"Infeasible"|"Not solved";message:string;weights:number[];volatility:number;currentVolatility:number;cash:number;gross:number;turnover:number;expectedReturn:number|null;assumedSharpe:number|null;audit:OptimizerAudit[];iterations:number;primalResidual:number;dualResidual:number;minimumTurnover?:number;turnoverLimit?:number};
export function zeroNetRatioMessage(scores:number[],netMin:number,netMax:number,kind:OptimizerInput['returnInputKind']):string{
  if(netMin!==0||netMax!==0||!scores.length||!scores.every(v=>Number.isFinite(v)&&v===scores[0]))return "";
  return kind==="preferences"?"Identical signed return assumptions cancel at 0% net exposure. Choose a return assumption that distinguishes stocks, or supply different expected-return forecasts.":"Identical expected-return forecasts cancel at 0% net exposure. Supply forecasts that distinguish stocks, or choose another objective.";
}
const dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
const multiply=(a:number[][],x:number[])=>a.map(row=>dot(row,x));
const norm=(x:number[])=>Math.max(0,...x.map(Math.abs));
const sum=(x:number[])=>x.reduce((a,b)=>a+b,0);
const volatility=(w:number[],c:number[][])=>Math.sqrt(Math.max(0,dot(w,multiply(c,w))));
function cholesky(a:number[][]){const n=a.length,l=Array.from({length:n},()=>Array(n).fill(0));for(let i=0;i<n;i++)for(let j=0;j<=i;j++){let v=a[i][j];for(let k=0;k<j;k++)v-=l[i][k]*l[j][k];if(i===j){if(!(v>0))return null;l[i][j]=Math.sqrt(v);}else l[i][j]=v/l[j][j];}return l;}
function solve(l:number[][],b:number[]){const n=b.length,x=Array(n).fill(0),y=Array(n).fill(0);for(let i=0;i<n;i++){let v=b[i];for(let j=0;j<i;j++)v-=l[i][j]*y[j];y[i]=v/l[i][i];}for(let i=n-1;i>=0;i--){let v=y[i];for(let j=i+1;j<n;j++)v-=l[j][i]*x[j];x[i]=v/l[i][i];}return x;}

// Box-constrained ADMM for convex QPs, using the indirect-system equations and
// primal/dual stopping residuals described in https://osqp.org/docs/solver/ .
// This is a small local implementation, not the OSQP library or its certificates.
function quadraticProgram(p:number[][],q:number[],a:number[][],lo:number[],hi:number[],initial:number[]){
  const n=p.length,m=a.length,at=Array.from({length:n},(_,i)=>a.map(row=>row[i]));
  const ata=at.map(row=>at.map(other=>dot(row,other)));
  const sigma=1e-7,alpha=1.6;let rho=1;
  function factor(){return cholesky(p.map((row,i)=>row.map((value,j)=>value+rho*ata[i][j]+(i===j?sigma:0))));}
  let l=factor();if(!l)return null;
  let x=initial.slice(),z=multiply(a,x).map((v,i)=>Math.max(lo[i],Math.min(hi[i],v))),dual=Array(m).fill(0),primalResidual=Infinity,dualResidual=Infinity;
  for(let iteration=1;iteration<=12000;iteration++){
    const rhs=at.map((row,i)=>sigma*x[i]-q[i]+row.reduce((s,v,j)=>s+v*(rho*z[j]-dual[j]),0));
    x=solve(l,rhs);const ax=multiply(a,x);
    for(let i=0;i<m;i++){const relaxed=alpha*ax[i]+(1-alpha)*z[i];z[i]=Math.max(lo[i],Math.min(hi[i],relaxed+dual[i]/rho));dual[i]+=rho*(relaxed-z[i]);}
    if(iteration%20!==0)continue;
    const px=multiply(p,x),aty=at.map(row=>dot(row,dual));
    primalResidual=norm(ax.map((v,i)=>v-z[i]));dualResidual=norm(px.map((v,i)=>v+q[i]+aty[i]));
    if(!x.every(Number.isFinite))return null;
    const primalTolerance=1e-8+1e-7*Math.max(norm(ax),norm(z));
    const dualTolerance=1e-8+1e-7*Math.max(norm(px),norm(aty),norm(q));
    if(primalResidual<=primalTolerance&&dualResidual<=dualTolerance)return {x,iteration,primalResidual,dualResidual};
    if(iteration%100===0){const ratio=Math.sqrt(primalResidual/Math.max(dualResidual,1e-15));if(ratio>4||ratio<.25){rho=Math.max(1e-5,Math.min(1e5,rho*Math.max(.1,Math.min(10,ratio))));l=factor();if(!l)return null;}}
  }
  return {x,iteration:12000,primalResidual,dualResidual};
}

export function optimizePortfolio(input:OptimizerInput):OptimizerResult{
  const empty=(status:OptimizerResult["status"],message:string):OptimizerResult=>({status,message,weights:[],volatility:0,currentVolatility:0,cash:0,gross:0,turnover:0,expectedReturn:null,assumedSharpe:null,audit:[],iterations:0,primalResidual:Infinity,dualResidual:Infinity});
  const n=input.current.length;
  const netMin=input.netMin??input.net,netMax=input.netMax??input.net;
  if(!n||n>150||input.covariance.length!==n||input.covariance.some(row=>row.length!==n||row.some(v=>!Number.isFinite(v)))||input.current.some(v=>!Number.isFinite(v)))return empty("Invalid inputs","A finite covariance matrix and aligned portfolio weights are required (up to 150 assets).");
  if(![netMin,netMax,input.gross,input.positionCap].every(Number.isFinite)||netMin>netMax||input.gross<0||netMin>input.gross||netMax< -input.gross||input.positionCap<=0||input.longOnly&&input.shortOnly||input.turnoverCap!==null&&(!Number.isFinite(input.turnoverCap)||input.turnoverCap<0)||input.changeCap!==null&&(!Number.isFinite(input.changeCap)||input.changeCap<0))return empty("Invalid inputs","Check net exposure, gross exposure, position and trading limits.");
  if(input.longOnly&&netMax<0||input.shortOnly&&netMin>0||netMin>n*input.positionCap+1e-10||netMax< -n*input.positionCap-1e-10)return empty("Invalid inputs","The net exposure cannot be reached with this universe and position cap.");
  if(input.positionBounds&&(input.positionBounds.length!==n||input.positionBounds.some(b=>b.min!==null&&!Number.isFinite(b.min)||b.max!==null&&!Number.isFinite(b.max)||b.min!==null&&b.max!==null&&b.min>b.max)))return empty("Invalid inputs","Check individual position bounds.");
  if(input.newNameGrossCap!==undefined&&(!Number.isFinite(input.newNameGrossCap)||input.newNameGrossCap<0))return empty("Invalid inputs","Check the combined allocation limit for new names.");
  if(input.locked.some(i=>!Number.isInteger(i)||i<0||i>=n))return empty("Invalid inputs","A locked position is outside the optimization universe.");
  for(const exposure of input.exposures)if(exposure.values.length!==n||exposure.values.some(v=>!Number.isFinite(v))||exposure.min!==null&&!Number.isFinite(exposure.min)||exposure.max!==null&&!Number.isFinite(exposure.max)||exposure.min!==null&&exposure.max!==null&&exposure.min>exposure.max)return empty("Invalid inputs",`Check ${exposure.name} exposure bounds.`);
  const scoreName=input.returnInputKind==="preferences"?"assumed return score":"expected excess return";
  const objectiveName=input.returnInputKind==="preferences"?"Maximum return / risk":"Maximum expected Sharpe";
  const sharpe=input.objective==="Maximum Sharpe",mu=input.expectedReturns??Array(n).fill(0);
  if(sharpe&&(mu.length!==n||mu.some(v=>!Number.isFinite(v))||!mu.some(v=>Math.abs(v)>1e-10)))return empty("Invalid inputs",input.returnInputKind==="preferences"?"Choose a return assumption with finite, non-zero values.":"Enter annual expected excess returns for maximum expected Sharpe. Blank values mean zero.");
  if(sharpe&&input.longOnly&&mu.every(v=>v<=0))return empty("Invalid inputs",`${objectiveName} requires a feasible portfolio with positive ${scoreName}.`);
  if(sharpe&&input.longOnly&&netMax===0)return empty("Invalid inputs",`A long-only portfolio with zero net exposure cannot have positive ${scoreName}.`);
  const zeroNetMessage=sharpe?zeroNetRatioMessage(mu,netMin,netMax,input.returnInputKind):"";
  if(zeroNetMessage)return empty("Invalid inputs",zeroNetMessage);
  const tracking=input.objective==="Minimum tracking error",reference=input.referenceWeights??input.current;
  if(tracking&&(reference.length!==n||reference.some(v=>!Number.isFinite(v))))return empty("Invalid inputs","Aligned finite reference weights are required for tracking error.");
  const external=input.trackingBenchmark;
  if(tracking&&external&&(external.covariance.length!==n||external.covariance.some(v=>!Number.isFinite(v))||!Number.isFinite(external.variance)||external.variance<0))return empty("Invalid inputs","Complete benchmark covariance and variance are required.");
  const average=input.covariance.reduce((s,row,i)=>s+row[i],0)/n;
  if(!(average>0))return empty("Invalid inputs","Positive forecast variances are required.");
  const covariance=input.covariance.map((row,i)=>row.map((v,j)=>(v+input.covariance[j][i])/2));
  if(!cholesky(covariance.map((row,i)=>row.map((v,j)=>v+(i===j?average*1e-10:0)))))return empty("Invalid inputs","The covariance matrix must be positive semidefinite.");
  if(tracking&&external){
    const joint=[...covariance.map((row,i)=>[...row,external.covariance[i]]),[...external.covariance,external.variance]];
    if(!cholesky(joint.map((row,i)=>row.map((v,j)=>v+(i===j?average*1e-10:0)))))return empty("Invalid inputs","The joint benchmark covariance must be positive semidefinite.");
  }
  // Exact minimum L1 trade for the intersection of position boxes and the net
  // interval: first clamp each holding to its box, then repair the net budget.
  // Other constraints can only increase this minimum, so exceeding the turnover
  // cap proves infeasibility without interpreting an iteration limit as proof.
  const bounds=input.current.map((w,i)=>{
    let min=input.longOnly?0:-input.positionCap,max=input.shortOnly?0:input.positionCap;
    const b=input.positionBounds?.[i];min=Math.max(min,b?.min??-Infinity);max=Math.min(max,b?.max??Infinity);
    if(input.changeCap!==null){min=Math.max(min,w-input.changeCap);max=Math.min(max,w+input.changeCap);}
    if(input.locked.includes(i)){min=Math.max(min,w);max=Math.min(max,w);}
    return {min,max};
  });
  for(let i=0;i<n;i++)if(bounds[i].min>bounds[i].max+1e-12)return empty("Invalid inputs",`Position ${i+1} conflicts with its lock, side or position limits.`);
  if(sum(bounds.map(b=>b.min))>netMax+1e-10||sum(bounds.map(b=>b.max))<netMin-1e-10)return empty("Invalid inputs","Position bounds and locks cannot reach the requested net exposure.");
  const nearest=input.current.map((w,i)=>Math.max(bounds[i].min,Math.min(bounds[i].max,w)));
  const nearestNet=sum(nearest),minimumTurnover=sum(nearest.map((w,i)=>Math.abs(w-input.current[i])))+Math.max(0,netMin-nearestNet,nearestNet-netMax);
  if(input.turnoverCap!==null&&minimumTurnover>input.turnoverCap+1e-8)return {...empty("Infeasible",`Restoring the position bounds and net exposure requires at least ${(minimumTurnover*100).toFixed(2)}% traded weight, above the ${(input.turnoverCap*100).toFixed(2)}% turnover limit. No feasible rebalance exists under these limits.`),minimumTurnover,turnoverLimit:input.turnoverCap};
  const scaleIndex=sharpe?n:-1,grossIndex=n+(sharpe?1:0),tradeIndex=grossIndex+n,dimension=tradeIndex+(input.turnoverCap===null?0:n);
  const p=Array.from({length:dimension},(_,i)=>Array.from({length:dimension},(_,j)=>i<n&&j<n?2*covariance[i][j]/average:0));
  const q=Array.from({length:dimension},(_,i)=>tracking&&i<n?-2*(external?external.covariance[i]:dot(covariance[i],reference))/average:0);
  const a:number[][]=[],lo:number[]=[],hi:number[]=[];
  const vector=()=>Array(dimension).fill(0);
  function row(values:number[],lower:number,upper:number){const length=Math.sqrt(dot(values,values));if(length<1e-14){if(lower>0||upper<0)throw Error("Contradictory zero exposure constraint");return;}a.push(values.map(v=>v/length));lo.push(lower/length);hi.push(upper/length);}
  // For Sharpe, y=t*w and mu'y=1: minimize y'Σy. Every original affine
  // constraint is homogenized in t, preserving turnover, locks and exposures.
  function bound(values:number[],lower:number|null,upper:number|null){
    if(!sharpe){row(values,lower??-Infinity,upper??Infinity);return;}
    if(lower!==null){const v=values.slice();v[scaleIndex]-=lower;row(v,0,Infinity);}
    if(upper!==null){const v=values.slice();v[scaleIndex]-=upper;row(v,-Infinity,0);}
  }
  try{
    const budget=vector();for(let i=0;i<n;i++)budget[i]=1;bound(budget,netMin,netMax);
    for(let i=0;i<n;i++){
      const v=vector();v[i]=1;
      const {min:lower,max:upper}=bounds[i];
      bound(v,lower,upper);
      const plus=vector();plus[i]=1;plus[grossIndex+i]=-1;row(plus,-Infinity,0);
      const minus=vector();minus[i]=-1;minus[grossIndex+i]=-1;row(minus,-Infinity,0);
      if(input.turnoverCap!==null){const buy=vector();buy[i]=1;buy[tradeIndex+i]=-1;if(sharpe){buy[scaleIndex]=-input.current[i];row(buy,-Infinity,0);}else row(buy,-Infinity,input.current[i]);const sell=vector();sell[i]=-1;sell[tradeIndex+i]=-1;if(sharpe){sell[scaleIndex]=input.current[i];row(sell,-Infinity,0);}else row(sell,-Infinity,-input.current[i]);}
    }
    const gross=vector();for(let i=0;i<n;i++)gross[grossIndex+i]=1;bound(gross,null,input.gross);
    if(input.newNameGrossCap!==undefined){const newNames=vector();for(let i=0;i<n;i++)if(Math.abs(input.current[i])<1e-12)newNames[grossIndex+i]=1;bound(newNames,null,input.newNameGrossCap);}
    if(input.turnoverCap!==null){const trade=vector();for(let i=0;i<n;i++)trade[tradeIndex+i]=1;bound(trade,null,input.turnoverCap);}
    for(const exposure of input.exposures){const v=vector();exposure.values.forEach((value,i)=>v[i]=value);bound(v,exposure.min,exposure.max);}
    if(sharpe){const expected=vector();mu.forEach((v,i)=>expected[i]=v);row(expected,1,1);const scale=vector();scale[scaleIndex]=1;row(scale,1e-6,1e6);}
  }catch{return empty("Invalid inputs","An exposure constraint contradicts the available asset exposures.");}
  const initial=vector();input.current.forEach((v,i)=>{initial[i]=v;initial[grossIndex+i]=Math.abs(v);});if(sharpe)initial[scaleIndex]=1;
  const solved=quadraticProgram(p,q,a,lo,hi,initial);
  if(!solved||solved.iteration>=12000)return {...empty("Not solved","The numerical solver did not reach its accuracy requirements. This does not establish that the limits conflict. No proposal has been applied."),iterations:solved?.iteration??0,primalResidual:solved?.primalResidual??Infinity,dualResidual:solved?.dualResidual??Infinity};
  const t=sharpe?solved.x[scaleIndex]:1,raw=solved.x.slice(0,n).map(v=>v/t);
  if(!raw.every(Number.isFinite)||!(t>0))return empty("Not solved","Numerical failure; no proposal has been applied.");
  function inspect(weights:number[]){
    const audit:OptimizerAudit[]=[];
    function check(name:string,current:number,proposed:number,min:number|null,max:number|null){audit.push({name,current,proposed,min,max,passed:(min===null||proposed>=min-auditTolerance)&&(max===null||proposed<=max+auditTolerance)});}
    const gross=sum(weights.map(Math.abs)),turnover=sum(weights.map((v,i)=>Math.abs(v-input.current[i])));
    check("Net exposure",sum(input.current),sum(weights),netMin,netMax);
    check("Gross exposure",sum(input.current.map(Math.abs)),gross,null,input.gross);
    check("Largest absolute position",norm(input.current),norm(weights),null,input.positionCap);
    if(input.longOnly)check("Smallest stock weight",Math.min(...input.current),Math.min(...weights),0,null);
    if(input.shortOnly)check("Largest stock weight",Math.max(...input.current),Math.max(...weights),null,0);
    input.positionBounds?.forEach((b,i)=>{if(b.min!==null||b.max!==null)check(`Position ${i+1} bounds`,input.current[i],weights[i],b.min,b.max);});
    if(input.newNameGrossCap!==undefined)check("Combined new-name gross allocation",0,sum(weights.map((v,i)=>Math.abs(input.current[i])<1e-12?Math.abs(v):0)),null,input.newNameGrossCap);
    if(input.turnoverCap!==null)check("Traded weight / NAV",0,turnover,null,input.turnoverCap);
    if(input.changeCap!==null)check("Largest position change",0,norm(weights.map((v,i)=>v-input.current[i])),null,input.changeCap);
    for(const i of input.locked)check(`Locked position ${i+1}`,input.current[i],weights[i],input.current[i],input.current[i]);
    for(const exposure of input.exposures)check(exposure.name,dot(exposure.values,input.current),dot(exposure.values,weights),exposure.min,exposure.max);
    return {weights,gross,turnover,audit};
  }
  // Remove numerical residue only on solver outputs. Preserve even a tiny
  // existing holding when unchanged, and respect explicit nonzero bounds.
  const original=inspect(raw);
  if(original.audit.some(row=>!row.passed))return empty("Not solved","The numerical solution did not pass the constraint audit. No proposal has been applied.");
  const clean=raw.map((weight,i)=>{
    const {min,max}=bounds[i],before=input.current[i];
    if(Math.abs(weight-before)<=auditTolerance&&before>=min&&before<=max)return before;
    if(Math.abs(weight)<=auditTolerance&&min<=0&&max>=0)return 0;
    return Math.max(min,Math.min(max,weight));
  });
  const acceptable=(result:ReturnType<typeof inspect>)=>result.audit.every(row=>row.passed)
    &&(!sharpe||dot(mu,result.weights)>1e-8)
    &&(netMin<=0||sum(result.weights)>0)&&(netMax>=0||sum(result.weights)<0);
  let normalized=inspect(clean);
  // Repair a rounding residual on an existing trade only. Prefer reducing
  // turnover. All limits, including exposure vectors, are rechecked below.
  const net=sum(clean),gap=Math.min(netMax,Math.max(netMin,net))-net;
  if(Math.abs(gap)>1e-14){
    const candidates=clean.map((w,i)=>({i,w,change:w-input.current[i]}))
      .filter(({i,w,change})=>w!==0&&change!==0&&Math.abs(gap)<Math.abs(change)&&Math.abs(gap)<Math.abs(w)
        &&w+gap>=bounds[i].min&&w+gap<=bounds[i].max)
      .sort((a,b)=>Math.sign(gap)*(a.change-b.change));
    for(const {i} of candidates){
      const adjusted=clean.slice();
      adjusted[i]+=gap;
      const repaired=inspect(adjusted);
      if(acceptable(repaired)){normalized=repaired;break;}
    }
  }
  const {weights,gross,turnover,audit}=acceptable(normalized)?normalized:original;
  const risk=volatility(weights,covariance),expectedReturn=sharpe?dot(mu,weights):null;
  if(sharpe&&!(expectedReturn!>1e-8))return empty("Not solved",`No portfolio with positive ${scoreName} was found under these limits.`);
  return {status:"Solved",message:"Converged; every enabled constraint passed the independent weight audit.",weights,volatility:risk,currentVolatility:volatility(input.current,covariance),cash:1-sum(weights),gross,turnover,expectedReturn,assumedSharpe:expectedReturn!==null&&risk>1e-12?expectedReturn/risk:null,audit,iterations:solved.iteration,primalResidual:solved.primalResidual,dualResidual:solved.dualResidual};
}
