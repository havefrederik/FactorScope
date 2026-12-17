import type {OptimizerAudit} from "./portfolio-optimizer.ts";

// Use the same tolerance as the solver's post-solve checks.
export const auditTolerance=2e-6;
type AuditStatus="Fixed"|"At min"|"At max"|"Within limits"|"Failed";
export function constraintStatus(row:OptimizerAudit):AuditStatus{
  if(!row.passed)return "Failed";
  const {min,max,proposed}=row;
  if(min!==null&&min===max)return "Fixed";
  const lower=min===null?Infinity:Math.abs(proposed-min);
  const upper=max===null?Infinity:Math.abs(proposed-max);
  if(Math.min(lower,upper)>auditTolerance)return "Within limits";
  return lower<=upper?"At min":"At max";
}

export function constraintDetails(rows:OptimizerAudit[],tickers:string[],current:number[],weights:number[]){
  return rows.map(row=>{
    // Position numbers are one-based in the solver. Keep stable keys in saved runs.
    const name=row.name.replace(/^Position (\d+) bounds$/,(_,n)=>tickers[Number(n)-1]+" weight")
      .replace(/^Locked position (\d+)$/,(_,n)=>"Lock "+tickers[Number(n)-1]);
    const status=constraintStatus(row);
    let atLimit:string[]=[];
    if(status==="At min"||status==="At max"){
      const bound=status==="At min"?row.min!:row.max!;
      atLimit=tickers.filter((_,i)=>{
        if(row.name==="Largest absolute position")return Math.abs(Math.abs(weights[i])-bound)<=auditTolerance;
        if(row.name==="Largest position change")return Math.abs(Math.abs(weights[i]-current[i])-bound)<=auditTolerance;
        if(row.name==="Smallest stock weight"||row.name==="Largest stock weight")return Math.abs(weights[i]-bound)<=auditTolerance;
        return false;
      });
    }
    return {...row,name,status,atLimit};
  });
}

/** Exact split of the finite change in volatility at one fixed covariance.
 * Sum_i (new-old)_i [Sigma (new+old)]_i = variance(new)-variance(old).
 * Symmetrize exactly as the solver does. Scores are additive numerator terms. */
export function tradeEffects(tickers:string[],current:number[],proposed:number[],matrix:number[][],scores:number[]|null){
  const n=tickers.length;
  if(current.length!==n||proposed.length!==n||matrix.length!==n||matrix.some(row=>row.length!==n)||scores&&scores.length!==n)
    throw Error("Trade effects require aligned tickers, weights and risk inputs.");
  const product=(w:number[])=>matrix.map((row,i)=>row.reduce((s,v,j)=>s+(v+matrix[j][i])*w[j]/2,0));
  const vol=(w:number[],m:number[])=>Math.sqrt(Math.max(0,w.reduce((s,v,i)=>s+v*m[i],0)));
  const before=product(current),after=product(proposed);
  const denominator=vol(current,before)+vol(proposed,after);
  return tickers.map((ticker,i)=>{
    const change=proposed[i]-current[i];
    return {ticker,before:current[i],after:proposed[i],change,
      volatility:denominator>0?change*(before[i]+after[i])/denominator:0,
      numerator:scores===null?null:change*scores[i]};
  }).sort((a,b)=>Math.abs(b.volatility)-Math.abs(a.volatility)||Math.abs(b.change)-Math.abs(a.change));
}

// The first optimizer configurations stored residual components as F1, F2, …
export function restoreFactorLimits<T>(limits:Record<string,T>):Record<string,T>{
  return Object.fromEntries(Object.entries(limits).map(([name,value])=>[name.replace(/^F([1-9]\d*)$/,"Residual PC $1"),value]));
}
