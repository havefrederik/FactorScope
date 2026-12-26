"use client";

import type {ReactNode} from "react";

export type MethodSection =
  | "risk-summary" | "drawdowns" | "security" | "models" | "risk-inputs" | "forecast-quality"
  | "statistical" | "strategy" | "risk-targeting" | "tests" | "optimizer"
  | "csv" | "proposal" | "benchmark" | "hedges" | "scenarios" | "data";

export function openMethodology(section: MethodSection) {
  window.dispatchEvent(new CustomEvent("factorscope-open-about", {
    detail: {section: "about-" + section},
  }));
}

export default function MethodologyLink({section, className, children = "Methodology ↗"}: {
  section: MethodSection;
  className?: string;
  children?: ReactNode;
}) {
  return <a className={className} href={`#about-${section}`} onClick={event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openMethodology(section);
  }}>{children}</a>;
}
