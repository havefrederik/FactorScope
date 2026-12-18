import MethodologyLink from "./methodology-link";
import { coverageMessage, type ExcludedHolding } from "@/lib/optimizer-coverage";

export default function OptimizerCoverageNotice({excluded}:{excluded:ExcludedHolding[]}) {
  return excluded.length ? <div className="prototype-note prototype-warning" role="status"><span>Partial coverage</span><p>{coverageMessage(excluded)} <MethodologyLink section="data">Details in About</MethodologyLink></p></div> : null;
}
