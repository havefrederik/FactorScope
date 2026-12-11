import type { CovarianceForecastAnalytics } from "@/lib/analytics";
import { optimizerCoverage, type CoverageHolding } from "@/lib/optimizer-coverage";
import CompactRiskSummary from "./compact-risk-summary";

/** Use the same covered allocation as the optimizer, with the original capital. */
export default function OverviewRiskSummary({forecast,holdings,capital,error,onSelectTicker,onMethodology}:{forecast:CovarianceForecastAnalytics|null;holdings:CoverageHolding[];capital:number;error?:string;onSelectTicker?:(ticker:string)=>void;onMethodology?:()=>void}) {
  const activeHoldings=holdings.filter(h=>h.value!==0);
  const coverage=forecast?optimizerCoverage(activeHoldings,forecast.tickers):{holdings:activeHoldings,excluded:[]};
  const weights=Object.fromEntries(coverage.holdings.filter(h=>h.ticker!=="CASH").map(h=>[h.ticker,h.value/capital]));
  const issue=error||(!holdings.every(h=>Number.isFinite(h.value))?"Holdings contain an invalid market value.":forecast&&coverage.excluded.some(h=>Math.abs(h.value)>0)&&!coverage.holdings.some(h=>h.ticker!=="CASH"&&Math.abs(h.value)>0)?"No held stocks have sufficient forecast coverage. Upload price history or choose another date.":undefined);
  return <CompactRiskSummary forecast={forecast} weights={weights} capital={capital} error={issue} excludedHoldings={coverage.excluded} onSelectTicker={onSelectTicker} onMethodology={onMethodology}/>;
}
