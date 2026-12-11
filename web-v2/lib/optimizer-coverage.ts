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
  return `Excluded from this calculation: ${excluded.map(h => h.ticker).join(", ")}. Price or risk history is unavailable. Their ${amount} net value is treated as cash; other stock weights are not rescaled. Risk excludes these positions. This is a calculation assumption, not a sale.`;
}

/** Only explicitly disclosed exclusions may be omitted at a historical start. */
export function coveredStartingWeights(tickers: string[], historyTickers: string[], values: number[], nav: number, excluded: ExcludedHolding[]) {
  const allowed = new Set(excluded.map(h => h.ticker));
  const missing = historyTickers.filter((t,i) => values[i] !== 0 && !tickers.includes(t) && !allowed.has(t));
  if (missing.length) throw Error(`The risk model lacks starting positions: ${missing.join(", ")}. Choose a date with complete price coverage.`);
  if (!(nav > 0) || !Number.isFinite(nav) || values.length !== historyTickers.length || values.some(v => !Number.isFinite(v))) throw Error("Invalid starting portfolio values.");
  return tickers.map(t => { const i = historyTickers.indexOf(t); return i < 0 ? 0 : values[i] / nav; });
}
