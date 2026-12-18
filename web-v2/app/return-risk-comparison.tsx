"use client";
import {openMethodology} from "./methodology-link";
import { compareReturnRisk } from "@/lib/optimizer-returns";

export const relativeChangeLabel = (change: number | null) => {
  if (change === null) return "Unavailable";
  const magnitude = Math.abs(change * 100);
  if (magnitude < .05) return "Unchanged";
  return `${magnitude.toFixed(1)}% ${change > 0 ? "higher" : "lower"}`;
};
const percent = (value: number | null) => value === null ? "—" : `${(value * 100).toFixed(2)}%`;
const ratio = (value: number | null) => value === null ? "—" : value.toFixed(3);

export default function ReturnRiskComparison({ assumption, returns, current, proposed, currentVol, proposedVol, asOf, alternativeLabel = "Proposed", onMethodology }: {
  assumption: string; returns: number[]; current: number[]; proposed: number[];
  currentVol: number; proposedVol: number; asOf: string; alternativeLabel?: string; onMethodology?: () => void;
}) {
  const manual = assumption === "My return forecasts";
  const result = compareReturnRisk(returns, current, proposed, currentVol, proposedVol);
  const label=manual?"Expected Sharpe":"Diversification ratio";
  const applicable=(weights:number[])=>manual||weights.every(w=>w>=-2e-6);
  return <article className="panel return-risk-result" aria-label={label+" comparison"}>
    <header className="panel-title"><h3>{label}</h3><span>{asOf} · covered positions · before costs</span></header>
    {!result?<p className="lab-note">Insufficient data for comparison.</p>:<div className="compare-table-scroll"><table>
      <thead><tr><th>Measure</th><th>Current</th><th>{alternativeLabel}</th></tr></thead><tbody>
        <tr className="return-risk-sharpe"><th>{manual?"Expected Sharpe · annualized":label}</th><td>{applicable(current)?ratio(result.currentRatio):"—"}</td><td>{applicable(proposed)?ratio(result.proposedRatio):"—"}</td></tr>
        <tr><th>{manual?"Expected annual excess return":"Weighted stock volatility"}</th><td>{applicable(current)?percent(result.currentReturn):"—"}</td><td>{applicable(proposed)?percent(result.proposedReturn):"—"}</td></tr>
        <tr><th>Forecast annual volatility</th><td>{percent(currentVol)}</td><td>{percent(proposedVol)}</td></tr>
      </tbody></table>
      {(result.currentRatio===null||result.proposedRatio===null)&&<p className="lab-note">{label} is unavailable for zero forecast volatility.</p>}
      {(!applicable(current)||!applicable(proposed))&&<p className="lab-note">Diversification ratio requires long-only weights.</p>}</div>}
    <footer><button type="button" onClick={onMethodology ?? (() => openMethodology("optimizer"))}>Methodology in About ↗</button></footer>
  </article>;
}
