import { coverageMessage, optimizerCoverage, type CoverageHolding } from "@/lib/optimizer-coverage";

/** One page-level notice combines price availability and calculation coverage. */
export default function PortfolioDataNotice({holdings,missingPrices,riskTickers,error,invalidRequest=false,onRetry}:{holdings:CoverageHolding[];missingPrices:string[];riskTickers?:string[];error?:string|null;invalidRequest?:boolean;onRetry:()=>void}) {
  if(error) return <div className="prototype-note prototype-error" role="alert"><span>{invalidRequest?"Invalid request":"Connection issue"}</span><p>{error}</p><button onClick={onRetry}>Retry</button></div>;
  const excluded=riskTickers?optimizerCoverage(holdings,riskTickers).excluded:[];
  const otherMissing=missingPrices.filter(ticker=>!excluded.some(h=>h.ticker===ticker));
  if(!excluded.length&&!otherMissing.length)return null;
  return <div className="prototype-note prototype-warning" role="status" aria-label="Data coverage"><span>Partial coverage</span><p>
    {excluded.length>0&&coverageMessage(excluded)}
    {otherMissing.length>0&&` ${otherMissing.join(", ")}: price history unavailable. These positions are excluded from price-based analytics and their value is retained as calculation cash.`}
    {" "}<a href="#about-data" onClick={()=>window.dispatchEvent(new CustomEvent("factorscope-open-about",{detail:{section:"about-data"}}))}>Details in About</a>
  </p></div>;
}
