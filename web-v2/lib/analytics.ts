import { defaultRiskEstimator, defaultRiskForecast } from './default-risk.ts';
import { academicAttribution, academicSecurity } from './academic-attribution.ts';
import type { AcademicFactors } from './academic-factors.ts';
import { historicalSharpe } from "./historical-sharpe.ts";
import { solveConstrainedRiskAllocation } from "./risk-allocation.ts";
import { summarizeCovariance, type CovarianceSnapshot, type CovarianceReference } from "./covariance-comparison.ts";

export type PricePoint = { date: string; close: number };
export type SymbolSeries = { requested: string; symbol: string; currency: string; exchange: string; instrumentType: string; points: PricePoint[] };
export type MarketPayload = {
  source: string;
  frequency: string;
  adjusted: boolean;
  asOf: string | null;
  priceThrough?: string | null;
  factorStartDate?: string | null;
  academicFactors?: AcademicFactors;
  series: Record<string, SymbolSeries>;
  errors: { ticker: string; message: string }[];
  missingHoldings: string[];
  error?: string;
};

export type AnalyticsHolding = { ticker: string; value: number };
export type AnalysisWindow = number | { startDate?: string; endDate?: string };
export type PositionAnalytics = {
  ticker: string;
  weight: number;
  return: number;
  volatility: number;
  beta: number;
  riskShare: number;
  annualRisk: number;
  pnl: number;
};
export type PortfolioAnalytics = {
  dates: string[];
  curve: number[];
  benchmarkCurve: number[];
  dailyReturns: number[];
  benchmarkReturns: number[];
  totalReturn: number;
  benchmarkReturn: number;
  annualVolatility: number;
  beta: number;
  maxDrawdown: number;
  pnl: number;
  startDate: string;
  endDate: string;
  positions: PositionAnalytics[];
};

export type StrategyRebalanceFrequency = "Weekly" | "Monthly";
export type CovarianceModel = "CM-IEWMA" | typeof defaultRiskEstimator;
export type StrategyBacktestConfig = {
  eligible?:string[];
  frequency: StrategyRebalanceFrequency;
  targetVolatility: number;
  targetBeta: number;
  maxPosition: number;
  startDate?: string;
  endDate?: string;
  lookback?: number;
  transactionCostBps?: number;
};
export type StrategyExposurePoint = {
  date: string;
  estimatedVolatility: number;
  beta: number;
  investedWeight: number;
};
export type StrategyRebalancePoint = StrategyExposurePoint & {
  fixedWeight: number;
  cashWeight: number;
  turnover: number;
  cost: number;
  largestPosition: string;
  largestWeight: number;
  weights: { ticker: string; weight: number; riskBudget: number; riskContribution: number }[];
  covarianceWeights: StrategyExpertWeight[];
  bindingConstraints: string[];
};
export type StrategyExpertWeight = { label: string; weight: number };
export type StrategyBacktestAnalytics = {
  dates: string[];
  curve: number[];
  staticCurve: number[];
  benchmarkCurve: number[];
  dailyReturns: number[];
  benchmarkReturns: number[];
  totalReturn: number;
  staticReturn: number;
  benchmarkReturn: number;
  annualVolatility: number;
  beta: number;
  sharpeRatio: number | null;
  staticSharpeRatio: number | null;
  benchmarkSharpeRatio: number | null;
  maxDrawdown: number;
  totalTurnover: number;
  transactionCosts: number;
  averageInvestedWeight: number;
  averageEstimatedVolatility: number;
  averageEstimatedBeta: number;
  startDate: string;
  endDate: string;
  rebalances: StrategyRebalancePoint[];
  exposures: StrategyExposurePoint[];
  finalWeights: { ticker: string; weight: number }[];
  finalFixedWeight: number;
  finalCashWeight: number;
  covarianceModel: CovarianceModel;
  covarianceModelLabel: string;
  covarianceExpertWeights: StrategyExpertWeight[];
  volatilityCalibrationGap: number;
  assumptions: {
    lookback: number;
    transactionCostBps: number;
    longOnly: true;
    pointInTime: true;
    covarianceModel: CovarianceModel;
    covarianceCombinationWindow: number;
    covarianceWarmup: number;
    riskAllocationRule: "Constrained risk allocation";
    targetInterpretation: "Ceilings";
  };
};
export type CovarianceForecastAnalytics = CovarianceSnapshot & {
  riskBreakdown?: { common: number[][]; residual: number[][] };
  marketBetas?: number[];
  marketBetaLabel?: string;
  modelLabel?: string;
  shrinkage?: number;
  asOf: string;
  horizon: string;
  forecastSessions?: number;
  forecastMethod?: string;
  factorRiskObservations?: number;
  observations: number;
  tickers: string[];
  expertWeights: StrategyExpertWeight[];
  references: CovarianceReference[];
};
export type RiskTargetSnapshot = {
  asOf: string;
  effective: "Next trading session";
  estimatedVolatility: number;
  beta: number;
  investedWeight: number;
  cashWeight: number;
  currentCashWeight: number;
  fixedWeight: number;
  currentVolatility: number;
  currentBeta: number;
  turnover: number;
  bindingConstraints: string[];
  solverStatus: "Solved" | "Numerical fallback";
  weights: { ticker: string; currentWeight: number; targetWeight: number; change: number; riskBudget: number; riskContribution: number }[];
};

export type FactorAnalytics = { name: string; group: "Core" | "Style" | "Sector"; exposure: number; riskShare: number; annualRisk: number; returnAttribution: number };
export type FactorLayerAnalytics = { name: "Market" | "Style" | "Sector" | "Risk-free" | "Idiosyncratic"; riskShare: number; returnAttribution: number };
export type FactorModelAnalytics = {
  factors: FactorAnalytics[];
  layers: FactorLayerAnalytics[];
  rSquared: number;
  systematicReturn: number;
  idiosyncraticReturn: number;
  systematicAttribution: number;
  idiosyncraticAttribution: number;
  reconciliationDifference: number;
  diagnostics: {
    specification: string;
    correlations: FactorCorrelationDiagnostic[];
  };
};
export type FactorCorrelationDiagnostic = { factorA: string; factorB: string; correlation: number; groups: string };
export type SecurityFactorExposure = { name: string; exposure: number };
export type SecurityDecomposition = {
  model?: "Published FF5 + momentum";
  dates: string[];
  observed: number[];
  systematic: number[];
  factors: { name: string; group: FactorAnalytics["group"]; values: number[]; periodBeta?: number }[];
  market: number[];
  style: number[];
  sector: number[];
  idiosyncratic: number[];
};
export type EventCorrelationAnalytics = {
  startDate?: string;
  endDate?: string;
  averageCorrelation: number;
  pairCount: number;
};
export type RollingCorrelationPoint = { date: string; correlation: number };
export type PairwiseCorrelationDetail = { key: string; tickerA: string; tickerB: string; before: number | null; selected: number; change: number | null };
export type SecurityDrilldownAnalytics = {
  ticker: string;
  dates: string[];
  curve: number[];
  benchmarkCurve: number[];
  totalReturn: number;
  benchmarkReturn: number;
  annualVolatility: number;
  beta: number;
  maxDrawdown: number;
  correlationWithPortfolio: number;
  rSquared: number;
  systematicReturn: number;
  idiosyncraticReturn: number;
  factorExposures: SecurityFactorExposure[];
  decomposition: SecurityDecomposition;
};

export const factorDefs: { name: string; group: FactorAnalytics["group"]; long: string; short?: string }[] = [
  { name: "Market", group: "Core", long: "SPY" },
  { name: "Size", group: "Style", long: "IWM", short: "SPY" },
  { name: "Value", group: "Style", long: "IWD", short: "IWF" },
  { name: "Momentum", group: "Style", long: "MTUM", short: "SPY" },
  { name: "Quality", group: "Style", long: "QUAL", short: "SPY" },
  { name: "Low volatility", group: "Style", long: "USMV", short: "SPY" },
  { name: "Dividend yield", group: "Style", long: "VYM", short: "SPY" },
  { name: "Mid-cap", group: "Style", long: "IJH", short: "SPY" },
  { name: "Free cash flow yield", group: "Style", long: "COWZ", short: "SPY" },
  { name: "Technology", group: "Sector", long: "XLK", short: "SPY" },
  { name: "Financials", group: "Sector", long: "XLF", short: "SPY" },
  { name: "Energy", group: "Sector", long: "XLE", short: "SPY" },
  { name: "Healthcare", group: "Sector", long: "XLV", short: "SPY" },
  { name: "Communication services", group: "Sector", long: "XLC", short: "SPY" },
  { name: "Consumer discretionary", group: "Sector", long: "XLY", short: "SPY" },
  { name: "Consumer staples", group: "Sector", long: "XLP", short: "SPY" },
  { name: "Industrials", group: "Sector", long: "XLI", short: "SPY" },
  { name: "Materials", group: "Sector", long: "XLB", short: "SPY" },
  { name: "Real estate", group: "Sector", long: "XLRE", short: "SPY" },
  { name: "Utilities", group: "Sector", long: "XLU", short: "SPY" },
];

function mean(values: number[]) { return values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1); }
function variance(values: number[]) { const avg = mean(values); return values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / Math.max(values.length - 1, 1); }
function covariance(a: number[], b: number[]) { const n = Math.min(a.length, b.length); const aa = a.slice(-n); const bb = b.slice(-n); const ma = mean(aa); const mb = mean(bb); return aa.reduce((sum, value, i) => sum + (value - ma) * (bb[i] - mb), 0) / Math.max(n - 1, 1); }
function returns(values: number[]) { return values.slice(1).map((value, index) => value / values[index] - 1); }
function correlation(a: number[], b: number[]) { return covariance(a, b) / Math.sqrt(Math.max(variance(a) * variance(b), 1e-24)); }
function maxDrawdown(curve: number[]) { let peak = curve[0] ?? 1; let drawdown = 0; curve.forEach((value) => { peak = Math.max(peak, value); drawdown = Math.min(drawdown, value / peak - 1); }); return drawdown; }

function trimSeries(series: SymbolSeries, startDate: string, endDate?: string) {
  return series.points.filter((point) => point.date >= startDate && (!endDate || point.date <= endDate) && Number.isFinite(point.close));
}

function matrixInverse(matrix: number[][]) {
  const n = matrix.length;
  const augmented = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(augmented[r][i]) > Math.abs(augmented[pivot][i])) pivot = r;
    [augmented[i], augmented[pivot]] = [augmented[pivot], augmented[i]];
    const scale = augmented[i][i];
    if (Math.abs(scale) < 1e-10) return null;
    augmented[i] = augmented[i].map((value) => value / scale);
    for (let r = 0; r < n; r++) if (r !== i) {
      const factor = augmented[r][i];
      augmented[r] = augmented[r].map((value, c) => value - factor * augmented[i][c]);
    }
  }
  return augmented.map((row) => row.slice(n));
}

function regress(y: number[], xs: number[][]) {
  const n = Math.min(y.length, ...xs.map((x) => x.length));
  const yy = y.slice(-n);
  const xx = Array.from({ length: n }, (_, i) => [1, ...xs.map((x) => x.slice(-n)[i])]);
  const k = xx[0]?.length ?? 0;
  const xtx = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => xx.reduce((sum, row) => sum + row[i] * row[j], 0)));
  const xty = Array.from({ length: k }, (_, i) => xx.reduce((sum, row, r) => sum + row[i] * yy[r], 0));
  const inv = matrixInverse(xtx);
  return inv ? inv.map((row) => row.reduce((sum, value, j) => sum + value * xty[j], 0)) : Array(k).fill(0);
}

function regressionStage(target: number[], predictors: number[][]) {
  const coefficients = regress(target, predictors);
  const fitted = target.map((_, row) => coefficients[0] + predictors.reduce((sum, series, column) => sum + (coefficients[column + 1] ?? 0) * series[row], 0));
  const residuals = target.map((value, index) => value - fitted[index]);
  return { target, predictors, coefficients, fitted, residuals };
}

function residualizeSeries(series: number[], controls: number[][]) {
  return controls.length ? regressionStage(series, controls).residuals : [...series];
}

function fitHierarchicalFactorModel(target: number[], factorSeries: number[][]) {
  const indices = (group: FactorAnalytics["group"]) => factorDefs.map((factor, index) => factor.group === group ? index : -1).filter((index) => index >= 0);
  const coreIndices = indices("Core");
  const styleIndices = indices("Style");
  const sectorIndices = indices("Sector");
  const corePredictors = coreIndices.map((index) => factorSeries[index]);
  const styleRaw = styleIndices.map((index) => factorSeries[index]);
  const sectorRaw = sectorIndices.map((index) => factorSeries[index]);

  const coreStage = regressionStage(target, corePredictors);
  const stylePredictors = styleRaw.map((series) => residualizeSeries(series, corePredictors));
  const styleStage = regressionStage(coreStage.residuals, stylePredictors);
  const precedingControls = [...corePredictors, ...styleRaw];
  const sectorTarget = regressionStage(target, precedingControls).residuals;
  const sectorPredictors = sectorRaw.map((series) => residualizeSeries(series, precedingControls));
  const sectorStage = regressionStage(sectorTarget, sectorPredictors);

  const attributionSeries = factorSeries.map(() => [] as number[]);
  coreIndices.forEach((factorIndex, index) => { attributionSeries[factorIndex] = corePredictors[index]; });
  styleIndices.forEach((factorIndex, index) => { attributionSeries[factorIndex] = stylePredictors[index]; });
  sectorIndices.forEach((factorIndex, index) => { attributionSeries[factorIndex] = sectorPredictors[index]; });
  return {
    stages: [coreStage, styleStage, sectorStage],
    stageIndices: [coreIndices, styleIndices, sectorIndices],
    attributionSeries,
    residuals: sectorStage.residuals,
  };
}

function strongestFactorCorrelations(factorSeries: number[][]) {
  const pairs: FactorCorrelationDiagnostic[] = [];
  for (let first = 1; first < factorDefs.length; first++) for (let second = first + 1; second < factorDefs.length; second++) {
    pairs.push({
      factorA: factorDefs[first].name,
      factorB: factorDefs[second].name,
      correlation: correlation(factorSeries[first], factorSeries[second]),
      groups: factorDefs[first].group === factorDefs[second].group ? factorDefs[first].group : `${factorDefs[first].group} / ${factorDefs[second].group}`,
    });
  }
  return pairs.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation)).slice(0, 6);
}

export function buildAnalytics(payload: MarketPayload, holdings: AnalyticsHolding[], window: AnalysisWindow): PortfolioAnalytics | null {
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const active = holdings.filter((holding) => holding.ticker !== "CASH" && payload.series[holding.ticker]);
  const benchmark = payload.series.SPY;
  if (!active.length || !benchmark || !payload.asOf) return null;
  const endDate = typeof window === "number" ? payload.asOf : window.endDate || payload.asOf;
  const fallbackStart = new Date(`${endDate}T00:00:00Z`);
  fallbackStart.setUTCFullYear(fallbackStart.getUTCFullYear() - (typeof window === "number" ? window : 3));
  const startDate = typeof window === "number" ? fallbackStart.toISOString().slice(0, 10) : window.startDate || fallbackStart.toISOString().slice(0, 10);

  const maps = new Map(active.map((holding) => [holding.ticker, new Map(trimSeries(payload.series[holding.ticker], startDate, endDate).map((point) => [point.date, point.close]))]));
  const benchmarkMap = new Map(trimSeries(benchmark, startDate, endDate).map((point) => [point.date, point.close]));
  const dates = [...benchmarkMap.keys()].filter((date) => active.every((holding) => maps.get(holding.ticker)?.has(date))).sort();
  if (dates.length < 40) return null;

  const priceRows = active.map((holding) => dates.map((date) => maps.get(holding.ticker)!.get(date)!));
  const benchmarkPrices = dates.map((date) => benchmarkMap.get(date)!);
  const weights = active.map((holding) => holding.value / total);
  const activeTickers = new Set(active.map((holding) => holding.ticker));
  const cashWeight = holdings.filter((holding) => holding.ticker === "CASH" || !activeTickers.has(holding.ticker)).reduce((sum, holding) => sum + holding.value / total, 0);
  const curve = dates.map((_, d) => cashWeight + priceRows.reduce((sum, prices, i) => sum + weights[i] * prices[d] / prices[0], 0));
  const benchmarkCurve = benchmarkPrices.map((price) => price / benchmarkPrices[0]);
  const dailyReturns = returns(curve);
  const benchmarkReturns = returns(benchmarkCurve);
  const annualVolatility = Math.sqrt(variance(dailyReturns) * 252);
  const beta = covariance(dailyReturns, benchmarkReturns) / Math.max(variance(benchmarkReturns), 1e-12);
  let peak = curve[0]; let maxDrawdown = 0;
  curve.forEach((value) => { peak = Math.max(peak, value); maxDrawdown = Math.min(maxDrawdown, value / peak - 1); });

  const assetReturns = priceRows.map(returns);
  const covarianceMatrix = assetReturns.map((a) => assetReturns.map((b) => covariance(a, b)));
  const sigmaW = covarianceMatrix.map((row) => row.reduce((sum, value, j) => sum + value * weights[j], 0));
  const portfolioVariance = weights.reduce((sum, weight, i) => sum + weight * sigmaW[i], 0);
  const positions = active.map((holding, i) => {
    const positionReturn = priceRows[i].at(-1)! / priceRows[i][0] - 1;
    const assetBeta = covariance(assetReturns[i], benchmarkReturns) / Math.max(variance(benchmarkReturns), 1e-12);
    const riskShare = portfolioVariance > 0 ? weights[i] * sigmaW[i] / portfolioVariance : 0;
    return { ticker: holding.ticker, weight: weights[i], return: positionReturn, volatility: Math.sqrt(variance(assetReturns[i]) * 252), beta: assetBeta, riskShare, annualRisk: total * Math.sqrt(Math.max(0, portfolioVariance) * 252) * riskShare, pnl: holding.value * positionReturn };
  }).sort((a, b) => b.riskShare - a.riskShare);

  const totalReturn = curve.at(-1)! - 1;
  return { dates, curve, benchmarkCurve, dailyReturns, benchmarkReturns, totalReturn, benchmarkReturn: benchmarkCurve.at(-1)! - 1, annualVolatility, beta, maxDrawdown, pnl: total * totalReturn, startDate: dates[0], endDate: dates.at(-1)!, positions };
}

function projectStrategyWeights(weights: number[], maxPosition: number) {
  const projected = weights.map((weight) => Math.max(0, Math.min(maxPosition, Number.isFinite(weight) ? weight : 0)));
  const total = projected.reduce((sum, weight) => sum + weight, 0);
  return total > 1 ? projected.map((weight) => weight / total) : projected;
}

function strategyPortfolioVolatility(weights: number[], covarianceMatrix: number[][]) {
  const varianceEstimate = weights.reduce((sum, weight, row) => sum + weight * covarianceMatrix[row].reduce((rowSum, value, column) => rowSum + value * weights[column], 0), 0);
  return Math.sqrt(Math.max(varianceEstimate, 0));
}

const cmIewmaPairs = [[10, 21], [21, 63], [63, 125], [125, 250], [250, 500]] as const;
const cmIewmaWindow = 10;
const cmIewmaWarmup = 500;
const cmIewmaMinimumPeriods = 63;

type CovarianceExpertSnapshot = { covariance: number[][] };
type PrecisionEvaluation = { factors: number[][][]; realizedReturn: number[]; transformed: number[][] };

function symmetrize(matrix: number[][]) {
  return matrix.map((row, i) => row.map((value, j) => (value + matrix[j][i]) / 2));
}

function safeMatrixInverse(matrix: number[][]) {
  const scale = Math.max(mean(matrix.map((row, index) => Math.abs(row[index]))), 1e-8);
  for (let attempt = 0; attempt < 8; attempt++) {
    const jitter = scale * 10 ** (-10 + attempt);
    const regularized = symmetrize(matrix).map((row, i) => row.map((value, j) => value + (i === j ? jitter : 0)));
    const inverse = matrixInverse(regularized);
    if (inverse) return symmetrize(inverse);
  }
  return matrix.map((_, i) => matrix.map((__, j) => i === j ? 1 / scale : 0));
}

function choleskyLower(matrix: number[][]) {
  const n = matrix.length;
  const lower = Array.from({ length: n }, () => Array(n).fill(0));
  for (let row = 0; row < n; row++) for (let column = 0; column <= row; column++) {
    let preceding=0;
    for(let k=0;k<column;k++)preceding+=lower[row][k]*lower[column][k];
    if (row === column) lower[row][column] = Math.sqrt(Math.max(matrix[row][row] - preceding, 1e-14));
    else lower[row][column] = (matrix[row][column] - preceding) / Math.max(lower[column][column], 1e-12);
  }
  return lower;
}

function precisionCholesky(covarianceMatrix: number[][]) {
  return choleskyLower(safeMatrixInverse(covarianceMatrix));
}

function multiplyTransposeVector(lower: number[][], vector: number[]) {
  return lower.map((_, column) => lower.reduce((sum, row, index) => sum + row[column] * vector[index], 0));
}

function combineMatrices(matrices: number[][][], weights: number[]) {
  return matrices[0].map((row, i) => row.map((_, j) => matrices.reduce((sum, matrix, index) => sum + weights[index] * matrix[i][j], 0)));
}

function combinationObjective(evaluations: PrecisionEvaluation[], weights: number[]) {
  return evaluations.reduce((total, evaluation) => {
    const combined = combineMatrices(evaluation.factors, weights);
    const transformed = multiplyTransposeVector(combined, evaluation.realizedReturn);
    const logDiagonal = combined.reduce((sum, row, index) => sum + Math.log(Math.max(row[index], 1e-12)), 0);
    return total + logDiagonal - .5 * transformed.reduce((sum, value) => sum + value ** 2, 0);
  }, 0) / Math.max(evaluations.length, 1);
}

function combinationDerivatives(evaluations: PrecisionEvaluation[], weights: number[]) {
  const expertCount = cmIewmaPairs.length;
  const gradient = Array(expertCount).fill(0);
  const hessian = Array.from({ length: expertCount }, () => Array(expertCount).fill(0));
  evaluations.forEach((evaluation) => {
    const { transformed } = evaluation;
    const diagonal = evaluation.factors[0].map((_,i) => evaluation.factors.reduce((s,f,k)=>s+weights[k]*f[i][i],0));
    const combinedReturn = transformed[0].map((_, asset) => transformed.reduce((sum, values, expert) => sum + weights[expert] * values[asset], 0));
    for (let first = 0; first < expertCount; first++) {
      const diagonalGradient = evaluation.factors[first].reduce((sum, row, asset) => sum + row[asset] / Math.max(diagonal[asset], 1e-12), 0);
      gradient[first] += diagonalGradient - transformed[first].reduce((sum, value, asset) => sum + value * combinedReturn[asset], 0);
      for (let second = 0; second < expertCount; second++) {
        const diagonalCurvature = evaluation.factors[first].reduce((sum, row, asset) => sum + row[asset] * evaluation.factors[second][asset][asset] / Math.max(diagonal[asset] ** 2, 1e-24), 0);
        const quadraticCurvature = transformed[first].reduce((sum, value, asset) => sum + value * transformed[second][asset], 0);
        hessian[first][second] -= diagonalCurvature + quadraticCurvature;
      }
    }
  });
  const scale = 1 / Math.max(evaluations.length, 1);
  return { gradient: gradient.map((value) => value * scale), hessian: hessian.map((row) => row.map((value) => value * scale)) };
}

function fitCombinationFace(evaluations: PrecisionEvaluation[], active: number[]) {
  const expertCount = cmIewmaPairs.length;
  if (active.length === 1) return Array.from({ length: expertCount }, (_, index) => index === active[0] ? 1 : 0);
  let weights = Array(expertCount).fill(0);
  active.forEach((expert) => { weights[expert] = 1 / active.length; });
  let objective = combinationObjective(evaluations, weights);
  const anchor = active.at(-1)!;
  const free = active.slice(0, -1);
  for (let iteration = 0; iteration < 80; iteration++) {
    const { gradient, hessian } = combinationDerivatives(evaluations, weights);
    const reducedGradient = free.map((expert) => gradient[expert] - gradient[anchor]);
    if (Math.sqrt(reducedGradient.reduce((sum, value) => sum + value ** 2, 0)) < 1e-9) break;
    const reducedHessian = free.map((first) => free.map((second) =>
      hessian[first][second] - hessian[first][anchor] - hessian[anchor][second] + hessian[anchor][anchor],
    ));
    const inverse = matrixInverse(reducedHessian.map((row, index) => row.map((value, column) => value - (index === column ? 1e-10 : 0))));
    if (!inverse) break;
    const freeStep = inverse.map((row) => -row.reduce((sum, value, index) => sum + value * reducedGradient[index], 0));
    const direction = Array(expertCount).fill(0);
    free.forEach((expert, index) => { direction[expert] = freeStep[index]; });
    direction[anchor] = -freeStep.reduce((sum, value) => sum + value, 0);
    let step = 1;
    active.forEach((expert) => {
      if (direction[expert] < 0) step = Math.min(step, .99 * weights[expert] / -direction[expert]);
    });
    let accepted = false;
    for (let lineSearch = 0; lineSearch < 30; lineSearch++) {
      const candidate = weights.map((weight, expert) => weight + step * direction[expert]);
      const candidateObjective = combinationObjective(evaluations, candidate);
      if (candidateObjective >= objective - 1e-12) {
        weights = candidate;
        objective = candidateObjective;
        accepted = true;
        break;
      }
      step *= .5;
    }
    if (!accepted || Math.sqrt(direction.reduce((sum, value) => sum + (step * value) ** 2, 0)) < 1e-10) break;
  }
  return weights;
}

function fitCombinationWeights(evaluations: PrecisionEvaluation[]) {
  const expertCount = cmIewmaPairs.length;
  if (!evaluations.length) return Array(expertCount).fill(1 / expertCount);
  let best = Array(expertCount).fill(1 / expertCount);
  let bestObjective = -Infinity;
  for (let mask = 1; mask < 2 ** expertCount; mask++) {
    const active = Array.from({ length: expertCount }, (_, expert) => expert).filter((expert) => mask & (1 << expert));
    const candidate = fitCombinationFace(evaluations, active);
    const objective = combinationObjective(evaluations, candidate);
    if (objective > bestObjective) { best = candidate; bestObjective = objective; }
  }
  return best.map((weight) => weight < 1e-9 ? 0 : weight);
}

// Browser-safe reimplementation of Johansson et al.'s Apache-2.0 cvxcovariance
// reference method: five IEWMA experts, likelihood combination, and a 10-day window.
export function buildIewmaExpertSnapshots(assetReturns: number[][], firstSnapshot=0) {
  const periods = Math.min(...assetReturns.map((series) => series.length));
  const assets = assetReturns.length;
  return cmIewmaPairs.map(([volatilityHalfLife, correlationHalfLife], expertIndex) => {
    const volatilityBeta = Math.exp(-Math.log(2) / volatilityHalfLife);
    const correlationBeta = Math.exp(-Math.log(2) / correlationHalfLife);
    let variances = Array(assets).fill(0);
    const standardizedCovariance = Array.from({ length: assets }, () => Array<number>(assets).fill(0));
    const snapshots: CovarianceExpertSnapshot[] = [];
    for (let period = 0; period < periods; period++) {
      const realized = assetReturns.map((series) => series[period]);
      if (period === 0) variances = realized.map((value) => value ** 2);
      else {
        const adjustment = (1 - volatilityBeta) / Math.max(1 - volatilityBeta ** (period + 1), 1e-12);
        variances = variances.map((value, index) => value + adjustment * (realized[index] ** 2 - value));
      }
      const volatility = variances.map((value) => Math.sqrt(Math.max(value, 1e-12)));
      const covarianceAge = period - (cmIewmaMinimumPeriods - 1);
      const standardized = realized.map((value, index) => value / volatility[index]);
      if(covarianceAge>=0){
        const adjustment=(1-correlationBeta)/Math.max(1-correlationBeta**(covarianceAge+1),1e-12);
        for(let i=0;i<assets;i++){
          const row=standardizedCovariance[i];
          for(let j=0;j<assets;j++){
            const product=standardized[i]*standardized[j];
            row[j]=covarianceAge===0?product:row[j]+adjustment*(product-row[j]);
          }
        }
      }
      // Every observation updates the EWMA state. A single-date forecast only
      // needs matrices for its likelihood window and any requested comparison.
      if(period<firstSnapshot)continue;
      const correlation = covarianceAge >= 0
        ? standardizedCovariance.map((row, i) => row.map((value, j) => value / Math.sqrt(Math.max(standardizedCovariance[i][i] * standardizedCovariance[j][j], 1e-16))))
        : standardizedCovariance.map((row, i) => row.map((_, j) => i === j ? 1 : 0));
      const covarianceMatrix = correlation.map((row, i) => row.map((value, j) => value * volatility[i] * volatility[j]));
      if (expertIndex === 0) covarianceMatrix.forEach((row, index) => { row[index] *= 1.05; });
      snapshots[period]={ covariance: covarianceMatrix };
    }
    return snapshots;
  });
}

function forecastFromIewmaExperts(assetReturns: number[][], experts: CovarianceExpertSnapshot[][], lastObservedPeriod: number, precisionCache = new Map<string, number[][]>()) {
  const precisionAt = (expert: number, period: number) => {
    const key = `${expert}:${period}`;
    const cached = precisionCache.get(key);
    if (cached) return cached;
    const precision = precisionCholesky(experts[expert][period].covariance);
    precisionCache.set(key, precision);
    return precision;
  };
  const firstEvaluation = Math.max(1, lastObservedPeriod - cmIewmaWindow + 1);
  const evaluations: PrecisionEvaluation[] = [];
  for (let realizedPeriod = firstEvaluation; realizedPeriod <= lastObservedPeriod; realizedPeriod++) {
    const factors=cmIewmaPairs.map((_, expert) => precisionAt(expert, realizedPeriod - 1));
    const realizedReturn=assetReturns.map(series=>series[realizedPeriod]);
    evaluations.push({factors,realizedReturn,transformed:factors.map(f=>multiplyTransposeVector(f,realizedReturn))});
  }
  const weights = fitCombinationWeights(evaluations);
  const combinedPrecisionFactor = combineMatrices(cmIewmaPairs.map((_, expert) => precisionAt(expert, lastObservedPeriod)), weights);
  const precision = combinedPrecisionFactor.map((row) => row.map((_, j) => row.reduce((sum, value, index) => sum + value * combinedPrecisionFactor[j][index], 0)));
  const covarianceMatrix = safeMatrixInverse(precision);
  return {
    covarianceMatrix,
    weights: weights.map((weight, index) => ({ label: `${cmIewmaPairs[index][0]}/${cmIewmaPairs[index][1]}d`, weight })),
  };
}

export function forecastCombinedIewmaCovariance(assetReturns: number[][], lastObservedPeriod: number) {
  return forecastFromIewmaExperts(assetReturns, buildIewmaExpertSnapshots(assetReturns), lastObservedPeriod);
}

export function buildCovarianceForecast(payload: MarketPayload, holdings: AnalyticsHolding[], asOf?: string, includeCandidates=false, withReferences=true): CovarianceForecastAnalytics | null {
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const active = holdings.filter((holding) => holding.ticker !== "CASH" && (includeCandidates||holding.value !== 0) && payload.series[holding.ticker]);
  if (!active.length || total <= 0) return null;
  const cutoff = asOf || payload.asOf || payload.series[active[0].ticker]?.points.at(-1)?.date || "";
  const priceMaps = active.map((holding) => new Map(payload.series[holding.ticker].points.filter((point) => point.date <= cutoff).map((point) => [point.date, point.close])));
  const dates = [...priceMaps[0].keys()].filter((date) => priceMaps.every((map) => map.has(date))).sort();
  const prices = priceMaps.map((map) => dates.map((date) => map.get(date)!));
  const assetReturns = prices.map(returns);
  const observations = Math.min(...assetReturns.map((series) => series.length));
  if (observations <= cmIewmaWarmup) return null;
  const firstSnapshot=observations-1-cmIewmaWindow-(withReferences?1:0);
  const predict = createCombinedIewmaPredictor(assetReturns,buildIewmaExpertSnapshots(assetReturns,firstSnapshot));
  const forecast = predict(observations - 1);
  const covarianceMatrix = forecast.covarianceMatrix;
  const portfolioWeights = active.map((holding) => holding.value / total);
  const tickers = active.map(holding => holding.ticker);
  const references: CovarianceReference[] = (withReferences?[63, 126, 252]:[]).map(window => {
    const recent = assetReturns.map(series => series.slice(-window));
    const matrix = recent.map(first => recent.map(second => 252 * covariance(first, second)));
    return { id: `historical-${window}`, label: `${window}-session historical estimate`, asOf: dates.at(-1)!, startDate: dates[dates.length - window], observations: window, ...summarizeCovariance(matrix, tickers, portfolioWeights) };
  });
  if (withReferences && observations > cmIewmaWarmup + 1) {
    references.push({ id: "previous", label: "Previous-session forecast", asOf: dates.at(-2)!, startDate: null, observations: observations - 1, ...summarizeCovariance(predict(observations - 2).covarianceMatrix, tickers, portfolioWeights) });
  }
  return {
    asOf: dates.at(-1)!,
    horizon: "Next trading session",
    observations,
    tickers,
    ...summarizeCovariance(covarianceMatrix, tickers, portfolioWeights),
    expertWeights: forecast.weights,
    references,
  };
}

export function createCombinedIewmaPredictor(assetReturns: number[][], experts = buildIewmaExpertSnapshots(assetReturns)) {
  const precisionCache = new Map<string, number[][]>();
  return (lastObservedPeriod: number) => {
    const forecast = forecastFromIewmaExperts(assetReturns, experts, lastObservedPeriod, precisionCache);
    return {
      ...forecast,
      covarianceMatrix: forecast.covarianceMatrix.map((row) => row.map((value) => value * 252)),
    };
  };
}

function portfolioRiskBudgets(weights: number[]) {
  const total = weights.reduce((sum, weight) => sum + Math.max(weight, 0), 0);
  return total > 0 ? weights.map((weight) => Math.max(weight, 0) / total) : weights.map(() => 1 / Math.max(weights.length, 1));
}

export function buildRiskTargetSnapshot(payload: MarketPayload, holdings: AnalyticsHolding[], forecast: CovarianceForecastAnalytics, config: Pick<StrategyBacktestConfig, "targetVolatility" | "targetBeta" | "maxPosition">): RiskTargetSnapshot | null {
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const active = forecast.tickers.map((ticker) => holdings.find((holding) => holding.ticker === ticker)).filter((holding): holding is AnalyticsHolding => Boolean(holding));
  const benchmark = payload.series.SPY;
  if (!active.length || active.some((holding) => holding.value < 0) || total <= 0 || !benchmark) return null;
  const priceMaps = active.map((holding) => new Map(payload.series[holding.ticker].points.filter((point) => point.date <= forecast.asOf).map((point) => [point.date, point.close])));
  const benchmarkMap = new Map(benchmark.points.filter((point) => point.date <= forecast.asOf).map((point) => [point.date, point.close]));
  const dates = [...benchmarkMap.keys()].filter((date) => priceMaps.every((map) => map.has(date))).sort();
  if (dates.length < 127) return null;
  const estimationDates = dates.slice(-127);
  const assetReturns = priceMaps.map((map) => returns(estimationDates.map((date) => map.get(date)!)));
  const marketReturns = returns(estimationDates.map((date) => benchmarkMap.get(date)!));
  const betas = forecast.marketBetas ?? assetReturns.map((series) => covariance(series, marketReturns) / Math.max(variance(marketReturns), 1e-12));
  const currentWeights = active.map((holding) => Math.max(0, holding.value / total));
  const fixedWeight=holdings.reduce((s,h)=>s+(h.ticker!=="CASH"&&!forecast.tickers.includes(h.ticker)?h.value/total:0),0);
  const allocation = solveConstrainedRiskAllocation({
    capitalLimit:1-fixedWeight,
    covarianceMatrix: forecast.covarianceMatrix,
    betas,
    riskBudgets: portfolioRiskBudgets(currentWeights),
    targetVolatility: config.targetVolatility,
    targetBeta: config.targetBeta,
    maxPosition: config.maxPosition,
  });
  const targetWeights = allocation.weights;
  const investedWeight = fixedWeight + targetWeights.reduce((sum, weight) => sum + weight, 0);
  const currentInvestedWeight = fixedWeight + currentWeights.reduce((sum, weight) => sum + weight, 0);
  const cashWeight = 1 - investedWeight;
  const currentCashWeight = 1 - currentInvestedWeight;
  const turnover = .5 * (targetWeights.reduce((sum, weight, index) => sum + Math.abs(weight - currentWeights[index]), 0) + Math.abs(cashWeight - currentCashWeight));
  return {
    asOf: forecast.asOf,
    effective: "Next trading session",
    estimatedVolatility: strategyPortfolioVolatility(targetWeights, forecast.covarianceMatrix),
    beta: targetWeights.reduce((sum, weight, index) => sum + weight * betas[index], 0),
    investedWeight,
    cashWeight,
    currentCashWeight,
    fixedWeight,
    currentVolatility: strategyPortfolioVolatility(currentWeights, forecast.covarianceMatrix),
    currentBeta: currentWeights.reduce((sum, weight, index) => sum + weight * betas[index], 0),
    turnover,
    bindingConstraints: allocation.bindingConstraints,
    solverStatus: allocation.solverStatus,
    weights: active.map((holding, index) => ({
      ticker: holding.ticker,
      currentWeight: currentWeights[index],
      targetWeight: targetWeights[index],
      change: targetWeights[index] - currentWeights[index],
      riskBudget: allocation.riskBudgets[index],
      riskContribution: allocation.riskContributions[index],
    })),
  };
}

function strategyRebalanceBucket(date: string, frequency: StrategyRebalanceFrequency) {
  if (frequency === "Monthly") return date.slice(0, 7);
  const value = new Date(`${date}T00:00:00Z`);
  const dayFromMonday = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - dayFromMonday);
  return value.toISOString().slice(0, 10);
}

export function buildRiskTargetStrategy(payload: MarketPayload, holdings: AnalyticsHolding[], config: StrategyBacktestConfig): StrategyBacktestAnalytics | null {
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const active = holdings.filter((holding) => holding.ticker !== "CASH" && holding.value > 0 && (!config.eligible||config.eligible.includes(holding.ticker)) && payload.series[holding.ticker]);
  const benchmark = payload.series.SPY;
  const lookback = Math.max(60, config.lookback ?? 126);
  const transactionCostBps = Math.max(0, config.transactionCostBps ?? 10);
  const useFactors=Boolean(payload.academicFactors);
  const covarianceModel: CovarianceModel = useFactors?defaultRiskEstimator:"CM-IEWMA";
  const covarianceWarmup = useFactors?252:cmIewmaWarmup;
  if (!active.length || !benchmark || total <= 0) return null;

  const maps = active.map((holding) => new Map(payload.series[holding.ticker].points.map((point) => [point.date, point.close])));
  const benchmarkMap = new Map(benchmark.points.map((point) => [point.date, point.close]));
  const allDates = [...benchmarkMap.keys()].filter((date) => maps.every((map) => map.has(date))).sort();
  const requestedStart = config.startDate ?? allDates[Math.max(covarianceWarmup, allDates.length - 756)] ?? "";
  const requestedEnd = config.endDate ?? payload.asOf ?? allDates.at(-1) ?? "";
  const startIndex = allDates.findIndex((date, index) => index >= covarianceWarmup && date >= requestedStart);
  const endIndex = allDates.findLastIndex((date) => date <= requestedEnd);
  if (startIndex < covarianceWarmup || endIndex <= startIndex + 20) return null;

  const prices = maps.map((map) => allDates.map((date) => map.get(date)!));
  const benchmarkPrices = allDates.map((date) => benchmarkMap.get(date)!);
  const assetReturns = prices.map(returns);
  const benchmarkDailyReturns = returns(benchmarkPrices);
  const combinedIewmaPredictor = useFactors?null:createCombinedIewmaPredictor(assetReturns);
  const baseWeights = active.map((holding) => Math.max(0, holding.value / total));
  const riskBudgets = portfolioRiskBudgets(baseWeights);
  const fixedValue=holdings.reduce((s,h)=>s+(h.ticker!=="CASH"&&!active.includes(h)?h.value/total:0),0);
  const baseInvestedWeight = Math.min(1, baseWeights.reduce((sum, weight) => sum + weight, 0));
  let currentWeights = projectStrategyWeights(baseWeights, 1);
  if (currentWeights.reduce((sum, weight) => sum + weight, 0) > baseInvestedWeight && baseInvestedWeight > 0) {
    const scale = baseInvestedWeight / currentWeights.reduce((sum, weight) => sum + weight, 0);
    currentWeights = currentWeights.map((weight) => weight * scale);
  }

  const dates = allDates.slice(startIndex, endIndex + 1);
  const curve = [1];
  const staticCurve = [1];
  const benchmarkCurve = [1];
  const dailyStrategyReturns: number[] = [];
  const dailyBenchmarkReturns: number[] = [];
  const exposures: StrategyExposurePoint[] = [];
  const rebalances: StrategyRebalancePoint[] = [];
  let totalTurnover = 0;
  let transactionCosts = 0;
  let lastCovariance = active.map(() => active.map(() => 0));
  let lastBetas = active.map(() => 0);
  let lastCovarianceWeights: StrategyExpertWeight[] = [];

  for (let dayIndex = startIndex + 1; dayIndex <= endIndex; dayIndex++) {
    const currentDate = allDates[dayIndex];
    const previousDate = allDates[dayIndex - 1];
    const isRebalance = dayIndex === startIndex + 1 || strategyRebalanceBucket(currentDate, config.frequency) !== strategyRebalanceBucket(previousDate, config.frequency);
    let costRate = 0;

    if (isRebalance) {
      const estimationEnd = dayIndex - 1;
      const estimationStart = Math.max(0, estimationEnd - lookback);
      const estimationReturns = assetReturns.map((series) => series.slice(estimationStart, estimationEnd));
      const marketEstimationReturns = benchmarkDailyReturns.slice(estimationStart, estimationEnd);
      if(combinedIewmaPredictor){
        const prediction = combinedIewmaPredictor(estimationEnd - 1);
        lastCovariance = prediction.covarianceMatrix;
        lastCovarianceWeights = prediction.weights;
        lastBetas = estimationReturns.map((series) => covariance(series, marketEstimationReturns) / Math.max(variance(marketEstimationReturns), 1e-12));
      }else{
        // Refit through the prior close, without reading the session being traded.
        let prediction:CovarianceForecastAnalytics;
        try{prediction=defaultRiskForecast(payload,active,previousDate);}catch{return null;}
        if(prediction.asOf!==previousDate||prediction.tickers.length!==active.length||!prediction.marketBetas)return null;
        lastCovariance=prediction.covarianceMatrix;
        lastBetas=prediction.marketBetas;
      }
      // Uncovered positions retain their dollar value as the simulated NAV changes.
      const fixedWeight = fixedValue / curve.at(-1)!;
      const allocation = solveConstrainedRiskAllocation({
        capitalLimit:1-fixedWeight,
        covarianceMatrix: lastCovariance,
        betas: lastBetas,
        riskBudgets,
        targetVolatility: config.targetVolatility,
        targetBeta: config.targetBeta,
        maxPosition: config.maxPosition,
      });
      const targetWeights = allocation.weights;
      const currentCash = 1 - currentWeights.reduce((sum, weight) => sum + weight, 0);
      const targetCash = 1 - targetWeights.reduce((sum, weight) => sum + weight, 0);
      const turnover = .5 * (targetWeights.reduce((sum, weight, index) => sum + Math.abs(weight - currentWeights[index]), 0) + Math.abs(targetCash - currentCash));
      costRate = turnover * transactionCostBps / 10000;
      totalTurnover += turnover;
      transactionCosts += total * curve.at(-1)! * costRate;
      currentWeights = targetWeights;
      const estimatedVolatility = strategyPortfolioVolatility(currentWeights, lastCovariance);
      const beta = currentWeights.reduce((sum, weight, index) => sum + weight * lastBetas[index], 0);
      const largestIndex = currentWeights.reduce((best, weight, index) => weight > currentWeights[best] ? index : best, 0);
      rebalances.push({
        date: currentDate,
        estimatedVolatility,
        beta,
        investedWeight: currentWeights.reduce((sum, weight) => sum + weight, 0),
        fixedWeight,
        cashWeight: targetCash - fixedWeight,
        turnover,
        cost: total * curve.at(-1)! * costRate,
        largestPosition: active[largestIndex].ticker,
        largestWeight: currentWeights[largestIndex],
        weights: active.map((holding, index) => ({ ticker: holding.ticker, weight: currentWeights[index], riskBudget: allocation.riskBudgets[index], riskContribution: allocation.riskContributions[index] })).sort((first, second) => second.weight - first.weight),
        covarianceWeights: lastCovarianceWeights,
        bindingConstraints: allocation.bindingConstraints,
      });
    }

    const dayReturns = assetReturns.map((series) => series[dayIndex - 1]);
    const cashWeight = 1 - currentWeights.reduce((sum, weight) => sum + weight, 0);
    const grossReturn = currentWeights.reduce((sum, weight, index) => sum + weight * dayReturns[index], 0);
    const strategyReturn = grossReturn - costRate;
    const marketReturn = benchmarkDailyReturns[dayIndex - 1];
    dailyStrategyReturns.push(strategyReturn);
    dailyBenchmarkReturns.push(marketReturn);
    curve.push(curve.at(-1)! * (1 + strategyReturn));
    benchmarkCurve.push(benchmarkCurve.at(-1)! * (1 + marketReturn));
    staticCurve.push(baseWeights.reduce((sum, weight, index) => sum + weight * prices[index][dayIndex] / prices[index][startIndex], 0) + (1 - baseWeights.reduce((sum, weight) => sum + weight, 0)));

    const estimatedVolatility = strategyPortfolioVolatility(currentWeights, lastCovariance);
    const beta = currentWeights.reduce((sum, weight, index) => sum + weight * lastBetas[index], 0);
    exposures.push({ date: currentDate, estimatedVolatility, beta, investedWeight: 1 - cashWeight });

    const grossWealth = Math.max(1 + grossReturn, 1e-8);
    currentWeights = currentWeights.map((weight, index) => weight * (1 + dayReturns[index]) / grossWealth);
  }

  const annualVolatility = Math.sqrt(variance(dailyStrategyReturns) * 252);
  const realizedBeta = covariance(dailyStrategyReturns, dailyBenchmarkReturns) / Math.max(variance(dailyBenchmarkReturns), 1e-12);
  const staticDailyReturns = returns(staticCurve);
  const finalWeights = active.map((holding, index) => ({ ticker: holding.ticker, weight: currentWeights[index] })).sort((first, second) => second.weight - first.weight);
  const covarianceExpertWeights = (rebalances[0]?.covarianceWeights ?? []).map((expert, expertIndex) => ({
    label: expert.label,
    weight: mean(rebalances.map((rebalance) => rebalance.covarianceWeights[expertIndex]?.weight ?? 0)),
  }));
  const finalFixedWeight = fixedValue / curve.at(-1)!;
  const averageEstimatedVolatility = mean(exposures.map((point) => point.estimatedVolatility));
  return {
    dates,
    curve,
    staticCurve,
    benchmarkCurve,
    dailyReturns: dailyStrategyReturns,
    benchmarkReturns: dailyBenchmarkReturns,
    totalReturn: curve.at(-1)! - 1,
    staticReturn: staticCurve.at(-1)! - 1,
    benchmarkReturn: benchmarkCurve.at(-1)! - 1,
    annualVolatility,
    beta: realizedBeta,
    sharpeRatio: historicalSharpe(dates, dailyStrategyReturns, payload),
    staticSharpeRatio: historicalSharpe(dates, staticDailyReturns, payload),
    benchmarkSharpeRatio: historicalSharpe(dates, dailyBenchmarkReturns, payload),
    maxDrawdown: maxDrawdown(curve),
    totalTurnover,
    transactionCosts,
    averageInvestedWeight: mean(exposures.map((point) => point.investedWeight)),
    averageEstimatedVolatility,
    averageEstimatedBeta: mean(exposures.map((point) => point.beta)),
    startDate: dates[0],
    endDate: dates.at(-1)!,
    rebalances,
    exposures,
    finalWeights,
    finalFixedWeight,
    finalCashWeight: 1 - finalWeights.reduce((sum, item) => sum + item.weight, 0) - finalFixedWeight,
    covarianceModel,
    covarianceModelLabel: useFactors?defaultRiskEstimator:"Combined multiple IEWMA",
    covarianceExpertWeights,
    volatilityCalibrationGap: annualVolatility - averageEstimatedVolatility,
    assumptions: { lookback, transactionCostBps, longOnly: true, pointInTime: true, covarianceModel, covarianceCombinationWindow: useFactors?0:cmIewmaWindow, covarianceWarmup, riskAllocationRule: "Constrained risk allocation", targetInterpretation: "Ceilings" },
  };
}

export function buildFactorModel(payload: MarketPayload, analytics: PortfolioAnalytics, total: number): FactorModelAnalytics | null {
  if(payload.academicFactors)return academicAttribution(payload,analytics,total)?.model??null;
  const dateSet = new Set(analytics.dates);
  const factorSeries = factorDefs.map((factor) => {
    const longMap = new Map(payload.series[factor.long]?.points.filter((point) => dateSet.has(point.date)).map((point) => [point.date, point.close]) ?? []);
    const shortMap = factor.short ? new Map(payload.series[factor.short]?.points.filter((point) => dateSet.has(point.date)).map((point) => [point.date, point.close]) ?? []) : null;
    const longPrices = analytics.dates.map((date) => longMap.get(date)).filter((value): value is number => Number.isFinite(value));
    const longReturns = returns(longPrices);
    if (!shortMap) return longReturns;
    const shortPrices = analytics.dates.map((date) => shortMap.get(date)).filter((value): value is number => Number.isFinite(value));
    const shortReturns = returns(shortPrices);
    const n = Math.min(longReturns.length, shortReturns.length);
    return longReturns.slice(-n).map((value, i) => value - shortReturns.slice(-n)[i]);
  });
  if (factorSeries.some((series) => series.length !== analytics.dailyReturns.length)) return null;

  const fit = fitHierarchicalFactorModel(analytics.dailyReturns, factorSeries);
  const portfolioVariance = Math.max(variance(analytics.dailyReturns), 1e-12);
  const beginningWealth = analytics.curve.slice(0, -1);

  const factors = factorDefs.map((factor, factorIndex) => {
    const stageIndex = fit.stageIndices.findIndex((stage) => stage.includes(factorIndex));
    const predictorIndex = fit.stageIndices[stageIndex].indexOf(factorIndex);
    const exposure = fit.stages[stageIndex].coefficients[predictorIndex + 1] ?? 0;
    const series = fit.attributionSeries[factorIndex];
    const riskShare = exposure * covariance(series, analytics.dailyReturns) / portfolioVariance;
    const linkedReturn = series.reduce((sum, dailyReturn, row) => sum + beginningWealth[row] * exposure * dailyReturn, 0);
    return { name: factor.name, group: factor.group, exposure, riskShare, annualRisk: total * analytics.annualVolatility * riskShare, returnAttribution: total * linkedReturn };
  });

  const systematicAttribution = factors.reduce((sum, factor) => sum + factor.returnAttribution, 0);
  const idiosyncraticAttribution = total * analytics.totalReturn - systematicAttribution;
  const rSquared = Math.max(0, Math.min(1, 1 - variance(fit.residuals) / portfolioVariance));
  const layers: FactorLayerAnalytics[] = [
    { name: "Market", riskShare: factors.filter((factor) => factor.group === "Core").reduce((sum, factor) => sum + factor.riskShare, 0), returnAttribution: factors.filter((factor) => factor.group === "Core").reduce((sum, factor) => sum + factor.returnAttribution, 0) },
    { name: "Style", riskShare: factors.filter((factor) => factor.group === "Style").reduce((sum, factor) => sum + factor.riskShare, 0), returnAttribution: factors.filter((factor) => factor.group === "Style").reduce((sum, factor) => sum + factor.returnAttribution, 0) },
    { name: "Sector", riskShare: factors.filter((factor) => factor.group === "Sector").reduce((sum, factor) => sum + factor.riskShare, 0), returnAttribution: factors.filter((factor) => factor.group === "Sector").reduce((sum, factor) => sum + factor.returnAttribution, 0) },
    { name: "Idiosyncratic", riskShare: 1 - rSquared, returnAttribution: idiosyncraticAttribution },
  ];
  const systematicReturn = systematicAttribution / total;
  const idiosyncraticReturn = idiosyncraticAttribution / total;
  return {
    factors,
    layers,
    rSquared,
    systematicReturn,
    idiosyncraticReturn,
    systematicAttribution,
    idiosyncraticAttribution,
    reconciliationDifference: total * analytics.totalReturn - systematicAttribution - idiosyncraticAttribution,
    diagnostics: {
      specification: "Market first; style proxies residualized to Market; sector proxies residualized to Market and Style. Factors within each block remain jointly estimated.",
      correlations: strongestFactorCorrelations(factorSeries),
    },
  };
}

export function buildFactors(payload: MarketPayload, analytics: PortfolioAnalytics, total: number): FactorAnalytics[] {
  return buildFactorModel(payload, analytics, total)?.factors ?? [];
}

function buildDecomposition(payload: MarketPayload, dates: string[], targetReturns: number[], curve: number[]): SecurityDecomposition | null {
  const requiredSymbols = new Set(factorDefs.flatMap((factor) => [factor.long, factor.short].filter((symbol): symbol is string => Boolean(symbol))));
  const symbolMaps = new Map([...requiredSymbols].map((symbol) => [symbol, new Map(payload.series[symbol]?.points.map((point) => [point.date, point.close]) ?? [])]));
  if (dates.length < 40 || !dates.every((date) => [...requiredSymbols].every((symbol) => symbolMaps.get(symbol)?.has(date)))) return null;
  const factorSeries = factorDefs.map((factor) => {
    const longReturns = returns(dates.map((date) => symbolMaps.get(factor.long)!.get(date)!));
    if (!factor.short) return longReturns;
    const shortReturns = returns(dates.map((date) => symbolMaps.get(factor.short!)!.get(date)!));
    return longReturns.map((value, index) => value - shortReturns[index]);
  });
  const fit = fitHierarchicalFactorModel(targetReturns, factorSeries);
  const exposures = factorDefs.map(() => 0);
  fit.stages.forEach((stage, stageIndex) => stage.predictors.forEach((_, predictorIndex) => {
    exposures[fit.stageIndices[stageIndex][predictorIndex]] = stage.coefficients[predictorIndex + 1] ?? 0;
  }));
  const dailyFactors = factorDefs.map((_, factorIndex) => targetReturns.map((_, row) => exposures[factorIndex] * fit.attributionSeries[factorIndex][row]));
  const dailyMarket = targetReturns.map((_, row) => dailyFactors.filter((_, index) => factorDefs[index].group === "Core").reduce((sum, series) => sum + series[row], 0));
  const dailyStyle = targetReturns.map((_, row) => dailyFactors.filter((_, index) => factorDefs[index].group === "Style").reduce((sum, series) => sum + series[row], 0));
  const dailySector = targetReturns.map((_, row) => dailyFactors.filter((_, index) => factorDefs[index].group === "Sector").reduce((sum, series) => sum + series[row], 0));
  const dailyIdiosyncratic = targetReturns.map((value, row) => value - dailyFactors.reduce((sum, series) => sum + series[row], 0));
  const beginningWealth = curve.slice(0, -1);
  const linkedCumulative = (series: number[]) => {
    let running = 0;
    return series.map((value, row) => running += beginningWealth[row] * value);
  };
  const market = linkedCumulative(dailyMarket);
  const style = linkedCumulative(dailyStyle);
  const sector = linkedCumulative(dailySector);
  const factorContributions = dailyFactors.map(linkedCumulative);
  const idiosyncratic = linkedCumulative(dailyIdiosyncratic);
  const systematic = market.map((value, row) => value + style[row] + sector[row]);
  return {
    dates: dates.slice(1),
    observed: curve.slice(1).map((value) => value - 1),
    systematic,
    factors: factorDefs.map((factor, index) => ({ name: factor.name, group: factor.group, values: factorContributions[index] })),
    market,
    style,
    sector,
    idiosyncratic,
  };
}

export function buildPortfolioDecomposition(payload: MarketPayload, analytics: PortfolioAnalytics) {
  if(payload.academicFactors)return academicAttribution(payload,analytics,1)?.decomposition??null;
  return buildDecomposition(payload, analytics.dates, analytics.dailyReturns, analytics.curve);
}

export function averagePairwiseCorrelation(payload: MarketPayload, holdings: AnalyticsHolding[], startDate: string, endDate: string): EventCorrelationAnalytics {
  const active = holdings.filter((holding) => holding.ticker !== "CASH" && payload.series[holding.ticker]);
  if (active.length < 2) return { averageCorrelation: 0, pairCount: 0 };
  const maps = active.map((holding) => new Map(trimSeries(payload.series[holding.ticker], startDate, endDate).map((point) => [point.date, point.close])));
  const dates = [...maps[0].keys()].filter((date) => maps.every((map) => map.has(date))).sort();
  if (dates.length < 3) return { averageCorrelation: 0, pairCount: 0 };
  const series = maps.map((map) => returns(dates.map((date) => map.get(date)!)));
  const correlations: number[] = [];
  for (let i = 0; i < series.length; i++) for (let j = i + 1; j < series.length; j++) correlations.push(correlation(series[i], series[j]));
  return { averageCorrelation: mean(correlations), pairCount: correlations.length, startDate: dates[0], endDate: dates.at(-1) };
}

export function rollingAveragePairwiseCorrelation(payload: MarketPayload, holdings: AnalyticsHolding[], startDate: string, endDate: string, window = 20): RollingCorrelationPoint[] {
  const active = holdings.filter((holding) => holding.ticker !== "CASH" && payload.series[holding.ticker]);
  if (active.length < 2) return [];
  const maps = active.map((holding) => new Map(trimSeries(payload.series[holding.ticker], startDate, endDate).map((point) => [point.date, point.close])));
  const dates = [...maps[0].keys()].filter((date) => maps.every((map) => map.has(date))).sort();
  const assetReturns = maps.map((map) => returns(dates.map((date) => map.get(date)!)));
  if (assetReturns[0]?.length < window) return [];
  return Array.from({ length: assetReturns[0].length - window + 1 }, (_, offset) => {
    // Center each window once. Every pair in this view uses the same dates.
    const windows = assetReturns.map(series => {
      const sample = series.slice(offset, offset + window);
      const average = mean(sample);
      const centered = sample.map(value => value - average);
      return { centered, variance: variance(sample) };
    });
    let total = 0, pairs = 0;
    for (let i = 0; i < windows.length; i++) {
      const a = windows[i];
      for (let j = i + 1; j < windows.length; j++) {
        const b = windows[j];
        let cross = 0;
        for (let k = 0; k < window; k++) cross += a.centered[k] * b.centered[k];
        total += (cross / Math.max(window - 1, 1)) / Math.sqrt(Math.max(a.variance * b.variance, 1e-24));
        pairs++;
      }
    }
    return { date: dates[offset + window], correlation: total / pairs };
  });
}

function pairReturns(payload: MarketPayload, tickerA: string, tickerB: string, startDate: string, endDate: string) {
  const first = payload.series[tickerA];
  const second = payload.series[tickerB];
  if (!first || !second) return null;
  const firstMap = new Map(trimSeries(first, startDate, endDate).map((point) => [point.date, point.close]));
  const secondMap = new Map(trimSeries(second, startDate, endDate).map((point) => [point.date, point.close]));
  const dates = [...firstMap.keys()].filter((date) => secondMap.has(date)).sort();
  if (dates.length < 3) return null;
  return { dates, first: returns(dates.map((date) => firstMap.get(date)!)), second: returns(dates.map((date) => secondMap.get(date)!)) };
}

export function pairwiseCorrelationAnalysis(payload: MarketPayload, holdings: AnalyticsHolding[], beforeStart: string, beforeEnd: string, startDate: string, endDate: string): PairwiseCorrelationDetail[] {
  const tickers = holdings.filter((holding) => holding.ticker !== "CASH" && payload.series[holding.ticker]).map((holding) => holding.ticker);
  const pairs: PairwiseCorrelationDetail[] = [];
  for (let i = 0; i < tickers.length; i++) for (let j = i + 1; j < tickers.length; j++) {
    const before = pairReturns(payload, tickers[i], tickers[j], beforeStart, beforeEnd);
    const current = pairReturns(payload, tickers[i], tickers[j], startDate, endDate);
    if (!current) continue;
    const prior = before ? correlation(before.first, before.second) : null;
    const selected = correlation(current.first, current.second);
    pairs.push({ key: `${tickers[i]}|${tickers[j]}`, tickerA: tickers[i], tickerB: tickers[j], before: prior, selected, change: prior===null ? null : selected - prior });
  }
  return pairs;
}

export function rollingPairwiseCorrelation(payload: MarketPayload, tickerA: string, tickerB: string, startDate: string, endDate: string, window = 20): RollingCorrelationPoint[] {
  const aligned = pairReturns(payload, tickerA, tickerB, startDate, endDate);
  if (!aligned || aligned.first.length < window) return [];
  return Array.from({ length: aligned.first.length - window + 1 }, (_, offset) => ({
    date: aligned.dates[offset + window],
    correlation: correlation(aligned.first.slice(offset, offset + window), aligned.second.slice(offset, offset + window)),
  }));
}

export function buildSecurityDrilldown(payload: MarketPayload, analytics: PortfolioAnalytics, ticker: string): SecurityDrilldownAnalytics | null {
  if(payload.academicFactors)return academicSecurity(payload,analytics,ticker);
  const security = payload.series[ticker];
  const benchmark = payload.series.SPY;
  if (!security || !benchmark) return null;

  const securityMap = new Map(security.points.map((point) => [point.date, point.close]));
  const benchmarkMap = new Map(benchmark.points.map((point) => [point.date, point.close]));
  const requiredSymbols = new Set(factorDefs.flatMap((factor) => [factor.long, factor.short].filter((symbol): symbol is string => Boolean(symbol))));
  const symbolMaps = new Map([...requiredSymbols].map((symbol) => [symbol, new Map(payload.series[symbol]?.points.map((point) => [point.date, point.close]) ?? [])]));
  const dates = analytics.dates.filter((date) => securityMap.has(date) && benchmarkMap.has(date) && [...requiredSymbols].every((symbol) => symbolMaps.get(symbol)?.has(date)));
  if (dates.length < 40) return null;

  const prices = dates.map((date) => securityMap.get(date)!);
  const benchmarkPrices = dates.map((date) => benchmarkMap.get(date)!);
  const curve = prices.map((price) => price / prices[0]);
  const benchmarkCurve = benchmarkPrices.map((price) => price / benchmarkPrices[0]);
  const securityReturns = returns(prices);
  const benchmarkReturns = returns(benchmarkPrices);
  const factorSeries = factorDefs.map((factor) => {
    const longReturns = returns(dates.map((date) => symbolMaps.get(factor.long)!.get(date)!));
    if (!factor.short) return longReturns;
    const shortReturns = returns(dates.map((date) => symbolMaps.get(factor.short!)!.get(date)!));
    return longReturns.map((value, index) => value - shortReturns[index]);
  });
  const fit = fitHierarchicalFactorModel(securityReturns, factorSeries);
  const exposures = factorDefs.map(() => 0);
  fit.stages.forEach((stage, stageIndex) => stage.predictors.forEach((_, predictorIndex) => {
    exposures[fit.stageIndices[stageIndex][predictorIndex]] = stage.coefficients[predictorIndex + 1] ?? 0;
  }));
  const dailyFactors = factorDefs.map((_, factorIndex) => securityReturns.map((_, row) => exposures[factorIndex] * fit.attributionSeries[factorIndex][row]));
  const dailyMarket = securityReturns.map((_, row) => dailyFactors.filter((_, index) => factorDefs[index].group === "Core").reduce((sum, series) => sum + series[row], 0));
  const dailyStyle = securityReturns.map((_, row) => dailyFactors.filter((_, index) => factorDefs[index].group === "Style").reduce((sum, series) => sum + series[row], 0));
  const dailySector = securityReturns.map((_, row) => dailyFactors.filter((_, index) => factorDefs[index].group === "Sector").reduce((sum, series) => sum + series[row], 0));
  const dailyIdiosyncratic = securityReturns.map((value, row) => value - dailyFactors.reduce((sum, series) => sum + series[row], 0));
  const beginningWealth = curve.slice(0, -1);
  const linkedCumulative = (series: number[]) => {
    let running = 0;
    return series.map((value, row) => running += beginningWealth[row] * value);
  };
  const market = linkedCumulative(dailyMarket);
  const style = linkedCumulative(dailyStyle);
  const sector = linkedCumulative(dailySector);
  const factorContributions = dailyFactors.map(linkedCumulative);
  const idiosyncratic = linkedCumulative(dailyIdiosyncratic);
  const systematic = market.map((value, row) => value + style[row] + sector[row]);
  const observed = curve.slice(1).map((value) => value - 1);
  const totalReturn = curve.at(-1)! - 1;
  const systematicReturn = systematic.at(-1) ?? 0;
  const portfolioReturns = analytics.dailyReturns.slice(-securityReturns.length);
  const explained = 1 - variance(fit.residuals) / Math.max(variance(securityReturns), 1e-12);

  return {
    ticker,
    dates,
    curve,
    benchmarkCurve,
    totalReturn,
    benchmarkReturn: benchmarkCurve.at(-1)! - 1,
    annualVolatility: Math.sqrt(variance(securityReturns) * 252),
    beta: covariance(securityReturns, benchmarkReturns) / Math.max(variance(benchmarkReturns), 1e-12),
    maxDrawdown: maxDrawdown(curve),
    correlationWithPortfolio: correlation(securityReturns, portfolioReturns),
    rSquared: Math.max(0, Math.min(1, explained)),
    systematicReturn,
    idiosyncraticReturn: totalReturn - systematicReturn,
    factorExposures: factorDefs.map((factor, index) => ({ name: factor.name, exposure: exposures[index] })),
    decomposition: { dates: dates.slice(1), observed, systematic, factors: factorDefs.map((factor, index) => ({ name: factor.name, group: factor.group, values: factorContributions[index] })), market, style, sector, idiosyncratic },
  };
}

export function historicalReplay(payload: MarketPayload, holdings: AnalyticsHolding[], start: string, end: string) {
  const total = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const impacts = holdings.filter((holding) => holding.ticker !== "CASH" && payload.series[holding.ticker]).map((holding) => {
    const points = payload.series[holding.ticker].points.filter((point) => point.date >= start && point.date <= end);
    const realizedReturn = points.length > 1 ? points.at(-1)!.close / points[0].close - 1 : 0;
    return { ticker: holding.ticker, impact: holding.value * realizedReturn, return: realizedReturn };
  }).sort((a, b) => a.impact - b.impact);
  const impact = impacts.reduce((sum, item) => sum + item.impact, 0);
  return { impact, return: impact / total, positions: impacts };
}
