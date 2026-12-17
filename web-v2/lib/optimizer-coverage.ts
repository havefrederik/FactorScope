import type {OptimizerResult} from './portfolio-optimizer.ts';
export type CoverageHolding = { ticker: string; name: string; value: number; sector?: string };
export type ExcludedHolding = Pick<CoverageHolding, "ticker" | "value">;

/** Preserve capital and covered position sizes; never rescale the remaining stocks. */
export function optimizerCoverage(holdings: CoverageHolding[], tickers: string[]) {
  const covered = new Set(tickers);
  const excluded = holdings.filter(h => h.ticker !== "CASH" && !covered.has(h.ticker)).map(({ticker,value}) => ({ticker,value}));
  const excludedValue = excluded.reduce((sum,h) => sum + h.value, 0);
  if (!excluded.length) return { holdings, excluded, excludedValue };
  const cash = holdings.filter(h => h.ticker === "CASH").reduce((sum,h) => sum + h.value, 0) + excludedValue;
  return { holdings: [...holdings.filter(h => h.ticker !== "CASH" && covered.has(h.ticker)), {ticker:"CASH",name:"Cash / collateral",value:cash}], excluded, excludedValue };
}

export function coverageMessage(excluded: ExcludedHolding[]) {
  if (!excluded.length) return "";
  const value = excluded.reduce((sum,h) => sum + h.value, 0);
  const amount = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(value);
  return `Risk excludes ${excluded.map(h => h.ticker).join(", ")}. ${amount} net value remains in portfolio exposure. Excluded positions stay fixed.`;
}

/** Only explicitly disclosed exclusions may be omitted at a historical start. */
export function coveredStartingWeights(tickers: string[], historyTickers: string[], values: number[], nav: number, excluded: ExcludedHolding[]) {
  const allowed = new Set(excluded.map(h => h.ticker));
  const missing = historyTickers.filter((t,i) => values[i] !== 0 && !tickers.includes(t) && !allowed.has(t));
  if (missing.length) throw Error(`The risk model lacks starting positions: ${missing.join(", ")}. Choose a date with complete price coverage.`);
  if (!(nav > 0) || !Number.isFinite(nav) || values.length !== historyTickers.length || values.some(v => !Number.isFinite(v))) throw Error("Invalid starting portfolio values.");
  return tickers.map(t => { const i = historyTickers.indexOf(t); return i < 0 ? 0 : values[i] / nav; });
}

/** Reserve both sides of the excluded book before solving on the modeled subset. */
export function fixedExposure(excluded:ExcludedHolding[],capital:number){
  const weights=Object.fromEntries(excluded.map(h=>[h.ticker,h.value/capital]));
  const net=Object.values(weights).reduce((a,b)=>a+b,0);
  const gross=Object.values(weights).reduce((a,b)=>a+Math.abs(b),0);
  return {weights,net,gross};
}

/** Undo the offsets applied to tradable limits, including the exported audit. */
export function includeFixedExposure(solved:OptimizerResult,fixed:ReturnType<typeof fixedExposure>){
  if(solved.status!=="Solved"||fixed.gross===0)return solved;
  const values=Object.values(fixed.weights);
  const audit=solved.audit.map(row=>{
    const offset=row.name==="Net exposure"?fixed.net:row.name==="Gross exposure"?fixed.gross:0;
    if(offset)return {...row,current:row.current+offset,proposed:row.proposed+offset,
      min:row.min===null?null:row.min+offset,max:row.max===null?null:row.max+offset};
    if(row.name==="Largest absolute position"){
      const largest=Math.max(...values.map(Math.abs));
      return {...row,current:Math.max(row.current,largest),proposed:Math.max(row.proposed,largest)};
    }
    return row;
  });
  return {...solved,cash:solved.cash-fixed.net,gross:solved.gross+fixed.gross,audit};
}
