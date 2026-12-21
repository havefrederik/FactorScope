import {CoverageInfo} from "./portfolio-data-notice";
import { coverageMessage, type ExcludedHolding } from "@/lib/optimizer-coverage";

export default function OptimizerCoverageNotice({excluded}:{excluded:ExcludedHolding[]}) {
  return excluded.length ? <CoverageInfo>{coverageMessage(excluded)}</CoverageInfo> : null;
}
