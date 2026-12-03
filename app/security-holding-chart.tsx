"use client";

/** Optional lines on the existing decomposition chart; share its date cursor. */
export default function SecurityChartOverlays({ weights, contribution, showWeight, showContribution, x, y, weightY }: {
  weights: (number | null)[];
  contribution: (number | null)[];
  showWeight: boolean;
  showContribution: boolean;
  x: (index: number) => number;
  y: (value: number) => number;
  weightY: (value: number) => number;
}) {
  const path = (values: (number | null)[], scale: (value: number) => number) => values.map((value, i) =>
    value === null ? '' : `${i === 0 || values[i - 1] === null ? 'M' : 'L'}${x(i)},${scale(value)}`
  ).join(' ');
  return <g aria-hidden="true" className="security-chart-overlays">
    {showContribution && <path d={path(contribution, y)} className="security-contribution-line" />}
    {showWeight && <path d={path(weights, weightY)} className="security-weight-line" />}
  </g>;
}
