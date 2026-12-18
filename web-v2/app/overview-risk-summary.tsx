import type { CovarianceForecastAnalytics } from "@/lib/analytics";
import type { CoverageHolding } from "@/lib/optimizer-coverage";
import { forecastAllocation } from "@/lib/portfolio-risk-summary";
import CompactRiskSummary from "./compact-risk-summary";

/** Use the same covered allocation as the optimizer, with the original capital. */
export default function OverviewRiskSummary({forecast,holdings,capital,error,onSelectTicker,onMethodology}:{forecast:CovarianceForecastAnalytics|null;holdings:CoverageHolding[];capital:number;error?:string;onSelectTicker?:(ticker:string)=>void;onMethodology?:()=>void}) {
  const {weights,excluded}=forecastAllocation(holdings,capital,forecast);
  const issue=error||(!holdings.every(h=>Number.isFinite(h.value))?"Holdings contain an invalid market value.":forecast&&excluded.length>0&&!Object.keys(weights).length?"No held stocks have sufficient forecast coverage. Upload price history or choose another date.":undefined);
  return <CompactRiskSummary forecast={forecast} weights={weights} capital={capital} error={issue} excludedHoldings={excluded} onSelectTicker={onSelectTicker} onMethodology={onMethodology}/>;
}
