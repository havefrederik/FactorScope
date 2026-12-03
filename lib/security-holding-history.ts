import type { MarketPayload, SecurityDecomposition, SecurityDrilldownAnalytics } from './analytics.ts';
import type { ExamplePortfolioResult } from './example-portfolio.ts';
import { buildPortfolioGroups } from './portfolio-groups.ts';

export type SecurityHoldingHistory = {
  dates: string[];
  weights: (number | null)[];
  values: (number | null)[];
  contribution: (number | null)[];
  beginningExposure: (number | null)[]; // Signed capital earning each return, divided by starting NAV.
  held: boolean[];
  startingCapital: number;
  incomplete: boolean;
};

/** Use the same execution timing and gross contribution accounting as Returns by group. */
export function securityHoldingHistory(
  payload: MarketPayload,
  history: Pick<ExamplePortfolioResult, 'tickers' | 'days'> | null,
  ticker: string,
  start: string,
  end: string,
): SecurityHoldingHistory | null {
  const index = history?.tickers.indexOf(ticker) ?? -1;
  if (!history || index < 0) return null;
  const days = history.days.filter(day => day.date >= start && day.date <= end).map(day => ({
    ...day, values: [day.values[index]],
    returnValues: day.returnValues ? [day.returnValues[index]] : undefined,
  }));
  if (days.length < 2 || !(days[0].nav > 0) || !Number.isFinite(days[0].nav)) return null;
  const { groups } = buildPortfolioGroups(payload, { tickers: [ticker], days }, {}, 'Stocks');
  const prices = new Map((payload.series[ticker]?.points ?? []).map(point => [point.date, point.close]));
  const sessions = payload.series.SPY?.points ?? [];
  const previousDate = new Map(sessions.slice(1).map((point, i) => [point.date, sessions[i].date]));
  const beginningExposure = days.map((day, i) => {
    if (i === 0) return 0;
    const endValue = (day.returnValues ?? day.values)[0];
    if (endValue === 0) return 0;
    const before = prices.get(previousDate.get(day.date) ?? ''), after = prices.get(day.date);
    return Number.isFinite(endValue) && before !== undefined && after !== undefined && Number.isFinite(before) && Number.isFinite(after) && before > 0 && after > 0
      ? endValue * before / after / days[0].nav : null;
  });
  return {
    dates: days.map(day => day.date),
    values: days.map(day => Number.isFinite(day.values[0]) ? day.values[0] : null),
    weights: days.map(day => Number.isFinite(day.values[0]) && Number.isFinite(day.nav) && day.nav > 0 ? day.values[0] / day.nav : null),
    contribution: groups[0].contribution,
    beginningExposure,
    held: groups[0].held,
    startingCapital: days[0].nav,
    incomplete: groups[0].incomplete,
  };
}

/** Reweight the same fitted daily stock components by the actual signed position.
 * Recover daily components from buy-and-hold wealth linking; never multiply the
 * final cumulative decomposition by today's weight. Exact date alignment is required. */
export function securityPortfolioDecomposition(
  security: Pick<SecurityDrilldownAnalytics, 'dates' | 'curve' | 'decomposition'>,
  history: SecurityHoldingHistory | null,
): SecurityDecomposition | null {
  if (!history || history.incomplete || history.dates.length < 2) return null;
  const source = security.decomposition;
  const positions = new Map(source.dates.map((date, i) => [date, i]));
  const wealth = new Map(security.dates.map((date, i) => [date, security.curve[i]]));
  const scales: number[] = [0];
  const sourceRows: number[] = [-1];
  for (let i = 1; i < history.dates.length; i++) {
    const row = positions.get(history.dates[i]);
    const previous = row === undefined ? undefined : row > 0 ? source.dates[row - 1] : security.dates[0];
    const before = previous ? wealth.get(previous) : undefined;
    const exposure = history.beginningExposure[i];
    if (row === undefined || previous !== history.dates[i - 1] || before === undefined || before <= 0 || !Number.isFinite(before) || exposure === null || !Number.isFinite(exposure) || history.contribution[i] === null || !Number.isFinite(history.contribution[i])) return null;
    sourceRows.push(row); scales.push(exposure / before);
  }
  const relink = (values: number[]) => {
    let running = 0;
    return sourceRows.map((row, i) => row < 0 ? 0 : (running += (values[row] - (row > 0 ? values[row - 1] : 0)) * scales[i]));
  };
  const factors = source.factors.map(factor => ({ ...factor, values: relink(factor.values) }));
  const systematic = history.dates.map((_, i) => factors.reduce((sum, factor) => sum + factor.values[i], 0));
  const idiosyncratic = relink(source.idiosyncratic);
  const observed = history.contribution as number[];
  if (systematic.some((value, i) => !Number.isFinite(value) || !Number.isFinite(observed[i]) || !Number.isFinite(idiosyncratic[i]) || Math.abs(value + idiosyncratic[i] - observed[i]) > 1e-8)) return null;
  return { model: source.model, dates: [...history.dates], factors, observed: [...observed], systematic, idiosyncratic, market: relink(source.market), style: relink(source.style), sector: relink(source.sector) };
}

export function alignSecurityOverlay(dates: string[], history: SecurityHoldingHistory | null, measure: 'weights' | 'contribution') {
  const index = new Map(history?.dates.map((date, i) => [date, i]) ?? []);
  return dates.map(date => { const i = index.get(date); return history && i !== undefined ? history[measure][i] : null; });
}
