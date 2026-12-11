import { coverageMessage, type ExcludedHolding } from "@/lib/optimizer-coverage";

export default function OptimizerCoverageNotice({excluded}:{excluded:ExcludedHolding[]}) {
  return excluded.length ? <div className="prototype-note prototype-warning" role="status"><span>Partial coverage</span><p>{coverageMessage(excluded)} <a href="#about" onClick={()=>window.dispatchEvent(new CustomEvent("factorscope-open-about"))}>Details in About ↗</a></p></div> : null;
}
