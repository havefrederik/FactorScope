import type {AnalyticsHolding, CovarianceForecastAnalytics, StrategyRebalanceFrequency} from './analytics.ts';

export type TargetSettings = {
  basis: 'Residual' | 'Total';
  budget: number;
  frequency: StrategyRebalanceFrequency;
  maxGross: number;
  maxPosition?: number;
  maxBeta?: number;
  maxVolatility?: number;
  cashRate?: 'Zero' | 'French RF';
  costBps?: number;
  delay?: number;
  comparison?: 'Initial' | 'Average';
};

export const replayDefaults = {cashRate:'Zero',costBps:10,delay:0,comparison:'Initial'} as const;
export const executionLags = [0,1,2,5];

export function validReplaySettings(settings: TargetSettings) {
  const {costBps,delay,cashRate,comparison} = {...replayDefaults,...settings};
  return Number.isFinite(costBps) && costBps>=0 && costBps<10000 &&
    executionLags.includes(delay) && (cashRate==='Zero'||cashRate==='French RF') &&
    (comparison==='Initial'||comparison==='Average');
}

export type RiskMix = {
  tickers: string[];
  proportions: number[];
  nav: number;
  gross: number;
  outside: number;
  excluded: string[];
  total: number;
  residual: number;
  beta: number;
};

export const sum = (values: number[]) => values.reduce((a,b) => a+b, 0);
const dot = (a: number[], b: number[]) => sum(a.map((x,i) => x*b[i]));
const positive = (x: number) => Number.isFinite(x) && x > 0;

// Risk and predicted market exposure per dollar of covered gross. Keep the
// complete residual covariance, including correlations between stock residuals.
export function riskMix(holdings: AnalyticsHolding[], forecast: CovarianceForecastAnalytics): RiskMix {
  const {tickers, marketBetas, covarianceMatrix, riskBreakdown} = forecast;
  if (!riskBreakdown || !marketBetas || marketBetas.length !== tickers.length || !marketBetas.every(Number.isFinite))
    throw Error('A factor forecast with residual risk and market beta is required.');
  if (holdings.some(h => !Number.isFinite(h.value) || h.value < 0))
    throw Error('Choose a long-only portfolio with nonnegative cash.');
  const stocks = holdings.filter(h => h.ticker !== 'CASH' && h.value > 0);
  const values = new Map(stocks.map(h => [h.ticker,h.value]));
  if (values.size !== stocks.length || new Set(tickers).size !== tickers.length)
    throw Error('Combine duplicate tickers before targeting risk.');
  const covered = tickers.map(t => values.get(t) ?? 0);
  const gross = sum(covered);
  if (!positive(gross)) throw Error('No held stock has sufficient factor history.');
  const proportions = covered.map(v => v/gross);
  const missing = stocks.filter(h => !tickers.includes(h.ticker));
  function vol(matrix: number[][]) {
    if (matrix.length !== tickers.length || matrix.some(row => row.length !== tickers.length))
      throw Error('The forecast does not cover this stock mix.');
    const variance = dot(proportions, matrix.map(row => dot(row,proportions)));
    if (!Number.isFinite(variance) || variance < -1e-12) throw Error('Invalid forecast variance.');
    return Math.sqrt(Math.max(0,variance));
  }
  return {
    tickers, proportions, gross, nav:sum(holdings.map(h => h.value)),
    outside:sum(missing.map(h => h.value)), excluded:missing.map(h => h.ticker),
    total:vol(covarianceMatrix), residual:vol(riskBreakdown.residual), beta:dot(proportions,marketBetas)
  };
}

export function riskRate(mix: RiskMix, settings: TargetSettings) {
  const rate = settings.basis === 'Residual' ? mix.residual : mix.total;
  if (rate < 1e-10 || !Number.isFinite(rate))
    throw Error('Forecast ' + settings.basis.toLowerCase() + ' risk is too small to size this portfolio.');
  return rate;
}

export type Trade = { nav: number; outside: number; positions: Map<string,number>; costRate: number };

// Use the same rule for preview and both replay legs. Limit percentages refer
// to pre-trade NAV. Trades reserve the fee before cash can be spent.
export function sizePortfolio(mix: RiskMix, settings: TargetSettings, trade?: Trade, fixedGross?: number) {
  const {budget,maxGross,maxPosition,maxBeta,maxVolatility} = settings;
  if (!positive(budget) || !positive(maxGross) || maxGross>1 ||
    [maxPosition,maxBeta,maxVolatility,fixedGross].some(x => x!==undefined && !positive(x)))
    throw Error('Enter a positive risk target and limits. Maximum gross cannot exceed 100%.');
  const {nav,outside} = trade ?? mix;
  if (!positive(nav) || !Number.isFinite(outside) || outside < 0 || outside > nav*maxGross+1e-7)
    throw Error('Holdings outside the model already exceed the gross limit.');
  const rate = riskRate(mix,settings);
  const requested = fixedGross ?? budget/rate;
  const limits: {name:string; gross:number}[] = [{name:'Gross limit',gross:Math.max(0,nav*maxGross-outside)}];
  if (maxPosition !== undefined) {
    const largest = Math.max(...mix.proportions);
    const ticker = mix.tickers[mix.proportions.indexOf(largest)];
    limits.push({name:ticker+' position limit',gross:nav*maxPosition/largest});
  }
  if (maxBeta !== undefined && mix.beta>0) limits.push({name:'Market beta limit',gross:nav*maxBeta/mix.beta});
  if (maxVolatility !== undefined && mix.total>0) limits.push({name:'Total risk limit',gross:nav*maxVolatility/mix.total});
  const old = trade?.positions ?? new Map(mix.tickers.map((t,i) => [t,mix.proportions[i]*mix.gross]));
  const exits = sum([...old].map(([t,v]) => mix.tickers.includes(t) ? 0 : v));
  const starting = mix.tickers.map(t => old.get(t) ?? 0);
  function turnover(gross: number) {
    let buys=0, sells=exits;
    mix.proportions.forEach((p,i) => {
      const change = p*gross-starting[i];
      if (change>0) buys+=change;
      else sells-=change;
    });
    return Math.max(buys,sells);
  }
  const fee = (gross: number) => turnover(gross)*(trade?.costRate ?? 0);
  let gross = Math.min(requested, ...limits.map(l => l.gross));
  if (gross+fee(gross)>nav-outside+1e-8) {
    if (fee(0)>nav-outside) throw Error('Insufficient cash to cover trading costs.');
    let lo=0, hi=gross;
    for (let i=0; i<52; i++) {
      const mid=(lo+hi)/2;
      if (mid+fee(mid)<=nav-outside) lo=mid;
      else hi=mid;
    }
    gross=lo;
    limits.push({name:'Cash after costs',gross});
  }
  const gap = Math.max(0,(requested-gross)*rate);
  const binding = gap<.005 ? [] : limits.filter(l => Math.abs(l.gross-gross)<1e-6).map(l => l.name);
  return {
    gross, requested, binding, gap, scale:gross/mix.gross, risk:gross*rate, cash:Math.max(0,nav-outside-gross-fee(gross)),
    total:gross*mix.total, residual:gross*mix.residual, beta:gross*mix.beta/nav,
    invested:gross+outside, outside, turnover:turnover(gross), cost:fee(gross),
    positions:mix.tickers.map((ticker,i) => ({ticker,value:mix.proportions[i]*gross,previous:starting[i]}))
  };
}
