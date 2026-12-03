"use client";

import {academicRisk,withPublishedFactors} from '@/lib/academic-factors';
import {defaultForecastOptions} from '@/lib/forecast-horizon';
import SecurityChartOverlays from "./security-holding-chart";
import {securityHoldingHistory, securityPortfolioDecomposition, alignSecurityOverlay, type SecurityHoldingHistory} from "@/lib/security-holding-history";
import CompactRiskSummary from './compact-risk-summary';
import type {ReactNode} from 'react';
import ScenarioWorkspace from "./scenario-workspace";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import StatisticalModel from "./statistical-model";
import AboutMethodology from "./about-methodology";
import { parseForecastBook, parseHoldingsBundle, parsePrices, withUploadedPrices, type ForecastBook, type UploadedPrices, type CsvKind } from "@/lib/portfolio-imports";
import { priceUniverse, normalizeYahooSymbol } from "@/lib/market-data-request";
import CsvUploadDialog from "./csv-upload-dialog";
import diversificationSeed from "@/lib/diversification-roster.json";
import {diversificationName,diversificationThrough,researchPortfolio,type ResearchAccount} from "@/lib/diversification-portfolio";
import {aiPortfolioSeed, AI_PORTFOLIO_DATE} from "@/lib/ai-portfolio";
import CovarianceForecastView from "./covariance-forecast";
import { PublishedFundContext, PublishedFundHoldings } from "./published-fund";
import PublishedDowPortfolio from "./published-dow";
import ExamplePortfolio from "./example-portfolio";
import { downloadHoldings } from "./export-holdings";
import type {StatisticalMetadata} from "@/lib/statistical-public";
import {buildCoverageOverview} from "@/lib/portfolio-overview";
import PortfolioHoldings from "./portfolio-holdings";
import type { ConstructionSnapshot } from "@/lib/portfolio-construction";
import PortfolioOptimizer from "./portfolio-optimizer";
import HedgeSupport from "./hedge-support";
import type {RiskEstimator} from "@/lib/shrinkage-risk";
import StrategyWorkspace, { type StrategySettings, type StrategyWorkspaceProps } from "./strategy-workspace";
import HistoryTestComparison from "./history-test-comparison";
import {historyRunStorage,readHindsightRuns,type HindsightRun} from "@/lib/hindsight-runs";
import PortfolioComparisonWorkspace, {type ComparisonView} from "./portfolio-comparison";
import FactorExposureChart from "./factor-exposure-chart";
import { buildExamplePortfolio, exampleHoldingsSnapshot } from "@/lib/example-portfolio";
import { publishedMarketNeutralFund } from "@/lib/published-fund";
import { averagePairwiseCorrelation, buildAnalytics, buildCovarianceForecast, buildFactorModel, buildPortfolioDecomposition, buildRiskTargetSnapshot, buildRiskTargetStrategy, buildSecurityDrilldown,  pairwiseCorrelationAnalysis, rollingAveragePairwiseCorrelation, rollingPairwiseCorrelation, type CovarianceForecastAnalytics, type FactorAnalytics, type FactorModelAnalytics, type MarketPayload, type PairwiseCorrelationDetail, type PortfolioAnalytics, type RiskTargetSnapshot, type RollingCorrelationPoint, type SecurityDrilldownAnalytics, type StrategyBacktestAnalytics, type StrategyRebalanceFrequency } from "@/lib/analytics";

type Holding = { ticker: string; name: string; sector: string; value: number; beta: number; vol: number; risk: number };
type View = "Hedge Support" | "Overview" | "Compare" | "Optimizer" | "Strategy Analysis" | "Risk Analysis" | "Security Analysis" | "Performance" | "Scenario Lab" | "Methodology" | "Project Brief";
type DemoKey = "diversification" | "ai" | "equity" | "published-market-neutral" | "published-dow" | "example";

const equitySeed: Holding[] = [
  { ticker: "AAPL", name: "Apple", sector: "Technology", value: 40000, beta: 1.14, vol: 24.8, risk: 4.0 },
  { ticker: "MSFT", name: "Microsoft", sector: "Technology", value: 40000, beta: 1.06, vol: 22.1, risk: 4.0 },
  { ticker: "GOOGL", name: "Alphabet", sector: "Communication Services", value: 40000, beta: 1.02, vol: 25.0, risk: 4.0 },
  { ticker: "META", name: "Meta Platforms", sector: "Communication Services", value: 40000, beta: 1.18, vol: 30.0, risk: 4.0 },
  { ticker: "JPM", name: "JPMorgan Chase", sector: "Financials", value: 40000, beta: 1.09, vol: 20.7, risk: 4.0 },
  { ticker: "BRK.B", name: "Berkshire Hathaway", sector: "Financials", value: 40000, beta: 0.87, vol: 15.9, risk: 4.0 },
  { ticker: "JNJ", name: "Johnson & Johnson", sector: "Healthcare", value: 40000, beta: 0.62, vol: 17.2, risk: 4.0 },
  { ticker: "ABBV", name: "AbbVie", sector: "Healthcare", value: 40000, beta: 0.68, vol: 19.3, risk: 4.0 },
  { ticker: "UNH", name: "UnitedHealth", sector: "Healthcare", value: 40000, beta: 0.72, vol: 25.0, risk: 4.0 },
  { ticker: "LLY", name: "Eli Lilly", sector: "Healthcare", value: 40000, beta: 0.55, vol: 27.0, risk: 4.0 },
  { ticker: "PFE", name: "Pfizer", sector: "Healthcare", value: 40000, beta: 0.58, vol: 22.0, risk: 4.0 },
  { ticker: "PG", name: "Procter & Gamble", sector: "Consumer Staples", value: 40000, beta: 0.55, vol: 15.4, risk: 4.0 },
  { ticker: "WMT", name: "Walmart", sector: "Consumer Staples", value: 40000, beta: 0.54, vol: 18.1, risk: 4.0 },
  { ticker: "COST", name: "Costco", sector: "Consumer Staples", value: 40000, beta: 0.83, vol: 19.4, risk: 4.0 },
  { ticker: "KO", name: "Coca-Cola", sector: "Consumer Staples", value: 40000, beta: 0.58, vol: 15.5, risk: 4.0 },
  { ticker: "PEP", name: "PepsiCo", sector: "Consumer Staples", value: 40000, beta: 0.54, vol: 17.0, risk: 4.0 },
  { ticker: "XOM", name: "Exxon Mobil", sector: "Energy", value: 40000, beta: 0.88, vol: 23.4, risk: 4.0 },
  { ticker: "CVX", name: "Chevron", sector: "Energy", value: 40000, beta: 0.84, vol: 21.1, risk: 4.0 },
  { ticker: "CAT", name: "Caterpillar", sector: "Industrials", value: 40000, beta: 1.11, vol: 26.3, risk: 4.0 },
  { ticker: "HON", name: "Honeywell", sector: "Industrials", value: 40000, beta: 0.86, vol: 20.4, risk: 4.0 },
  { ticker: "NEE", name: "NextEra Energy", sector: "Utilities", value: 40000, beta: 0.58, vol: 22.0, risk: 4.0 },
  { ticker: "DUK", name: "Duke Energy", sector: "Utilities", value: 40000, beta: 0.42, vol: 16.9, risk: 4.0 },
  { ticker: "SO", name: "Southern Company", sector: "Utilities", value: 40000, beta: 0.48, vol: 17.5, risk: 4.0 },
  { ticker: "MCD", name: "McDonald’s", sector: "Consumer Discretionary", value: 40000, beta: 0.63, vol: 18.5, risk: 4.0 },
  { ticker: "CASH", name: "Cash", sector: "Cash", value: 40000, beta: 0, vol: 0, risk: 0 },
];

const publishedMarketNeutralSeed: Holding[] = [{ ticker: publishedMarketNeutralFund.ticker, name: publishedMarketNeutralFund.name, sector: "Global market-neutral fund", value: 1000000, beta: 0, vol: 0, risk: 100 }];
const publishedDowSeed: Holding[] = [{ ticker: "CASH", name: "Starting paper value", sector: "Cash", value: 1000000, beta: 0, vol: 0, risk: 0 }];

const stockCatalog = [
  ["AAPL","Apple","Technology"],["MSFT","Microsoft","Technology"],["NVDA","NVIDIA","Technology"],["AMZN","Amazon","Consumer"],["GOOGL","Alphabet","Technology"],["META","Meta Platforms","Technology"],["TSLA","Tesla","Consumer"],["AVGO","Broadcom","Technology"],["AMD","Advanced Micro Devices","Technology"],["CRM","Salesforce","Technology"],["ORCL","Oracle","Technology"],["NFLX","Netflix","Communication Services"],["JPM","JPMorgan Chase","Financials"],["BAC","Bank of America","Financials"],["GS","Goldman Sachs","Financials"],["BRK.B","Berkshire Hathaway","Financials"],["XOM","Exxon Mobil","Energy"],["CVX","Chevron","Energy"],["COP","ConocoPhillips","Energy"],["UNH","UnitedHealth","Healthcare"],["LLY","Eli Lilly","Healthcare"],["JNJ","Johnson & Johnson","Healthcare"],["ABBV","AbbVie","Healthcare"],["PFE","Pfizer","Healthcare"],["CAT","Caterpillar","Industrials"],["HON","Honeywell","Industrials"],["GE","GE Aerospace","Industrials"],["BA","Boeing","Industrials"],["COST","Costco","Consumer Staples"],["WMT","Walmart","Consumer Staples"],["HD","Home Depot","Consumer"],["KO","Coca-Cola","Consumer Staples"],["PEP","PepsiCo","Consumer Staples"],["PG","Procter & Gamble","Consumer Staples"],["NEE","NextEra Energy","Utilities"],["DUK","Duke Energy","Utilities"],["SO","Southern Company","Utilities"],["DIS","Walt Disney","Communication Services"],["MCD","McDonald’s","Consumer"],
] as const;

const exampleUniverse = stockCatalog.map(item=>item[0]);
const exampleSectors: Record<string,string> = Object.fromEntries(stockCatalog.map(([ticker,,sector])=>[ticker,ticker==="GOOGL"||ticker==="META"?"Communication Services":sector==="Consumer"?"Consumer Discretionary":sector]));
const exampleSeed: Holding[] = [...stockCatalog.map(([ticker,name,sector])=>({ticker,name,sector,value:0,beta:0,vol:0,risk:0})),...publishedDowSeed];

const overviewStockNames: Record<string, string> = Object.fromEntries([...exampleSeed, ...diversificationSeed].map(h=>[h.ticker,h.name]));

const allocationPalette = ["#25d2c6", "#6d5dfc", "#ec9b56", "#6dbb68", "#e4cf6c", "#6f7d91", "#e06c9f", "#3b82f6", "#a3e635", "#f97316"];

function money(n: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n); }
function pp(n: number) { return `${n >= 0 ? "+" : ""}${n.toFixed(1)} pp`; }
function pct(n: number) { return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`; }
function signedMoney(n: number) { return `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`; }

function Icon({ name }: { name: string }) {
  const glyphs: Record<string, string> = { grid: "⊞", compare: "⇄", strategy: "◇", factor: "⌁", position: "≡", security: "◎", performance: "⌁", event: "◫", scenario: "◒", method: "i", brief: "↗", upload: "↑", reset: "↺", plus: "+" };
  return <span className="icon" aria-hidden="true">{glyphs[name] || "•"}</span>;
}

function PerformanceChart({ portfolio, benchmark, tertiary, dates, startDate, endDate, large = false, primaryLabel = "Current portfolio", secondaryLabel = "S&P 500", tertiaryLabel = "Market reference", definition = "Growth of $1 invested at the start of the period. Current dollar allocations are held buy-and-hold; cash earns 0%." }: { portfolio: number[]; benchmark: number[]; tertiary?: number[]; dates?: string[]; startDate: string; endDate: string; large?: boolean; primaryLabel?: string; secondaryLabel?: string; tertiaryLabel?: string; definition?: string }) {
  const length = Math.min(portfolio.length, benchmark.length || Infinity, tertiary?.length ?? Number.POSITIVE_INFINITY, dates?.length ?? Number.POSITIVE_INFINITY);
  const [chartMode,setChartMode]=useState<"return"|"drawdown">("return");
  const [hoverIndex,setHoverIndex]=useState<number|null>(null);
  const [hidden,setHidden]=useState<string[]>([]);
  const visible=(key:string)=>!hidden.includes(key)&&(key!=="benchmark"||benchmark.length>0);
  const toggle=(key:string)=>setHidden(old=>old.includes(key)?old.filter(k=>k!==key):[...old,key]);
  const toDrawdown=(values:number[])=>{let peak=values[0]??1;return values.map(v=>{peak=Math.max(peak,v);return v/peak;});};
  const primary=chartMode==="return"?portfolio:toDrawdown(portfolio),secondary=chartMode==="return"?benchmark:toDrawdown(benchmark),third=tertiary?(chartMode==="return"?tertiary:toDrawdown(tertiary)):undefined;
  const inspected=Math.min(length-1,Math.max(0,hoverIndex??length-1));
  const step = Math.max(1, 1);
  const indexes = Array.from({ length }, (_, index) => index).filter((index) => index % step === 0 || index === length - 1);
  const sampledPortfolio = indexes.map((index) => primary[index]);
  const sampledBenchmark = indexes.map((index) => secondary[index]);
  const sampledTertiary = third ? indexes.map((index) => third[index]) : [];
  const rawMin = Math.min(...(visible("portfolio")?sampledPortfolio:[]), ...(visible("benchmark")?sampledBenchmark:[]), ...(visible("tertiary")?sampledTertiary:[]), 1);
  const rawMax = Math.max(...(visible("portfolio")?sampledPortfolio:[]), ...(visible("benchmark")?sampledBenchmark:[]), ...(visible("tertiary")?sampledTertiary:[]), 1);
  const padding = Math.max((rawMax - rawMin) * .08, .02);
  const min = rawMin - padding;
  const max = rawMax + padding;
  const points = (values: number[]) => values.map((value, index) => `${(index / Math.max(values.length - 1, 1)) * 100},${92 - ((value - min) / Math.max(max - min, .01)) * 84}`).join(" ");
  const portfolioReturn = primary[inspected] - 1;
  const benchmarkReturn = secondary[inspected] - 1;
  const tertiaryReturn = third ? third[inspected] - 1 : null;
  const yTicks = Array.from({ length: 5 }, (_, index) => min + (max - min) * index / 4);
  const dateTickCount = large ? 9 : 7;
  const dateIndexes = [...new Set(Array.from({ length: Math.min(dateTickCount, length) }, (_, index) => Math.round(index * (length - 1) / Math.max(Math.min(dateTickCount, length) - 1, 1))))];
  const dateAt = (index: number) => dates?.[index] ?? new Date(Date.parse(`${startDate}T00:00:00Z`) + (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) * index / Math.max(length - 1, 1)).toISOString().slice(0, 10);
  const spanDays = Math.max(1, Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000));
  const formatDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", spanDays < 160 ? { month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", year: "2-digit", timeZone: "UTC" });
  function inspect(event:React.PointerEvent<SVGSVGElement>){const rect=event.currentTarget.getBoundingClientRect();setHoverIndex(Math.max(0,Math.min(length-1,Math.round((event.clientX-rect.left)/rect.width*(length-1)))));}
  return <>
    <div className="performance-controls"><button aria-pressed={chartMode==="return"} onClick={()=>setChartMode("return")}>Cumulative return</button><button aria-pressed={chartMode==="drawdown"} onClick={()=>setChartMode("drawdown")}>Drawdown</button><time>{dateAt(inspected)}</time></div>
    <div className="performance-legend">
      <button aria-pressed={visible("portfolio")} onClick={()=>toggle("portfolio")}><i className="portfolio-swatch" />{primaryLabel} <b>{pct(portfolioReturn * 100)}</b></button>
      {benchmark.length>0&&<button aria-pressed={visible("benchmark")} onClick={()=>toggle("benchmark")}><i className="benchmark-swatch" />{secondaryLabel} <b>{pct(benchmarkReturn * 100)}</b></button>}
      {tertiary && tertiaryReturn !== null && <button aria-pressed={visible("tertiary")} onClick={()=>toggle("tertiary")}><i className="tertiary-swatch" />{tertiaryLabel} <b>{pct(tertiaryReturn * 100)}</b></button>}
    </div>
    <div className={`line-chart ${large ? "large" : ""}`} tabIndex={0} role="slider" aria-label="Inspect performance by date" aria-valuemin={0} aria-valuemax={Math.max(0,length-1)} aria-valuenow={inspected} aria-valuetext={dateAt(inspected)} onBlur={()=>setHoverIndex(null)} onPointerLeave={()=>setHoverIndex(null)} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","Home","End","Escape"].includes(e.key)){e.preventDefault();setHoverIndex(e.key==="Escape"?null:e.key==="Home"?0:e.key==="End"?length-1:Math.max(0,Math.min(length-1,inspected+(e.key==="ArrowLeft"?-1:1))));}}}>
      <span className="chart-y-title">{chartMode==="return"?"CUMULATIVE RETURN":"DRAWDOWN"}</span>
      <div className="chart-y-axis">{yTicks.map((tick) => <span key={tick} style={{ bottom: `${((tick - min) / Math.max(max - min, .01)) * 84 + 8}%` }}>{pct((tick - 1) * 100).replace("+", "")}</span>)}</div>
      <svg onPointerMove={inspect} onPointerDown={inspect} className="spark" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${chartMode==="return"?"Cumulative return":"Drawdown"}: ${primaryLabel} ${pct(portfolioReturn * 100)}${benchmark.length ? ", "+secondaryLabel+" "+pct(benchmarkReturn*100) : ""}${tertiaryReturn === null ? "" : `, ${tertiaryLabel} ${pct(tertiaryReturn * 100)}`}`}>
        {yTicks.map(tick => <line key={tick} x1="0" y1={92 - ((tick - min) / Math.max(max - min, .01)) * 84} x2="100" y2={92 - ((tick - min) / Math.max(max - min, .01)) * 84} className="gridline" />)}
        {dateIndexes.map(index => <line key={index} x1={index / Math.max(length - 1, 1) * 100} y1="8" x2={index / Math.max(length - 1, 1) * 100} y2="92" className="chart-date-guide" />)}
        <line x1="0" y1={92 - ((1 - min) / Math.max(max - min, .01)) * 84} x2="100" y2={92 - ((1 - min) / Math.max(max - min, .01)) * 84} className="baseline" />
        {tertiary && visible("tertiary") && <polyline points={points(sampledTertiary)} className="tertiary-line" />}
        {visible("benchmark")&&<polyline points={points(sampledBenchmark)} className="benchmark-line" />}
        {visible("portfolio")&&<polyline points={points(sampledPortfolio)} className="portfolio-line" />}
        {hoverIndex!==null&&<line x1={inspected/Math.max(length-1,1)*100} x2={inspected/Math.max(length-1,1)*100} y1="8" y2="92" className="performance-cursor"/>}
        <rect x="0" y="0" width="100" height="100" fill="transparent"/>
      </svg>
      <div className="chart-date-axis">{dateIndexes.map((index, tickIndex) => <span key={`${index}-${dateAt(index)}`} className={tickIndex === 0 ? "first" : tickIndex === dateIndexes.length - 1 ? "last" : ""} style={{ left: `${index / Math.max(length - 1, 1) * 100}%` }}>{formatDate(dateAt(index))}</span>)}</div>
    </div>
    <p className="chart-definition">{chartMode==="return"?definition:"Decline from each series’ previous high within the displayed period."} Hover to inspect a date; click a legend item to hide or show its curve.</p>
  </>;
}

function DecompositionChart({ decomposition, security = false, history = null, contributionBasis = false }: { decomposition: SecurityDrilldownAnalytics["decomposition"]; security?: boolean; history?: SecurityHoldingHistory | null; contributionBasis?: boolean }) {
  const [showWeight, setShowWeight] = useState(false);
  const [showContribution, setShowContribution] = useState(false);
  const weights = useMemo(() => alignSecurityOverlay(decomposition.dates, history, 'weights'), [decomposition.dates, history]);
  const heldContribution = useMemo(() => alignSecurityOverlay(decomposition.dates, history, 'contribution'), [decomposition.dates, history]);
  const contributionOverlay = showContribution && !contributionBasis;
  const observedLabel = contributionBasis ? "Contribution to portfolio" : "Observed return";
  const formatObserved = (value: number) => contributionBasis ? pp(value * 100) : pct(value * 100);
  const [displayMode,setDisplayMode]=useState<"stacked"|"cumulative">("stacked");
  const [hiddenSeries,setHiddenSeries]=useState<string[]>([]);
  const isVisible=(key:string)=>!hiddenSeries.includes(key);
  const toggleSeries=(key:string)=>setHiddenSeries(old=>old.includes(key)?old.filter(k=>k!==key):[...old,key]);
  const [inspectedDate,setInspectedDate]=useState<string|null>(null);
  const length = decomposition.dates.length;
  const inspectedIndex=inspectedDate===null?-1:decomposition.dates.indexOf(inspectedDate);
  const inspecting=inspectedIndex>=0;
  const readoutIndex=inspecting?inspectedIndex:length-1;
  const readoutDate=decomposition.dates[readoutIndex];
  function inspectPointer(event: React.PointerEvent<SVGSVGElement>){
    const rect=event.currentTarget.getBoundingClientRect();
    if(!length||rect.width<=0)return;
    const plotX=(event.clientX-rect.left)/rect.width*100;
    const index=Math.max(0,Math.min(length-1,Math.round((plotX-1)/96*Math.max(length-1,1))));
    setInspectedDate(decomposition.dates[index]);
  }
  function inspectKey(event: React.KeyboardEvent<HTMLDivElement>){
    let index=readoutIndex;
    if(event.key==='ArrowLeft')index--;
    else if(event.key==='ArrowRight')index++;
    else if(event.key==='Home')index=0;
    else if(event.key==='End')index=length-1;
    else if(event.key==='Escape'){setInspectedDate(null);event.preventDefault();return;}
    else return;
    event.preventDefault();
    setInspectedDate(decomposition.dates[Math.max(0,Math.min(length-1,index))]);
  }
  const indexes = Array.from({ length }, (_, index) => index);
  const components = [
    ...decomposition.factors.map((factor, index) => ({ key: factor.name, label: factor.name, group: factor.group, values: factor.values, className: `decomp-factor-${index}` })),
    { key: "idiosyncratic", label: "Unexplained return contribution", values: decomposition.idiosyncratic, className: "decomp-idio" },
  ];
  const visibleComponents=components.filter(c=>isVisible(c.key));
  const stackedBounds = indexes.flatMap((index) => {
    const values = visibleComponents.map((component) => component.values[index]);
    return [values.filter((value) => value > 0).reduce((sum, value) => sum + value, 0), values.filter((value) => value < 0).reduce((sum, value) => sum + value, 0), ...(isVisible("observed")?[decomposition.observed[index]]:[])];
  });
  const cumulativeBounds = indexes.flatMap((index) => [...(isVisible("observed")?[decomposition.observed[index]]:[]),...(isVisible("systematic")?[decomposition.systematic[index]]:[]),...(isVisible("idiosyncratic")?[decomposition.idiosyncratic[index]]:[])]);
  const bounds = [...(displayMode === "stacked" ? stackedBounds : cumulativeBounds), ...(contributionOverlay ? heldContribution.filter((v): v is number => v !== null) : [])];
  const rawMin = Math.min(0, ...bounds);
  const rawMax = Math.max(0, ...bounds);
  const padding = Math.max((rawMax - rawMin) * .1, .01);
  const min = rawMin - padding;
  const max = rawMax + padding;
  const y = (value: number) => 5 + ((max - value) / Math.max(max - min, .01)) * 89;
  const x = (position: number) => 1 + (position / Math.max(indexes.length - 1, 1)) * 96;
  const finiteWeights = weights.filter((v): v is number => v !== null);
  const weightMin = Math.min(0, ...finiteWeights), weightMax = Math.max(.01, ...finiteWeights);
  const weightPadding = (weightMax - weightMin) * .1;
  const weightY = (value: number) => 5 + (weightMax + weightPadding - value) / (weightMax - weightMin + 2 * weightPadding) * 89;
  const weightTicks = Array.from({length:5}, (_, i) => weightMax + weightPadding - (weightMax - weightMin + 2 * weightPadding) * i / 4);
  const barWidth = indexes.length > 1 ? 96 / (indexes.length - 1) * .9 : 1;
  const observedPoints = indexes.map((index, position) => `${x(position)},${y(decomposition.observed[index])}`).join(" ");
  const systematicPoints = indexes.map((index, position) => `${x(position)},${y(decomposition.systematic[index])}`).join(" ");
  const idiosyncraticPoints = indexes.map((index, position) => `${x(position)},${y(decomposition.idiosyncratic[index])}`).join(" ");
  const ticks = Array.from({length:5},(_,index)=>max-(max-min)*index/4);
  const spanDays = Math.max(1, Math.round((Date.parse(`${decomposition.dates.at(-1)}T00:00:00Z`) - Date.parse(`${decomposition.dates[0]}T00:00:00Z`)) / 86400000));
  const dateTickCount = security ? 5 : spanDays <= 90 ? 7 : spanDays <= 400 ? 8 : spanDays <= 1100 ? 10 : 12;
  const dateTickIndexes = [...new Set(Array.from({length:dateTickCount},(_,index)=>Math.round(index*(length-1)/Math.max(dateTickCount-1,1))))];
  const formatDateTick = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", spanDays <= 120 ? { month: "short", day: "numeric", timeZone: "UTC" } : spanDays <= 550 ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", year: "numeric", timeZone: "UTC" });
  const observedEnd = decomposition.observed.at(-1) ?? 0;
  const systematicEnd = decomposition.systematic.at(-1) ?? 0;
  const idiosyncraticEnd = decomposition.idiosyncratic.at(-1) ?? 0;
  const rawEndLabels = (displayMode === "stacked" ? [
    { key: "observed", label: "TOTAL", value: observedEnd, rawTop: y(observedEnd), className: "decomp-observed" },
    ...components.map((component) => ({ key: component.key, label: component.label, value: component.values.at(-1) ?? 0, rawTop: y(component.values.at(-1) ?? 0), className: component.className })),
  ] : [
    { key: "observed", label: "OBSERVED", value: observedEnd, rawTop: y(observedEnd), className: "decomp-observed" },
    { key: "systematic", label: "SYSTEMATIC", value: systematicEnd, rawTop: y(systematicEnd), className: "decomp-systematic" },
    { key: "idiosyncratic", label: "Unexplained return contribution", value: idiosyncraticEnd, rawTop: y(idiosyncraticEnd), className: "decomp-idio" },
  ]).filter(label=>isVisible(label.key)).sort((a,b)=>a.rawTop-b.rawTop);
  const labelGap = 4.25;
  const endLabels = rawEndLabels.map((label,index) => ({...label,top:index===0?Math.max(5,label.rawTop):Math.max(label.rawTop,5+index*labelGap)}));
  for(let index=1;index<endLabels.length;index++)endLabels[index].top=Math.max(endLabels[index].top,endLabels[index-1].top+labelGap);
  if((endLabels.at(-1)?.top??0)>94){endLabels[endLabels.length-1].top=94;for(let index=endLabels.length-2;index>=0;index--)endLabels[index].top=Math.min(endLabels[index].top,endLabels[index+1].top-labelGap)}
  if((endLabels[0]?.top??5)<5){const shift=5-endLabels[0].top;endLabels.forEach(label=>label.top+=shift)}
  const stackedBars=useMemo(()=>displayMode==="stacked"?indexes.flatMap((index, position) => {
            let positiveBase = 0;
            let negativeBase = 0;
            const orderedComponents = visibleComponents
              .map((component, order) => ({ component, order, value: component.values[index] }))
              .sort((a, b) => {
                if (a.component.key === "idiosyncratic") return 1;
                if (b.component.key === "idiosyncratic") return -1;
                return Math.abs(a.value) - Math.abs(b.value) || a.order - b.order;
              });
            return orderedComponents.map(({ component, value }) => {
              const start = value >= 0 ? positiveBase : negativeBase;
              const end = start + value;
              if (value >= 0) positiveBase = end; else negativeBase = end;
              return <rect key={`${component.key}-${index}`} x={x(position)-barWidth/2} y={Math.min(y(start),y(end))} width={barWidth} height={Math.max(Math.abs(y(start)-y(end)),.1)} className={component.className}><title>{`${decomposition.dates[index]} · ${component.label} cumulative contribution ${pp(value*100)}`}</title></rect>;
            });
          }):null,[decomposition,displayMode,hiddenSeries,min,max]);
  return <>
    <div className="decomposition-toolbar"><button type="button" aria-pressed={displayMode==="stacked"} className={displayMode==="stacked"?"active":""} onClick={()=>setDisplayMode("stacked")}>STACKED</button><button type="button" aria-pressed={displayMode==="cumulative"} className={displayMode==="cumulative"?"active":""} onClick={()=>setDisplayMode("cumulative")}>CUMULATIVE RETURN</button><b>{displayMode==="stacked"?`${length.toLocaleString()} DAILY OBSERVATIONS · EACH BAR = CUMULATIVE THROUGH DATE`:`${length.toLocaleString()} TRADING DAYS · DAILY-LINKED LINES`}</b></div>
    {security && <div className="security-overlay-controls" role="group" aria-label="Chart overlays"><span>Overlay</span><label><input type="checkbox" checked={showWeight} disabled={!history} onChange={e => setShowWeight(e.target.checked)} />Portfolio weight</label>{!contributionBasis && <label><input type="checkbox" checked={showContribution} disabled={!history} onChange={e => setShowContribution(e.target.checked)} />Contribution while held</label>}<small>{contributionBasis ? 'Contribution · pp of portfolio return' : 'Buy-and-hold return · %'}{showWeight && ' · Weight · % capital, blue axis'}</small></div>}
    <div className={`decomposition-frame ${security ? "security-chart-frame" : ""} ${showWeight ? "with-weight-overlay" : ""}`} onPointerLeave={event=>{if(event.pointerType!=="touch")setInspectedDate(null);}}>
      <div className="decomposition-legend">
        <strong>{displayMode==="stacked"?"RETURN COMPONENTS":"CUMULATIVE RETURN SERIES"}</strong>
        <small className="decomposition-readout-date">Cumulative through <time dateTime={readoutDate}>{readoutDate}</time></small>
        {(displayMode==="stacked"?[components[components.length-1],{key:"observed",label:observedLabel,group:"Total",values:decomposition.observed,className:"decomp-observed"},...components.slice(0,-1)]:[components[components.length-1],{key:"observed",label:observedLabel,group:"Total",values:decomposition.observed,className:"decomp-observed"},{key:"systematic",label:"Systematic fitted",group:"Model",values:decomposition.systematic,className:"decomp-systematic"}]).map(component=><button type="button" key={component.key} className={`decomposition-series-toggle ${isVisible(component.key)?"":"series-hidden"}`} aria-pressed={isVisible(component.key)} aria-label={`${isVisible(component.key)?"Hide":"Show"} ${component.label}`} onClick={()=>toggleSeries(component.key)}><i className={component.className}/><span>{component.label}</span><em>{"group" in component?component.group:"Residual"}</em><b>{component.key==="observed"?formatObserved(component.values[readoutIndex]??0):pp((component.values[readoutIndex]??0)*100)}</b><small aria-hidden="true">{isVisible(component.key)?"◉":"○"}</small></button>)}
        {security && showWeight && <div className="security-overlay-readout weight"><i /><span>Portfolio weight</span><b>{weights[readoutIndex] === null ? 'Unavailable' : `${(weights[readoutIndex]! * 100).toFixed(2)}%`}</b></div>}
        {security && contributionOverlay && <div className="security-overlay-readout contribution"><i /><span>Contribution while held</span><b>{heldContribution[readoutIndex] === null ? 'Unavailable' : pp(heldContribution[readoutIndex]! * 100)}</b></div>}
        <div className="decomposition-visibility"><small>Click a row to hide or show</small>{hiddenSeries.length>0&&<button onClick={()=>setHiddenSeries([])}>Show all</button>}</div>
      </div>
      <div className="decomposition-axis">{ticks.map((tick)=><span key={tick} style={{top:`${y(tick)}%`}}>{(tick*100).toFixed(contributionBasis ? 1 : 0)}{contributionBasis ? ' pp' : '%'}</span>)}</div>
      <div className="decomposition-end-labels" hidden={inspecting}>{endLabels.map((label)=><span key={label.key} className={label.className} style={{top:`${label.top}%`}}><em>{label.label}</em>{label.key==="observed"?formatObserved(label.value):pp(label.value*100)}</span>)}</div>
      <div className="decomposition-chart" tabIndex={0} role="slider" aria-label="Inspect return decomposition by date" aria-valuemin={0} aria-valuemax={Math.max(0,length-1)} aria-valuenow={readoutIndex} aria-valuetext={readoutDate} onKeyDown={inspectKey} onBlur={()=>setInspectedDate(null)}>
        {security && showWeight && <div className="security-weight-axis" aria-label="Portfolio weight axis">{weightTicks.map(tick => <span key={tick} style={{top:`${weightY(tick)}%`}}>{(tick*100).toFixed(1)}%</span>)}</div>}
        <svg onPointerMove={inspectPointer} onPointerDown={inspectPointer} viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={displayMode==="stacked"?"Cumulative factor-level return decomposition with individual market, style, sector and idiosyncratic contributions":"Cumulative observed, systematic fitted and idiosyncratic contribution return lines"}>
          {ticks.map((tick) => <line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} className="gridline"/>)}
          {dateTickIndexes.map((index)=><line key={index} x1={x(index)} x2={x(index)} y1="5" y2="94" className="decomposition-guide"/>)}
          <line x1="0" x2="100" y1={y(0)} y2={y(0)} className="decomposition-zero"/>
          {stackedBars}
          {!inspecting&&endLabels.map((label)=><line key={`leader-${label.key}`} x1="97" x2="100" y1={label.rawTop} y2={label.top} className={`decomposition-leader ${label.className}`}/>) }
          {displayMode==="cumulative" && <>{isVisible("systematic")&&<polyline points={systematicPoints} className="decomposition-systematic-line"/>}{isVisible("idiosyncratic")&&<polyline points={idiosyncraticPoints} className="decomposition-idio-line"/>}</>}
          {isVisible("observed")&&<polyline points={observedPoints} className="decomposition-observed-line"/>}
          {security && <SecurityChartOverlays weights={weights} contribution={heldContribution} showWeight={showWeight} showContribution={contributionOverlay} x={x} y={y} weightY={weightY} />}
          {inspecting&&<g className="decomposition-hover-guide" aria-hidden="true"><line x1={x(readoutIndex)} x2={x(readoutIndex)} y1="5" y2="94"/><line x1={x(readoutIndex)-.5} x2={x(readoutIndex)+.5} y1={y(decomposition.observed[readoutIndex])} y2={y(decomposition.observed[readoutIndex])} className="decomposition-hover-point"/></g>}
          <rect x="0" y="0" width="100" height="100" fill="transparent" className="decomposition-hit-area"/>

        </svg>
        <div className="decomposition-date-axis">{inspecting&&<b className="decomposition-hover-date" style={{left:`${x(readoutIndex)}%`,transform:`translateX(${readoutIndex<length*.1?0:readoutIndex>length*.9?-100:-50}%)`}}>{readoutDate}</b>}{dateTickIndexes.map((index,tickIndex)=><span key={decomposition.dates[index]} className={tickIndex===0?"first":tickIndex===dateTickIndexes.length-1?"last":""} style={{left:`${x(index)}%`}}>{formatDateTick(decomposition.dates[index])}</span>)}</div>
      </div>
    </div>
    {security ? <p className="chart-definition">{contributionBasis ? "Factor contributions to portfolio return while this stock was held, in percentage points." : "Factor contributions to the stock’s buy-and-hold return, in percentage points."} Definitions and calculation in About.{hiddenSeries.length > 0 && " Some series are hidden."}</p> : <p className="chart-definition">{hiddenSeries.length>0&&<strong>Some series are hidden. Visible contributions need not sum to observed return; the underlying attribution is unchanged. </strong>}{displayMode==="stacked"?"Component labels are percentage-point (pp) contributions to portfolio return, not beta exposures. Every vertical bar corresponds to one trading day and shows cumulative contributions through that date. Within each positive and negative stack, factor contributions run from the smallest absolute value near zero to the largest outward; the idiosyncratic contribution is always the outermost layer. A narrow gap separates adjacent sessions.":"Observed return is shown against the cumulative fitted systematic return and cumulative idiosyncratic contribution."} {decomposition.model?"Published factor and risk-free contributions":"ETF-proxy factor effects"} are linked using beginning-of-day portfolio wealth; the idiosyncratic component includes the intercept and residual, so the analysis reconciles exactly to the observed adjusted-price return.</p>}
  </>;
}

function DrawdownChart({ analytics }: { analytics: PortfolioAnalytics }) {
  const drawdowns = analytics.curve.map((value, index) => value / Math.max(...analytics.curve.slice(0, index + 1)) - 1);
  const step = Math.max(1, Math.floor(drawdowns.length / 260));
  const sampled = drawdowns.filter((_, index) => index % step === 0 || index === drawdowns.length - 1);
  const floor = Math.min(...sampled, -.01);
  const points = sampled.map((value, index) => `${index / Math.max(sampled.length - 1, 1) * 100},${8 + Math.abs(value) / Math.abs(floor) * 78}`).join(" ");
  return <div className="event-drawdown-chart"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Portfolio drawdown, worst ${pct(analytics.maxDrawdown * 100)}`}><line x1="0" x2="100" y1="8" y2="8" className="baseline"/><polyline points={points} /></svg><div><span>{analytics.startDate}</span><b>WORST {pct(analytics.maxDrawdown*100)}</b><span>{analytics.endDate}</span></div></div>;
}

function RollingCorrelationChart({ points, eventStart }: { points: RollingCorrelationPoint[]; eventStart: string }) {
  if(!points.length)return <div className="correlation-empty">Not enough aligned history for a 20-trading-day correlation series.</div>;
  const min=-.2;const max=1;const y=(value:number)=>8+(max-value)/(max-min)*78;
  const line=points.map((point,index)=>`${index/Math.max(points.length-1,1)*100},${y(point.correlation)}`).join(" ");
  const eventIndex=Math.max(0,points.findIndex(point=>point.date>=eventStart));
  const eventX=eventIndex/Math.max(points.length-1,1)*100;
  const current=points.at(-1)?.correlation??0;
  return <div className="rolling-correlation-chart"><div className="correlation-chart-value"><span>20D AVERAGE PAIRWISE CORRELATION</span><strong>{current.toFixed(2)}</strong></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Rolling 20-trading-day average pairwise stock correlation, latest ${current.toFixed(2)}`}>{[0,.25,.5,.75,1].map(tick=><line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} className="gridline"/>)}<line x1={eventX} x2={eventX} y1="8" y2="86" className="correlation-event-marker"/><polyline points={line}/></svg><div className="rolling-correlation-axis"><span>{points[0].date}</span><b style={{left:`${eventX}%`}}>EVENT START</b><span>{points.at(-1)?.date}</span></div></div>;
}

function PairCorrelationChart({ points, eventStart, label }: { points: RollingCorrelationPoint[]; eventStart: string; label: string }) {
  if(!points.length)return <div className="correlation-empty">Not enough aligned history for this pair.</div>;
  const y=(value:number)=>8+(1-value)/2*78;
  const line=points.map((point,index)=>`${index/Math.max(points.length-1,1)*100},${y(point.correlation)}`).join(" ");
  const eventIndex=Math.max(0,points.findIndex(point=>point.date>=eventStart));
  const eventX=eventIndex/Math.max(points.length-1,1)*100;
  const current=points.at(-1)?.correlation??0;
  return <div className="pair-correlation-chart"><div className="pair-chart-value"><span>ROLLING 20D · {label}</span><strong>{current.toFixed(2)}</strong></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Rolling 20-trading-day correlation for ${label}, latest ${current.toFixed(2)}`}>{[-1,-.5,0,.5,1].map(tick=><line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} className={tick===0?"correlation-zero":"gridline"}/>)}<line x1={eventX} x2={eventX} y1="8" y2="86" className="correlation-event-marker"/><polyline points={line}/></svg><div className="rolling-correlation-axis"><span>{points[0].date}</span><b style={{left:`${eventX}%`}}>EVENT START</b><span>{points.at(-1)?.date}</span></div></div>;
}

function correlationCellColor(value:number){const opacity=.14+Math.abs(value)*.62;return value>=0?`rgba(38,211,199,${opacity})`:`rgba(240,107,120,${opacity})`}

function PairwiseCorrelationExplorer({ pairs, tickers, selectedKey, onSelect, points, eventStart }: { pairs: PairwiseCorrelationDetail[]; tickers: string[]; selectedKey: string; onSelect: (key:string)=>void; points: RollingCorrelationPoint[]; eventStart: string }) {
  if(!pairs.length)return <div className="correlation-empty">Not enough aligned observations to calculate the pairwise matrix.</div>;
  const pairMap=new Map(pairs.map(pair=>[pair.key,pair]));
  const getPair=(a:string,b:string)=>pairMap.get(tickers.indexOf(a)<tickers.indexOf(b)?`${a}|${b}`:`${b}|${a}`);
  const selected=pairs.find(pair=>pair.key===selectedKey)??pairs[0];
  const movers=pairs.slice().sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  return <div className="pairwise-explorer">
    <section className="correlation-matrix-wrap"><div className="matrix-heading"><div><strong>EVENT CORRELATION MATRIX</strong><span>Click any cell to inspect the pair</span></div><div className="matrix-scale"><i/>−1 <i/>0 <i/>+1</div></div><div className="correlation-matrix" style={{gridTemplateColumns:`56px repeat(${tickers.length},minmax(42px,1fr))`}}><span/>{tickers.map(ticker=><b key={`column-${ticker}`}>{ticker}</b>)}{tickers.flatMap((row,rowIndex)=><><b key={`row-${row}`}>{row}</b>{tickers.map((column,columnIndex)=>{if(rowIndex===columnIndex)return <span className="matrix-diagonal" key={`${row}-${column}`}>1.00</span>;const pair=getPair(row,column);const active=pair?.key===selected.key;return <button key={`${row}-${column}`} className={active?"selected":""} disabled={!pair} style={pair?{background:correlationCellColor(pair.event)}:undefined} onClick={()=>pair&&onSelect(pair.key)} title={pair?`${row} / ${column}: ${pair.event.toFixed(2)}`:"Unavailable"}>{pair?.event.toFixed(2)??"—"}</button>})}</>)} </div></section>
    <section className="pair-detail"><div className="pair-detail-head"><div><span>SELECTED PAIR</span><strong>{selected.tickerA} / {selected.tickerB}</strong></div><dl><div><dt>BEFORE</dt><dd>{selected.before.toFixed(2)}</dd></div><div><dt>EVENT</dt><dd>{selected.event.toFixed(2)}</dd></div><div><dt>CHANGE</dt><dd className={selected.change>0?"up-correlation":""}>{selected.change>=0?"+":""}{selected.change.toFixed(2)}</dd></div></dl></div><PairCorrelationChart points={points} eventStart={eventStart} label={`${selected.tickerA} / ${selected.tickerB}`}/><p>Correlation describes co-movement, not causation. A sharp increase can reveal diversification breaking down during the selected event.</p></section>
    <section className="pair-movers"><div><strong>LARGEST CORRELATION CHANGES</strong><span>Ranked by absolute before-to-event change</span></div>{movers.map(pair=><button key={pair.key} className={pair.key===selected.key?"selected":""} onClick={()=>onSelect(pair.key)}><b>{pair.tickerA}</b><i>×</i><b>{pair.tickerB}</b><span>{pair.before.toFixed(2)}</span><em>→</em><span>{pair.event.toFixed(2)}</span><strong className={pair.change>0?"up-correlation":""}>{pair.change>=0?"+":""}{pair.change.toFixed(2)}</strong></button>)}</section>
  </div>;
}

function CorrelationAnalysis({ payload, holdings, startDate, endDate }: { payload: MarketPayload; holdings: Holding[]; startDate: string; endDate: string }) {
  const [selectedPairKey,setSelectedPairKey]=useState("");
  const spanDays=Math.max(1,Math.round((Date.parse(`${endDate}T00:00:00Z`)-Date.parse(`${startDate}T00:00:00Z`))/86400000));
  const beforeEndDate=new Date(`${startDate}T00:00:00Z`);beforeEndDate.setUTCDate(beforeEndDate.getUTCDate()-1);
  const beforeStartDate=new Date(beforeEndDate);beforeStartDate.setUTCDate(beforeStartDate.getUTCDate()-spanDays);
  const beforeStart=beforeStartDate.toISOString().slice(0,10);
  const beforeEnd=beforeEndDate.toISOString().slice(0,10);
  const current=averagePairwiseCorrelation(payload,holdings,startDate,endDate);
  const before=averagePairwiseCorrelation(payload,holdings,beforeStart,beforeEnd);
  const rolling=rollingAveragePairwiseCorrelation(payload,holdings,beforeStart,endDate,20);
  const pairs=pairwiseCorrelationAnalysis(payload,holdings,beforeStart,beforeEnd,startDate,endDate);
  const selectedPair=pairs.find(pair=>pair.key===selectedPairKey)??pairs.slice().sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))[0];
  const pairRolling=selectedPair?rollingPairwiseCorrelation(payload,selectedPair.tickerA,selectedPair.tickerB,beforeStart,endDate,20):[];
  const tickers=holdings.filter(holding=>holding.ticker!=="CASH"&&payload.series[holding.ticker]).map(holding=>holding.ticker);
  return <section className="correlation-workspace">
    <section className="metrics correlation-metrics"><Metric label="AVERAGE CORRELATION" value={current.averageCorrelation.toFixed(2)} sub={`${before.averageCorrelation.toFixed(2)} in prior equal-length window`} tone={current.averageCorrelation>before.averageCorrelation?"amber":"cyan"}/><Metric label="CHANGE" value={`${current.averageCorrelation-before.averageCorrelation>=0?"+":""}${(current.averageCorrelation-before.averageCorrelation).toFixed(2)}`} sub="Current period minus prior window"/><Metric label="SECURITY PAIRS" value={current.pairCount.toLocaleString()} sub={`${tickers.length} priced holdings`}/></section>
    <article className="panel correlation-average-panel"><PanelTitle title="Portfolio correlation through time" meta="Rolling 20 trading days · average across every pair"/><RollingCorrelationChart points={rolling} eventStart={startDate}/><p>Use this as the portfolio-level signal. A rising line means the holdings are moving together more closely and realized diversification is weakening.</p></article>
    <article className="panel correlation-summary-panel"><PanelTitle title="Before versus selected period" meta="Equal-length comparison"/><div className="correlation-compare"><div><span>BEFORE</span><strong>{before.averageCorrelation.toFixed(2)}</strong><small>{beforeStart} — {beforeEnd}</small></div><i>→</i><div><span>SELECTED PERIOD</span><strong className={current.averageCorrelation>before.averageCorrelation?"up-correlation":""}>{current.averageCorrelation.toFixed(2)}</strong><small>{startDate} — {endDate}</small></div></div><p>Average pairwise correlation is an equal-weight summary of all available security pairs. Inspect the matrix below to see which relationships caused the change.</p></article>
    <article className="panel correlation-pairwise-panel"><PanelTitle title="Pairwise correlation explorer" meta={`${pairs.length} security pairs · selected-period matrix and rolling detail`}/><PairwiseCorrelationExplorer pairs={pairs} tickers={tickers} selectedKey={selectedPair?.key??""} onSelect={setSelectedPairKey} points={pairRolling} eventStart={startDate}/></article>
  </section>;
}

const eventPresets = [
  { id: "ai", label: "AI leadership volatility · Q1 2025", start: "2025-01-02", end: "2025-04-30" },
  { id: "inflation", label: "2022 inflation selloff", start: "2022-01-03", end: "2022-10-12" },
  { id: "covid", label: "COVID selloff", start: "2020-01-02", end: "2020-04-30" },
  { id: "banks", label: "Regional-bank stress · 2023", start: "2023-02-01", end: "2023-04-28" },
];

function EventAnalysis({ payload, holdings, total, onSelectTicker, onExploreCorrelations }: { payload: MarketPayload; holdings: Holding[]; total: number; onSelectTicker: (ticker: string) => void; onExploreCorrelations: (startDate:string,endDate:string)=>void }) {
  const [presetId,setPresetId]=useState(eventPresets[0].id);
  const [startDate,setStartDate]=useState(eventPresets[0].start);
  const [endDate,setEndDate]=useState(eventPresets[0].end);
  const selectPreset=(id:string)=>{setPresetId(id);const preset=eventPresets.find(item=>item.id===id);if(preset){setStartDate(preset.start);setEndDate(preset.end)}};
  const analytics=useMemo(()=>buildAnalytics(payload,holdings,{startDate,endDate}),[payload,holdings,startDate,endDate]);
  const model=useMemo(()=>analytics?buildFactorModel(payload,analytics,total):null,[payload,analytics,total]);
  const decomposition=useMemo(()=>analytics?buildPortfolioDecomposition(payload,analytics):null,[payload,analytics]);
  if(!analytics||!model||!decomposition)return <section className="event-analysis"><article className="panel event-controls"><PanelTitle title="Historical event" meta="Observed adjusted-price returns"/><EventControls presetId={presetId} selectPreset={selectPreset} startDate={startDate} endDate={endDate} setStartDate={setStartDate} setEndDate={setEndDate} payload={payload}/></article><DataUnavailable /></section>;
  const excess=analytics.totalReturn-analytics.benchmarkReturn;
  const worstDays=analytics.dailyReturns.map((value,index)=>({date:analytics.dates[index+1],value,pnl:total*value})).sort((a,b)=>a.value-b.value).slice(0,5);
  const positions=analytics.positions.slice().sort((a,b)=>Math.abs(b.pnl)-Math.abs(a.pnl));
  const maxPosition=Math.max(...positions.map(position=>Math.abs(position.pnl)),1);
  const spanDays=Math.max(1,Math.round((Date.parse(`${analytics.endDate}T00:00:00Z`)-Date.parse(`${analytics.startDate}T00:00:00Z`))/86400000));
  const beforeEndDate=new Date(`${analytics.startDate}T00:00:00Z`);beforeEndDate.setUTCDate(beforeEndDate.getUTCDate()-1);
  const beforeStartDate=new Date(beforeEndDate);beforeStartDate.setUTCDate(beforeStartDate.getUTCDate()-spanDays);
  const beforeStart=beforeStartDate.toISOString().slice(0,10);
  const beforeEnd=beforeEndDate.toISOString().slice(0,10);
  const beforeCorrelation=averagePairwiseCorrelation(payload,holdings,beforeStart,beforeEnd);
  const eventCorrelation=averagePairwiseCorrelation(payload,holdings,analytics.startDate,analytics.endDate);
  const correlationChange=eventCorrelation.averageCorrelation-beforeCorrelation.averageCorrelation;
  return <section className="event-analysis">
    <article className="panel event-controls"><PanelTitle title="Historical event" meta="Observed adjusted-price returns"/><EventControls presetId={presetId} selectPreset={selectPreset} startDate={startDate} endDate={endDate} setStartDate={setStartDate} setEndDate={setEndDate} payload={payload}/><p>Applies the selected historical window to today’s dollar holdings. This is a fixed-current-portfolio replay, not the portfolio’s actual historical composition.</p></article>
    <section className="metrics event-metrics"><Metric label="PORTFOLIO RETURN" value={pct(analytics.totalReturn*100)} sub={money(analytics.pnl)} tone={analytics.totalReturn<0?"red":"cyan"}/><Metric label="S&P 500 RETURN" value={pct(analytics.benchmarkReturn*100)} sub="Adjusted-price benchmark"/><Metric label="EXCESS RETURN" value={pct(excess*100)} sub="Portfolio minus S&P 500" tone={excess<0?"red":"cyan"}/><Metric label="MAX DRAWDOWN" value={pct(analytics.maxDrawdown*100)} sub={`${analytics.startDate} — ${analytics.endDate}`} tone="red"/><Metric label="REALIZED VOLATILITY" value={pct(analytics.annualVolatility*100).replace("+","")} sub="Annualized during event" tone="amber"/></section>
    <article className="panel event-performance"><PanelTitle title="Portfolio through the event" meta="Observed joint returns · no correlation assumptions"/><PerformanceChart portfolio={analytics.curve} benchmark={analytics.benchmarkCurve} dates={analytics.dates} startDate={analytics.startDate} endDate={analytics.endDate} large /></article>
    <article className="panel event-correlation-summary"><PanelTitle title="Diversification during the event" meta={`${eventCorrelation.pairCount} security pairs`}/><div className="correlation-compare"><div><span>BEFORE</span><strong>{beforeCorrelation.averageCorrelation.toFixed(2)}</strong><small>{beforeStart} — {beforeEnd}</small></div><i>→</i><div><span>EVENT</span><strong className={correlationChange>0?"up-correlation":""}>{eventCorrelation.averageCorrelation.toFixed(2)}</strong><small>{analytics.startDate} — {analytics.endDate}</small></div></div><div className="event-correlation-action"><p>Average pairwise correlation {correlationChange>=0?"increased":"decreased"} by <b>{correlationChange>=0?"+":""}{correlationChange.toFixed(2)}</b>. Open the full matrix to see which security pairs drove the change.</p><button onClick={()=>onExploreCorrelations(analytics.startDate,analytics.endDate)}>Explore these correlations →</button></div></article>
    <article className="panel event-decomposition"><PanelTitle title="Factor and idiosyncratic decomposition" meta="Cumulative through each trading day · exact reconciliation"/><DecompositionChart decomposition={decomposition}/></article>
    <article className="panel event-positions"><PanelTitle title="Portfolio position P&L" meta="All priced positions · sorted by absolute contribution"/>{positions.map(position=><div className="event-position-row" key={position.ticker}><button onClick={()=>onSelectTicker(position.ticker)}>{position.ticker}<span>Analyze →</span></button><div><i className={position.pnl<0?"loss":"gain"} style={{width:`${Math.abs(position.pnl)/maxPosition*100}%`}}/></div><strong className={position.pnl<0?"down":"up"}>{signedMoney(position.pnl)}</strong><em>{pct(position.return*100)}</em></div>)}</article>
    <div className="event-side-stack"><article className="panel"><PanelTitle title="Drawdown path" meta="Decline from prior portfolio peak"/><DrawdownChart analytics={analytics}/></article><article className="panel worst-days"><PanelTitle title="Worst trading days" meta="Current portfolio replay"/>{worstDays.map((day,index)=><div key={day.date}><span>{index+1}</span><b>{day.date}</b><strong>{pct(day.value*100)}</strong><em>{signedMoney(day.pnl)}</em></div>)}</article></div>
  </section>;
}

function EventControls({presetId,selectPreset,startDate,endDate,setStartDate,setEndDate,payload}:{presetId:string;selectPreset:(id:string)=>void;startDate:string;endDate:string;setStartDate:(value:string)=>void;setEndDate:(value:string)=>void;payload:MarketPayload}){
  const minimum=payload.series.SPY?.points[0]?.date??"";const maximum=payload.asOf??payload.series.SPY?.points.at(-1)?.date??"";
  return <div className="event-control-grid"><label><span>EVENT PRESET</span><select value={presetId} onChange={event=>selectPreset(event.target.value)}>{eventPresets.map(preset=><option key={preset.id} value={preset.id}>{preset.label}</option>)}<option value="custom">Custom period</option></select></label><label><span>FROM</span><input type="date" min={minimum} max={endDate||maximum} value={startDate} onChange={event=>{setPresetIdSafe(selectPreset);setStartDate(event.target.value)}}/></label><i>→</i><label><span>TO</span><input type="date" min={startDate||minimum} max={maximum} value={endDate} onChange={event=>{setPresetIdSafe(selectPreset);setEndDate(event.target.value)}}/></label></div>;
}

function setPresetIdSafe(selectPreset:(id:string)=>void){selectPreset("custom")}


type RiskTab = "Statistical Model"|"Factors"|"Positions"|"Correlations"|"Risk & Correlation Forecast";

function RiskWorkspace({ tab, model, total, holdings, analytics, payload, forecast, onSelectTicker }: { tab:RiskTab; model:FactorModelAnalytics|null; total:number; holdings:Holding[]; analytics:PortfolioAnalytics; payload:MarketPayload; forecast:CovarianceForecastAnalytics|null; onSelectTicker:(ticker:string)=>void }) {return <>{tab==="Factors"&&model&&<FactorRisk model={model} total={total}/>} {tab==="Positions"&&<PositionRisk holdings={holdings} total={total} analytics={analytics} onSelectTicker={onSelectTicker}/>} {tab==="Correlations"&&<CorrelationAnalysis payload={payload} holdings={holdings} startDate={analytics.startDate} endDate={analytics.endDate}/>} {tab==="Risk & Correlation Forecast"&&<CovarianceForecastView forecast={forecast} payload={payload}/>}</>}

function PerformanceWorkspace({ tab, total, analytics, model, payload, holdings, onSelectTicker, onExploreCorrelations }: { tab:"Overview"|"Event Analysis"; setTab:(tab:"Overview"|"Event Analysis")=>void; total:number; analytics:PortfolioAnalytics; model:FactorModelAnalytics; payload:MarketPayload; holdings:Holding[]; onSelectTicker:(ticker:string)=>void; onExploreCorrelations:(startDate:string,endDate:string)=>void }) {return <>{tab==="Overview"?<Performance total={total} analytics={analytics} model={model} onSelectTicker={onSelectTicker}/>:<EventAnalysis payload={payload} holdings={holdings} total={total} onSelectTicker={onSelectTicker} onExploreCorrelations={onExploreCorrelations}/>}</>}

function StrategyExposureChart({ strategy, targetVolatility, targetBeta }: { strategy: StrategyBacktestAnalytics; targetVolatility: number; targetBeta: number }) {
  const points=strategy.exposures;
  if(!points.length)return <div className="correlation-empty">Not enough point-in-time observations.</div>;
  const width=1000;const height=310;const left=55;const right=25;const plotWidth=width-left-right;
  const volatilityValues=points.map(point=>point.estimatedVolatility*100);const betaValues=points.map(point=>point.beta);
  const volatilityMin=Math.min(...volatilityValues,targetVolatility*100)*.88;const volatilityMax=Math.max(...volatilityValues,targetVolatility*100)*1.12;
  const betaMin=Math.min(...betaValues,targetBeta)-.08;const betaMax=Math.max(...betaValues,targetBeta)+.08;
  const x=(index:number)=>left+index/Math.max(points.length-1,1)*plotWidth;
  const scale=(value:number,min:number,max:number,top:number,bottom:number)=>bottom-(value-min)/Math.max(max-min,.001)*(bottom-top);
  const volatilityPath=points.map((point,index)=>`${x(index)},${scale(point.estimatedVolatility*100,volatilityMin,volatilityMax,35,130)}`).join(" ");
  const betaPath=points.map((point,index)=>`${x(index)},${scale(point.beta,betaMin,betaMax,185,280)}`).join(" ");
  const dateIndexes=[...new Set(Array.from({length:7},(_,index)=>Math.round(index*(points.length-1)/6)))];
  return <div className="strategy-exposure-chart"><div className="strategy-chart-legend"><span><i className="risk-line"/>Estimated annual risk</span><span><i className="beta-line"/>Estimated market beta</span><em>Ceilings shown as dashed lines</em></div><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Point-in-time estimated volatility and market beta"><line className="strategy-divider" x1={left} y1="155" x2={width-right} y2="155"/><line className="strategy-target risk-target" x1={left} y1={scale(targetVolatility*100,volatilityMin,volatilityMax,35,130)} x2={width-right} y2={scale(targetVolatility*100,volatilityMin,volatilityMax,35,130)}/><line className="strategy-target beta-target" x1={left} y1={scale(targetBeta,betaMin,betaMax,185,280)} x2={width-right} y2={scale(targetBeta,betaMin,betaMax,185,280)}/><polyline className="strategy-risk-path" points={volatilityPath}/><polyline className="strategy-beta-path" points={betaPath}/><text x="8" y="45">RISK</text><text x="8" y="195">BETA</text><text x={width-right} y={scale(targetVolatility*100,volatilityMin,volatilityMax,35,130)-5} textAnchor="end">{(targetVolatility*100).toFixed(0)}% ceiling</text><text x={width-right} y={scale(targetBeta,betaMin,betaMax,185,280)-5} textAnchor="end">{targetBeta.toFixed(2)} ceiling</text>{dateIndexes.map(index=><text className="strategy-date" key={index} x={x(index)} y="306" textAnchor={index===0?"start":index===points.length-1?"end":"middle"}>{new Date(`${points[index].date}T00:00:00Z`).toLocaleDateString("en-US",{month:"short",year:"2-digit",timeZone:"UTC"})}</text>)}</svg></div>;
}

function StrategyAnalysis(props: StrategyWorkspaceProps) {
  return <StrategyWorkspace {...props}
    renderPerformance={strategy=><PerformanceChart portfolio={strategy.curve} benchmark={strategy.staticCurve} tertiary={strategy.benchmarkCurve} dates={strategy.dates} startDate={strategy.startDate} endDate={strategy.endDate} large primaryLabel="Covariance-controlled strategy" secondaryLabel="Static current portfolio" tertiaryLabel="S&P 500" definition="Growth of $1 from the applied settings. Each rebalance uses preceding information, executes next session and includes estimated turnover costs. Static holdings use the selected snapshot across the same period."/>}
    renderExposures={(strategy,settings)=><StrategyExposureChart strategy={strategy} targetVolatility={settings.targetVolatility} targetBeta={settings.targetBeta}/>}
  />;
}

export default function Home() {
  const [view, setView] = useState<View>("Overview");
  const [optimizerRiskEstimator,setOptimizerRiskEstimator]=useState<RiskEstimator>("Fama–French 5 + momentum");
  const [csvGuideNavigation, setCsvGuideNavigation] = useState(0);
  useEffect(()=>{const open=()=>{setView("Methodology");requestAnimationFrame(()=>document.getElementById("about-models")?.scrollIntoView({block:"start"}));};window.addEventListener("factorscope-open-about",open);return()=>window.removeEventListener("factorscope-open-about",open);},[]);
  const [csvUploadOpen, setCsvUploadOpen] = useState(false);
  const [csvKind,setCsvKind] = useState<CsvKind>("holdings");
  const [forecastBook,setForecastBook] = useState<ForecastBook|null>(null);
  const [uploadedPrices,setUploadedPrices] = useState<UploadedPrices|null>(null);
  const [importNotice,setImportNotice] = useState("");
  function openUpload(kind:CsvKind) { setCsvKind(kind); setCsvUploadOpen(true); }
  function removeImport(kind:"prices"|"forecasts") {
    if (kind==="prices") setUploadedPrices(null); else setForecastBook(null);
    setOptimizerProposal(null);
    setImportNotice(kind==="prices"?"Uploaded prices removed. Using Yahoo prices.":"Return forecasts removed.");
  }
  function openCsvGuide() {
    window.history.replaceState(null, "", "#about-csv");
    setView("Methodology");
    setCsvGuideNavigation(current => current + 1);
  }
  useEffect(() => {
    if (window.location.hash === "#about-csv") {
      setView("Methodology");
      setCsvGuideNavigation(1);
    }
  }, []);
  useEffect(() => {
    if (!csvGuideNavigation || view !== "Methodology") return;
    const frame = requestAnimationFrame(() => {
      const section = document.getElementById("about-csv");
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [csvGuideNavigation]);
  const [demoKey,setDemoKey]=useState<DemoKey>("diversification");
  const [customHoldings, setHoldings] = useState(diversificationSeed);
  const [baselineHoldings, setBaselineHoldings] = useState(diversificationSeed);
  const [editing, setEditing] = useState(false);
  const [marketShock, setMarketShock] = useState(-10);
  const [techShock, setTechShock] = useState(-8);
  const [scenarioMode, setScenarioMode] = useState<"Modelled shock" | "Historical replay">("Modelled shock");
  const [analysisStart, setAnalysisStart] = useState("");
  const [analysisEnd, setAnalysisEnd] = useState("");
  const [marketData, setMarketData] = useState<MarketPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataErrorKind, setDataErrorKind] = useState<"request" | "connection">("connection");
  const [portfolioError,setPortfolioError]=useState<string|null>(null);
  const [portfolioSource,setPortfolioSource]=useState<"demo"|"uploaded">("demo");
  const [portfolioName,setPortfolioName]=useState(diversificationName);
  const [optimizerProposal,setOptimizerProposal]=useState<{weights:Record<string,number>;snapshot:ConstructionSnapshot;signature:string;id:number}|null>(null);
  const [selectedTicker,setSelectedTicker]=useState<string|null>(null);
  const [addingSecurity,setAddingSecurity]=useState(false);
  const [securitySearch,setSecuritySearch]=useState("");
  const [riskTab,setRiskTab]=useState<RiskTab>("Factors");
  const [performanceTab,setPerformanceTab]=useState<"Overview"|"Event Analysis">("Overview");
  const [strategyFrequency,setStrategyFrequency]=useState<StrategyRebalanceFrequency>("Monthly");
  const [strategyTargetVolatility,setStrategyTargetVolatility]=useState(.15);
  const [strategyTargetBeta,setStrategyTargetBeta]=useState(.90);
  const [strategyMaxPosition,setStrategyMaxPosition]=useState(.05);
  const [appliedStrategyConfig,setAppliedStrategyConfig]=useState<StrategySettings>({frequency:"Monthly",targetVolatility:.15,targetBeta:.90,maxPosition:.05});
  const [executionCostBps,setExecutionCostBps]=useState(5);
  const [exampleFirstMonth,setExampleFirstMonth]=useState("");
  const [aiMetadata,setAiMetadata]=useState<StatisticalMetadata|null>(null);
  const [aiCoverageError,setAiCoverageError]=useState("");
  const [aiCoverageRetry,setAiCoverageRetry]=useState(0);
  const [shortBorrowRate,setShortBorrowRate]=useState(1);
  const editorRef=useRef<HTMLDivElement|null>(null);
  const marketRequest=useRef(0);

  const isPublishedFund=portfolioSource==="demo"&&demoKey==="published-market-neutral";
  const isArchivedPortfolio=portfolioSource==="demo"&&demoKey==="published-dow";
  const isResearch=portfolioSource==="demo"&&demoKey==="diversification";
  const [routeReady,setRouteReady]=useState(false);
  const [account,setAccount]=useState<ResearchAccount|null>(null);
  const [accountError,setAccountError]=useState("");
  const [accountRetry,setAccountRetry]=useState(0);
  useEffect(()=>{
    if(!isResearch||!routeReady||account)return;
    const controller=new AbortController();
    setAccountError("");
    fetch("/data/portfolio-18.json",{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error("Default Portfolio’s dated holdings could not be loaded.");
      return r.json() as Promise<ResearchAccount>;
    }).then(setAccount).catch(e=>{if(!controller.signal.aborted)setAccountError((e as Error).message);});
    return ()=>controller.abort();
  },[routeReady,isResearch,account,accountRetry]);
  const isExample=portfolioSource==="demo"&&demoKey==="example";
  const isAI=portfolioSource==="demo"&&demoKey==="ai";
  const isReadOnlyPortfolio=isArchivedPortfolio||isExample||isAI||isResearch;
  const defaultExampleMonth=marketData?.asOf?`${Number(marketData.asOf.slice(0,4))-3}-${marketData.asOf.slice(5,7)}`:"";
  const exampleMonth=exampleFirstMonth||(isResearch?"2022-11":isAI?aiMetadata?.aiCoverage?.[0]?.date.slice(0,7)??"":defaultExampleMonth);
  const exampleData=useMemo(()=>marketData&&isExample&&exampleMonth?buildExamplePortfolio(marketData,exampleUniverse,`${exampleMonth}-01`,marketData.asOf??"",executionCostBps):null,[marketData,isExample,exampleMonth,executionCostBps]);
  const aiResult=useMemo(()=>{
    if(!marketData||!isAI||!exampleMonth||!aiMetadata?.aiCoverage)return {data:null,error:""};
    try{return {data:buildCoverageOverview(marketData,aiMetadata.aiCoverage,`${exampleMonth}-01`,marketData.asOf??""),error:""}}catch(e){return {data:null,error:(e as Error).message}}
  },[marketData,isAI,exampleMonth,aiMetadata]);
  const aiOverview=aiResult.data;
  useEffect(()=>{
    if(!isAI)return;const controller=new AbortController();setAiCoverageError("");
    fetch("https://factorscope-v2.frede2200.chatgpt.site/api/statistical-model",{signal:controller.signal}).then(async response=>{if(!response.ok)throw Error("AI basket history could not be loaded.");const body=await response.json() as StatisticalMetadata;if(!body.aiCoverage?.length)throw Error("AI basket history is being updated. Please retry shortly.");return body}).then(setAiMetadata).catch(e=>{if(!controller.signal.aborted)setAiCoverageError((e as Error).message)});
    return()=>controller.abort();
  },[isAI,aiCoverageRetry]);
  const researchData=useMemo(()=>isResearch&&account&&marketData?researchPortfolio(account,marketData,exampleMonth+"-01"):null,[isResearch,account,marketData,exampleMonth]);
  const overviewData=isResearch?researchData:isAI?aiOverview:exampleData;
  const overviewSnapshot=useMemo(()=>overviewData?exampleHoldingsSnapshot(overviewData,analysisEnd||undefined):null,[overviewData,analysisEnd]);
  const exampleSnapshot=useMemo(()=>exampleData?exampleHoldingsSnapshot(exampleData,analysisEnd||undefined):null,[exampleData,analysisEnd]);
  const holdings:Holding[]=useMemo(()=>isResearch&&overviewSnapshot?diversificationSeed.map(h=>({...h,value:overviewSnapshot.holdings.find(item=>item.ticker===h.ticker)?.value??0})):isAI&&overviewSnapshot?overviewSnapshot.holdings.map(h=>({...h,name:aiPortfolioSeed.find(s=>s.ticker===h.ticker)?.name??h.ticker,sector:aiPortfolioSeed.find(s=>s.ticker===h.ticker)?.sector??"Cash",beta:0,vol:0,risk:0})):isExample&&exampleSnapshot?exampleSnapshot.holdings.map(h=>{const meta=stockCatalog.find(item=>item[0]===h.ticker);return {...h,name:meta?.[1]??"Cash",sector:meta?.[2]??"Cash",beta:0,vol:0,risk:0}}):customHoldings,[isResearch,isAI,overviewSnapshot,isExample,exampleSnapshot,customHoldings]);
  const defaultExampleBaseline=useMemo(()=>{const snapshot=exampleData?exampleHoldingsSnapshot(exampleData):null;return snapshot?snapshot.holdings.map(h=>{const meta=stockCatalog.find(item=>item[0]===h.ticker);return {...h,name:meta?.[1]??"Cash",sector:meta?.[2]??"Cash",beta:0,vol:0,risk:0}}):baselineHoldings},[exampleData,baselineHoldings]);
  const comparisonHoldings=isExample?(baselineHoldings.some(h=>h.ticker!=="CASH"&&h.value>0)?baselineHoldings:defaultExampleBaseline):baselineHoldings;

  const total = holdings.reduce((s, h) => s + h.value, 0);
  const invested = holdings.filter(h => h.ticker !== "CASH").reduce((s, h) => s + h.value, 0);
  const longExposure=holdings.filter(h=>h.ticker!=="CASH").reduce((sum,h)=>sum+Math.max(0,h.value),0);
  const shortExposure=holdings.filter(h=>h.ticker!=="CASH").reduce((sum,h)=>sum+Math.max(0,-h.value),0);
  const grossExposure=longExposure+shortExposure;
  const hasShort=shortExposure>.5;
  const analysisWindow = useMemo(() => ({ startDate: analysisStart || undefined, endDate: analysisEnd || undefined }), [analysisStart, analysisEnd]);
  const analytics = useMemo(() => marketData ? buildAnalytics(marketData, holdings, analysisWindow) : null, [marketData, holdings, analysisWindow]);
  const factorModel = useMemo(() => marketData && analytics ? buildFactorModel(marketData, analytics, total) : null, [marketData, analytics, total]);
  const portfolioDecomposition = useMemo(() => marketData && analytics ? buildPortfolioDecomposition(marketData, analytics) : null, [marketData, analytics]);
  const deferredStrategyConfig=useDeferredValue(appliedStrategyConfig);
  const [testRuns,setTestRuns]=useState<HindsightRun[]>([]);
  const [selectedTest,setSelectedTest]=useState("");
  const [comparisonView,setComparisonView]=useState<ComparisonView>("Allocation & forecast");
  useEffect(()=>{try {setTestRuns(readHindsightRuns(localStorage.getItem(historyRunStorage)));} catch {}},[]);
  function updateTestRuns(next:HindsightRun[]){setTestRuns(next);setSelectedTest(next.at(-1)?.id??"");setComparisonView("Strategy tests");}
  function reviewTest(id:string){setSelectedTest(id);setComparisonView("Strategy tests");setView("Compare");}
  const [historyTestOpen,setHistoryTestOpen]=useState(false);
  const needsCovariance=!isPublishedFund&&!isArchivedPortfolio&&(view==="Overview"||view==="Risk Analysis"&&riskTab==="Risk & Correlation Forecast"||view==="Strategy Analysis"||view==="Compare"||view==="Optimizer");
  const optimizerWorkspaceActive=["Optimizer","Compare","Hedge Support","Strategy Analysis","Scenario Lab"].includes(view);
  const includeCandidates=view==="Optimizer"||view==="Compare";
  const riskAsOf=view==="Overview"&&overviewSnapshot?overviewSnapshot.date:analysisEnd||undefined;
  const covarianceForecast=useMemo(()=>marketData&&needsCovariance?buildCovarianceForecast(marketData,holdings,riskAsOf,includeCandidates):null,[marketData,holdings,riskAsOf,needsCovariance,includeCandidates]);
  const optimizerBaseForecast=useMemo(()=>!isPublishedFund&&!isArchivedPortfolio&&marketData&&optimizerWorkspaceActive?(includeCandidates?covarianceForecast:buildCovarianceForecast(marketData,holdings,analysisEnd||undefined,true)):null,[marketData,holdings,analysisEnd,optimizerWorkspaceActive,includeCandidates,covarianceForecast,isPublishedFund,isArchivedPortfolio]);
  const overviewRisk=useMemo(()=>{
    if(view!=="Overview"||!marketData||!covarianceForecast||!marketData.academicFactors||!(total>0))return {forecast:null,error:""};
    try{return {forecast:academicRisk(marketData,covarianceForecast,covarianceForecast.tickers.map(t=>(holdings.find(h=>h.ticker===t)?.value??0)/total),marketData.academicFactors,undefined,[],null,defaultForecastOptions).forecast,error:""};}
    catch(e){return {forecast:null,error:(e as Error).message};}
  },[view,marketData,covarianceForecast,holdings,total]);
  const overviewRiskSummary=!isPublishedFund&&<CompactRiskSummary forecast={overviewRisk.forecast} error={overviewRisk.error} weights={Object.fromEntries(holdings.filter(h=>h.ticker!=="CASH").map(h=>[h.ticker,h.value/total]))} capital={total} onSelectTicker={setSelectedTicker} onMethodology={()=>{setView("Methodology");setTimeout(()=>document.getElementById("about-risk-summary")?.scrollIntoView({behavior:"smooth"}),0);}}/>;
  const riskTargetSnapshot=useMemo(()=>view==="Strategy Analysis"&&marketData&&covarianceForecast&&!hasShort&&!isPublishedFund?buildRiskTargetSnapshot(marketData,holdings,covarianceForecast,{targetVolatility:strategyTargetVolatility,targetBeta:strategyTargetBeta,maxPosition:strategyMaxPosition}):null,[view,marketData,holdings,covarianceForecast,hasShort,isPublishedFund,strategyTargetVolatility,strategyTargetBeta,strategyMaxPosition]);
  const strategyAnalytics = useMemo(() => marketData && !hasShort && !isPublishedFund && view==="Strategy Analysis" ? buildRiskTargetStrategy(marketData, holdings, { ...deferredStrategyConfig, startDate: analysisStart || undefined, endDate: analysisEnd || undefined, lookback: 126, transactionCostBps: 10 }) : null, [marketData, holdings, hasShort, isPublishedFund,view, deferredStrategyConfig, analysisStart, analysisEnd]);
  const strategyBacktestUpdating=deferredStrategyConfig!==appliedStrategyConfig;
  const strategyHasPendingChanges=strategyFrequency!==appliedStrategyConfig.frequency||strategyTargetVolatility!==appliedStrategyConfig.targetVolatility||strategyTargetBeta!==appliedStrategyConfig.targetBeta||strategyMaxPosition!==appliedStrategyConfig.maxPosition;
  const selectedHolding = useMemo(() => holdings.find((holding) => holding.ticker === selectedTicker) ?? null, [holdings, selectedTicker]);
  const securityAnalytics = useMemo(() => marketData && analytics && selectedTicker ? buildSecurityDrilldown(marketData, analytics, selectedTicker) : null, [marketData, analytics, selectedTicker]);
  const securityHistory = useMemo(() => marketData && securityAnalytics && selectedTicker ? securityHoldingHistory(marketData, overviewData, selectedTicker, securityAnalytics.dates[0], securityAnalytics.dates.at(-1)!) : null, [marketData, overviewData, securityAnalytics, selectedTicker]);
  function openSecurityMethodology() { setSelectedTicker(null); setView("Methodology"); setTimeout(() => document.getElementById("about-security")?.scrollIntoView({behavior:"smooth"}), 0); }
  const missingHoldings=marketData?.missingHoldings??[];

  const tickerKey = isExample?exampleUniverse.join("|"):[...new Set([...customHoldings, ...baselineHoldings].map((holding) => holding.ticker))].join("|");
  const loadMarketData = useCallback(async () => {
    const request=++marketRequest.current;
    if(!routeReady)return;
    if(isArchivedPortfolio){setMarketData(null);setDataError(null);setLoading(false);return;}
    setLoading(true); setMarketData(null); setDataError(null); setDataErrorKind("connection");
    try {
      const requested = tickerKey.split("|").filter(Boolean);
      const universe = priceUniverse(requested);
      const supplied = universe.filter(t => uploadedPrices?.series[normalizeYahooSymbol(t)]);
      const [response,factorResponse] = await Promise.all([
        fetch("/api/market-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tickers: requested, supplied, years: isResearch ? Math.max(5,new Date().getUTCFullYear()-2020) : isExample ? 5 : 10 }) }),
        fetch("/api/academic-factors")
      ]);
      const [rawPayload,published] = await Promise.all([response.json(),factorResponse.json()]);
      if(!factorResponse.ok)throw Error(published.error||"Published factors are unavailable. Retry to restore the common analysis period.");
      const payload = rawPayload.error?rawPayload as MarketPayload:withPublishedFactors(withUploadedPrices(rawPayload,uploadedPrices,universe),published);
      if(request!==marketRequest.current)return;
      if (!response.ok || payload.error) {
        setDataErrorKind(response.status >= 400 && response.status < 500 && response.status !== 429 ? "request" : "connection");
        throw new Error(payload.error || "Market data request failed.");
      }
      const availableEnd = [payload.asOf || payload.series.SPY?.points.at(-1)?.date || "", ...(isResearch?[diversificationThrough]:[])].sort()[0];
      const availableStart = payload.factorStartDate || payload.series.SPY?.points[0]?.date || "";
      const defaultStartDate = new Date(`${availableEnd}T00:00:00Z`);
      defaultStartDate.setUTCFullYear(defaultStartDate.getUTCFullYear() - 3);
      const defaultStart = defaultStartDate.toISOString().slice(0,10);
      setAnalysisEnd((current) => current && current <= availableEnd ? current : availableEnd);
      setAnalysisStart((current) => current && current >= availableStart && current < availableEnd ? current : (defaultStart < availableStart ? availableStart : defaultStart));
      setMarketData(payload);
    } catch (error) {
      if(request!==marketRequest.current)return;
      setDataError(error instanceof Error ? error.message : "Unable to load Yahoo Finance data.");
    } finally { if(request===marketRequest.current)setLoading(false); }
  }, [tickerKey,isArchivedPortfolio,isExample,isResearch,routeReady,uploadedPrices]);

  // Synchronize the current ticker set with the external market-data service.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadMarketData(); }, [loadMarketData]);
  useEffect(() => {
    if (!selectedTicker || view === "Security Analysis") return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedTicker(null); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedTicker, view]);
  useEffect(() => {
    if(!editing)return;
    const frame=requestAnimationFrame(()=>editorRef.current?.scrollIntoView({behavior:"smooth",block:"start"}));
    return()=>cancelAnimationFrame(frame);
  },[editing]);

  function applySecurityValue(items: Holding[], ticker: string, requestedValue: number) {
    if(ticker==="CASH")return items;
    const targetValue=Number.isFinite(requestedValue)?requestedValue:0;
    const currentValue=items.find(item=>item.ticker===ticker)?.value??0;
    const delta=targetValue-currentValue;
    const hasCash=items.some(item=>item.ticker==="CASH");
    const next=items.map(item=>item.ticker===ticker?{...item,value:targetValue}:item.ticker==="CASH"?{...item,value:item.value-delta}:item);
    return hasCash?next:[...next,{ticker:"CASH",name:"Cash (residual)",sector:"Cash",value:-delta,beta:0,vol:0,risk:0}];
  }
  function updateValue(ticker: string, value: number) { setHoldings(items=>applySecurityValue(items,ticker,value)); }
  function updateWeight(ticker: string, percent: number) { setHoldings(items => {
    const portfolioTotal=items.reduce((sum,item)=>sum+item.value,0); if(portfolioTotal<=0)return items;
    const targetWeight=(Number.isFinite(percent)?percent:0)/100;
    return applySecurityValue(items,ticker,portfolioTotal*targetWeight);
  }); }
  function normalizeInvested(){setHoldings(items=>{const portfolioTotal=items.reduce((sum,item)=>sum+item.value,0);const securities=items.filter(item=>item.ticker!=="CASH");const signed=securities.reduce((sum,item)=>sum+item.value,0);const gross=securities.reduce((sum,item)=>sum+Math.abs(item.value),0);const containsShort=securities.some(item=>item.value<0);if(portfolioTotal<=0)return items;if(containsShort){if(gross<=0)return items;const scale=portfolioTotal*2/gross;const scaled=securities.map(item=>({...item,value:item.value*scale}));const net=scaled.reduce((sum,item)=>sum+item.value,0);return [...scaled,{ticker:"CASH",name:"Cash and collateral",sector:"Cash",value:portfolioTotal-net,beta:0,vol:0,risk:0}]}if(signed<=0)return items;const scale=portfolioTotal/signed;return items.map(item=>item.ticker==="CASH"?{...item,value:0}:{...item,value:item.value*scale})})}
  function updateTicker(previous: string, ticker: string) { const next=ticker.toUpperCase().trim(); if(next) setHoldings(items=>items.map(item=>item.ticker===previous?{...item,ticker:next,name:item.name===previous?next:item.name}:item)); }
  function updateName(ticker: string, name: string) { setHoldings(items=>items.map(item=>item.ticker===ticker?{...item,name:name.trim()||ticker}:item)); }
  function remove(ticker: string) { if(ticker==="CASH")return;setHoldings(items=>{const removed=items.find(item=>item.ticker===ticker)?.value??0;const remaining=items.filter(item=>item.ticker!==ticker);return remaining.some(item=>item.ticker==="CASH")?remaining.map(item=>item.ticker==="CASH"?{...item,value:item.value+removed}:item):[...remaining,{ticker:"CASH",name:"Cash (residual)",sector:"Cash",value:removed,beta:0,vol:0,risk:0}]}); }
  function addSecurity(rawTicker:string) {const ticker=rawTicker.trim().toUpperCase();if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker)){setPortfolioError("Enter a valid US ticker symbol.");return}if(holdings.some(item=>item.ticker===ticker)){setPortfolioError(`${ticker} is already in the portfolio.`);return}const match=stockCatalog.find(item=>item[0]===ticker);const added:Holding={ticker,name:match?.[1]??ticker,sector:match?.[2]??"Unclassified",value:0,beta:1,vol:25,risk:2};setHoldings(items=>[...items.filter(item=>item.ticker!=="CASH"),added,...items.filter(item=>item.ticker==="CASH")]);setAddingSecurity(false);setSecuritySearch("");setPortfolioError(null)}
  function saveBaseline(){setBaselineHoldings(holdings.map(item=>({...item})));}
  function loadDemo(key:DemoKey){const url=new URL(window.location.href);url.searchParams.set("portfolio",key);window.history.replaceState(null,"",url);setExampleFirstMonth("");setAnalysisEnd("");setAnalysisStart("");const next=key==="diversification"?diversificationSeed:key==="ai"?aiPortfolioSeed:key==="published-market-neutral"?publishedMarketNeutralSeed:key==="published-dow"?publishedDowSeed:key==="example"?exampleSeed:equitySeed;setDemoKey(key);setHoldings(next.map(item=>({...item})));setBaselineHoldings(next.map(item=>({...item})));setPortfolioSource("demo");setPortfolioName(key==="diversification"?diversificationName:key==="ai"?"AI Theme Portfolio":key==="published-market-neutral"?"AQR Equity Market Neutral":key==="published-dow"?"Published Dow Strategy":key==="example"?"US Equity Portfolio":"US Equity Portfolio");setPortfolioError(null);setSelectedTicker(null);setEditing(false)}
  useEffect(()=>{const key=new URLSearchParams(window.location.search).get("portfolio");if(key==="ai"||key==="example")loadDemo(key);setRouteReady(true);},[]);
  function resetDemo(){loadDemo(demoKey)}
  async function upload(file: File, kind: CsvKind) {
    if (file.size > 25_000_000) throw Error("Use a CSV under 25 MB.");
    const text = await file.text();
    const fingerprint=async()=>{
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
      return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
    };
    if (kind==="forecasts") {
      const id=await fingerprint();
      const book = parseForecastBook(text,file.name,id);
      setForecastBook(book);
      setOptimizerProposal(null);
      setImportNotice(`${book.count} dated forecasts loaded. Select Maximum expected Sharpe in Optimizer to use them.`);
      return;
    }
    if (kind==="prices") {
      const data = parsePrices(text,file.name);
      setUploadedPrices(data);
      setOptimizerProposal(null);
      setImportNotice(`Adjusted prices loaded for ${Object.keys(data.series).length} tickers. Other tickers use Yahoo.`);
      return;
    }
    const bundle=parseHoldingsBundle(text,file.name,await fingerprint());
    if (bundle.book) setForecastBook(bundle.book);
    setImportNotice(bundle.book?`Holdings and ${bundle.book.count} dated forecasts loaded.`:"");
    setOptimizerProposal(null);
    const portfolio = bundle.holdings.map(h => ({...h, beta: h.ticker === "CASH" ? 0 : 1, vol: 25, risk: 0}));
    setHoldings(portfolio);
    setBaselineHoldings(portfolio.map(item => ({...item})));
    setEditing(true);
    setPortfolioSource("uploaded");
    setPortfolioName(file.name.replace(/\.csv$/i, ""));
    setPortfolioError(null);
    setView("Overview");
  }

  function openEventCorrelations(startDate:string,endDate:string){setAnalysisStart(startDate);setAnalysisEnd(endDate);setRiskTab("Correlations");setView("Risk Analysis")}
  const availableStartDate = marketData?.factorStartDate ?? marketData?.series.SPY?.points[0]?.date ?? "";
  const availableEndDate = [marketData?.asOf ?? marketData?.series.SPY?.points.at(-1)?.date ?? "", ...(isResearch?[diversificationThrough]:[])].sort()[0];
  const viewCopy: Record<View, [string, string]> = {
    "Hedge Support": ["Hedge Support", "Compare individual ETF overlays and validate a dated hedge rule."],
    "Overview": ["See what is driving the portfolio", "Separate performance associated with market, style and sector factors from the idiosyncratic return that remains."],
    "Compare": ["Portfolio comparison", "Compare your current allocation with an editable alternative across weights, risk, factors and historical performance."],
    "Optimizer": ["Portfolio optimizer", "Set an objective and constraints, inspect a proposed allocation, then compare its effects."],
    "Strategy Analysis": ["Risk Targeting", "A fixed CM-IEWMA allocation rule for long-only stocks and cash."],
    "Risk Analysis": ["Risk analysis", "Understand factor exposure, position-level risk and changing correlations in one workspace."],
    "Security Analysis": ["Security analysis", "Select a holding to examine its return decomposition, factor loadings and relationship to the current portfolio."],
    "Performance": ["Performance analysis", "Review observed returns, historical events and factor-driven performance attribution."],
    "Scenario Lab": ["Scenario lab", "Stress the portfolio with explicit assumptions or observed historical periods."],
    "Methodology": ["Using FactorScope", "Portfolio setup, metric definitions and the methodology behind the results."],
    "Project Brief": ["Project brief", "The problem, product decisions and quantitative framework behind FactorScope."],
  };
  const primarySection = view === "Overview" || view === "Performance" || view === "Risk Analysis" || view === "Security Analysis" ? "Portfolio & Risk" : view === "Compare" || view === "Optimizer" || view === "Strategy Analysis" || view === "Hedge Support" || view === "Scenario Lab" ? "Strategy Lab" : "About";
  const portfolioRiskTab = view === "Overview" ? "Overview" : view === "Performance" ? "Events" : view === "Security Analysis" ? "Security" : riskTab;
  const strategyTab = view === "Hedge Support" ? "Hedge Support" : view === "Optimizer" ? "Optimizer" : view === "Compare" ? "Compare" : view === "Strategy Analysis" ? "Risk Targeting" : "Scenarios";
  const aboutTab = view === "Project Brief" ? "Project Brief" : "Methodology";
  const isStatisticalView=view==="Risk Analysis"&&riskTab==="Statistical Model";
  const isCovarianceView=view==="Risk Analysis"&&riskTab==="Risk & Correlation Forecast";
  const displayedViewCopy:[string,string]=isStatisticalView?["Statistical factor exposure","Understand your portfolio’s statistical factor relationships and sources of risk."]:isCovarianceView?["Risk & correlation forecast","Inspect the next-session CM-IEWMA covariance forecast used by portfolio risk and Strategy Lab."]:viewCopy[view];

  const exampleWorkspace=loading||isResearch&&!account&&!accountError||isAI&&!aiMetadata&&!aiCoverageError?<DataLoading/>:marketData&&overviewData&&overviewSnapshot?<ExamplePortfolio stockNames={overviewStockNames} riskSummary={overviewRiskSummary} key={demoKey} portfolioName={portfolioName} fixedCosts={isResearch} isAI={isAI} sectors={isResearch?Object.fromEntries(diversificationSeed.map(h=>[h.ticker,h.sector])):isAI?Object.fromEntries(aiPortfolioSeed.map(h=>[h.ticker,h.sector])):exampleSectors} payload={marketData} example={overviewData} firstMonth={exampleMonth} setFirstMonth={month=>{setExampleFirstMonth(month);setAnalysisStart(`${month}-01`);setAnalysisEnd(availableEndDate)}} cost={executionCostBps} setCost={setExecutionCostBps} selectedDate={overviewSnapshot.date} setSelectedDate={setAnalysisEnd} onSelectTicker={setSelectedTicker} renderDecomposition={d=><DecompositionChart decomposition={d}/>}/>:<section className="data-state"><div><strong>{dataError?"Portfolio data unavailable":isAI?"No shared price history in this range":"No complete months in this range"}</strong><p>{(dataError||accountError||aiCoverageError||aiResult.error)||"Choose the default period to restore portfolio history."}</p><button onClick={()=>{setExampleFirstMonth("");setAnalysisEnd(availableEndDate);if(accountError)setAccountRetry(n=>n+1);if(aiCoverageError)setAiCoverageRetry(n=>n+1);if(dataError)void loadMarketData();}}>Restore portfolio</button></div></section>;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brandmark">F</span><span>FactorScope</span></div>
        <nav className="primary-navigation" aria-label="Primary navigation">
          <button onClick={()=>setView("Overview")} aria-current={primarySection==="Portfolio & Risk"?"page":undefined} className={primarySection==="Portfolio & Risk"?"active":""}>Portfolio &amp; Risk</button>
          <button disabled={isArchivedPortfolio} onClick={()=>setView("Compare")} aria-current={primarySection==="Strategy Lab"?"page":undefined} className={primarySection==="Strategy Lab"?"active":""}>Strategy Lab</button>
          <button onClick={()=>setView("Methodology")} aria-current={primarySection==="About"?"page":undefined} className={primarySection==="About"?"active":""}>About</button>
        </nav>
        <div className="top-meta">{isArchivedPortfolio?<>Published archive · through 2026-04-27 <b>•</b> Paper simulation</>:<><span className={`live-dot ${dataError ? "error-dot" : missingHoldings.length ? "warning-dot" : ""}`} /> {loading ? "Loading Yahoo data" : dataError ? dataErrorKind === "request" ? "Invalid data request" : "Data connection issue" : missingHoldings.length ? `${missingHoldings.length} ticker${missingHoldings.length>1?"s":""} unavailable` : `${uploadedPrices && Object.values(marketData?.series??{}).some(s=>s.exchange==="Uploaded") ? "Custom prices" : "Yahoo prices"} + French factors · through ${marketData?.asOf ?? "latest"}`} <b>•</b> Daily adjusted</>} <div className="avatar">FS</div></div>
      </header>

      <section className="portfolio-toolbar" aria-label="Current portfolio">
        <label className="portfolio-switcher"><select aria-label="Choose portfolio" value={portfolioSource==="demo"?demoKey:"uploaded"} onChange={event=>event.target.value!=="uploaded"&&loadDemo(event.target.value as DemoKey)}><option value="diversification">{diversificationName}</option><option value="example">US Equity Portfolio</option><option value="ai">AI Theme Portfolio</option>{portfolioSource==="uploaded"&&<option value="uploaded">Uploaded portfolio</option>}</select></label>
        <div className="toolbar-dates">{(isCovarianceView||view==="Optimizer"||view==="Hedge Support")?<div className="date-control covariance-date-control"><span>{view==="Optimizer"?"OPTIMIZATION AS OF":"FORECAST AS OF"}</span><label><small>DATE</small><input type="date" aria-label="Risk & correlation forecast date" min={availableStartDate} max={availableEndDate} value={analysisEnd} disabled={!availableEndDate} onChange={(event)=>setAnalysisEnd(event.target.value)} /></label></div>:!(view==="Overview"&&(isResearch||isAI||isExample))&&!isStatisticalView && primarySection !== "About" && view !== "Compare" && !(view === "Performance" && performanceTab === "Event Analysis") && <div className="date-control"><span>ANALYSIS PERIOD</span><label><small>FROM</small><input type="date" aria-label="Analysis start date" min={availableStartDate} max={analysisEnd || availableEndDate} value={analysisStart} disabled={!availableStartDate} onChange={(event)=>setAnalysisStart(event.target.value)} /></label><i>→</i><label><small>TO</small><input type="date" aria-label="Analysis end date" min={analysisStart || availableStartDate} max={availableEndDate} value={analysisEnd} disabled={!availableEndDate} onChange={(event)=>setAnalysisEnd(event.target.value)} /></label></div>}</div>
        <strong className="toolbar-value">{money(isAI&&view==="Overview"&&overviewSnapshot?overviewSnapshot.nav:total)}</strong>
        <span className="toolbar-holdings">{(isAI&&view==="Overview"&&overviewSnapshot?overviewSnapshot.holdings:holdings).filter(h=>h.ticker!=="CASH"&&h.value!==0).length} positions · USD{isExample&&exampleSnapshot?` · ${exampleSnapshot.date}`:""}{hasShort?` · ${(grossExposure/Math.max(total,1)*100).toFixed(0)}% gross`:""}</span>
        <div className="portfolio-tools">
          {primarySection==="Strategy Lab"&&<button onClick={()=>downloadHoldings(overviewData,holdings,portfolioName,analysisEnd)}>Export holdings ↓</button>}
          {!isPublishedFund&&<button onClick={()=>{if(isReadOnlyPortfolio){setHoldings(holdings.map(h=>({...h})));setBaselineHoldings(holdings.map(h=>({...h})));setPortfolioSource("uploaded");setPortfolioName("My portfolio");setView("Optimizer");setEditing(true);}else setEditing(current=>!current);}}>{isReadOnlyPortfolio?"Customize portfolio":editing?"Close editor":"Edit portfolio"}</button>}
          <button type="button" onClick={()=>openUpload("holdings")}><Icon name="upload"/>Upload CSV</button>
          <button onClick={resetDemo}>Reset demo</button>
        </div>
      </section>

      {importNotice&&<div className="csv-import-status" role="status">{importNotice}<button aria-label="Dismiss upload status" onClick={()=>setImportNotice("")}>×</button></div>}
      <CsvUploadDialog initialKind={csvKind} loaded={{forecasts:forecastBook?.name,prices:uploadedPrices?.name}} onRemove={removeImport} open={csvUploadOpen} onClose={()=>setCsvUploadOpen(false)} onGuide={openCsvGuide} onUpload={upload}/>

      <section className="workspace">
        {primarySection === "Portfolio & Risk" && <div className="section-tabs" role="tablist" aria-label="Portfolio and risk views">
          {(["Overview","Factors","Statistical Model","Risk & Correlation Forecast","Positions","Correlations","Security","Events"] as const).filter(tab=>tab!=="Events"||!(isResearch||isAI||isExample||isArchivedPortfolio)).map(tab=><button key={tab} role="tab" aria-selected={portfolioRiskTab===tab} disabled={isArchivedPortfolio&&tab!=="Overview"} className={portfolioRiskTab===tab?"active":""} onClick={()=>{
            if(tab==="Overview")setView("Overview");
            else if(tab==="Events"){setView("Performance");setPerformanceTab("Event Analysis")}
            else if(tab==="Security"){setView("Security Analysis");if(!selectedTicker)setSelectedTicker(holdings.find(item=>item.ticker!=="CASH")?.ticker??null)}
            else{setView("Risk Analysis");setRiskTab(tab)}
          }}>{tab}</button>)}
        </div>}
        {isArchivedPortfolio&&primarySection!=="About"?<PublishedDowPortfolio/>:(isResearch||isExample||isAI)&&view==="Overview"?exampleWorkspace:<>
        {editing && !isPublishedFund && !isReadOnlyPortfolio && <div className="editor-panel" ref={editorRef}>
          <div className="panel-head"><div><span className="kicker">PORTFOLIO BUILDER</span><h2>Edit positions</h2></div><div className="panel-actions"><button className="secondary-action" onClick={saveBaseline}>Save current as baseline</button><button className="secondary-action" onClick={normalizeInvested}>{hasShort?"Normalize to 200% gross":"Normalize invested to 100%"}</button><button onClick={()=>setAddingSecurity(current=>!current)}><Icon name="plus" /> Add security</button></div></div>
          {addingSecurity&&<div className="security-picker"><label><span>SEARCH BY TICKER OR COMPANY</span><input autoFocus value={securitySearch} onChange={event=>setSecuritySearch(event.target.value)} onKeyDown={event=>{if(event.key==="Enter")addSecurity(securitySearch)}} placeholder="Try META, Broadcom or JPMorgan"/></label><div className="security-picker-results">{stockCatalog.filter(item=>!holdings.some(holding=>holding.ticker===item[0])&&(!securitySearch.trim()||`${item[0]} ${item[1]}`.toLowerCase().includes(securitySearch.trim().toLowerCase()))).slice(0,8).map(item=><button key={item[0]} onClick={()=>addSecurity(item[0])}><strong>{item[0]}</strong><span>{item[1]}</span><em>{item[2]}</em></button>)}{securitySearch.trim()&&!stockCatalog.some(item=>item[0]===securitySearch.trim().toUpperCase())&&<button className="add-custom-security" onClick={()=>addSecurity(securitySearch)}><strong>ADD {securitySearch.trim().toUpperCase()}</strong><span>Use typed Yahoo Finance ticker</span><em>Verify after loading</em></button>}</div></div>}
          <div className="editor-grid"><span>TICKER</span><span>NAME</span><span>MARKET VALUE</span><span>WEIGHT</span><span />
            {holdings.map((h,index) => {const isCash=h.ticker==="CASH";return <div className={`edit-row ${isCash?"cash-row":""}`} key={`${h.ticker}-${index}`}><input className="ticker-input" defaultValue={h.ticker} disabled={isCash} onBlur={e=>updateTicker(h.ticker,e.target.value)}/><input className="name-input" value={isCash?(hasShort?"Cash and collateral":"Cash (residual)"):h.name} disabled={isCash} onChange={e=>updateName(h.ticker,e.target.value)}/><label>$ <input value={Math.round(h.value*100)/100} readOnly={isCash} onChange={e => updateValue(h.ticker, Number(e.target.value))} /></label><label className="weight-field"><input key={`${h.ticker}-${(h.value/Math.max(total,1)).toFixed(6)}`} value={isCash?(h.value/Math.max(total,1)*100).toFixed(2):undefined} defaultValue={isCash?undefined:(h.value / Math.max(total,1) * 100).toFixed(2)} readOnly={isCash} onBlur={e=>updateWeight(h.ticker,Number(e.target.value))} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}} aria-label={`${h.ticker} portfolio weight`}/><span>%</span>{!isCash&&<button type="button" className={`position-side ${h.value<0?"is-short":""}`} aria-label={`Change ${h.ticker} position side`} onClick={()=>updateValue(h.ticker,h.value<0?Math.abs(h.value):-(Math.abs(h.value)||total*.01))}>{h.value<0?"Short":"Long"}</button>}</label><button aria-label={`Remove ${h.ticker}`} disabled={isCash} onClick={() => remove(h.ticker)}>×</button></div>})}
          </div>{hasShort?<><div className="allocation-summary exposure-summary"><span><b>LONG</b>{(longExposure/Math.max(total,1)*100).toFixed(1)}%</span><span><b>SHORT</b>{(shortExposure/Math.max(total,1)*100).toFixed(1)}%</span><span><b>GROSS</b>{(grossExposure/Math.max(total,1)*100).toFixed(1)}%</span><span><b>NET</b>{(invested/Math.max(total,1)*100).toFixed(1)}%</span><span><b>CASH / COLLATERAL</b>{money(total-invested)}</span></div><div className="cost-assumptions"><label><span>EXECUTION COST</span><input type="number" min="0" step="1" value={executionCostBps} onChange={event=>setExecutionCostBps(Math.max(0,Number(event.target.value)||0))}/><b>bps</b></label><label><span>SHORT BORROW</span><input type="number" min="0" step=".1" value={shortBorrowRate} onChange={event=>setShortBorrowRate(Math.max(0,Number(event.target.value)||0))}/><b>% p.a.</b></label></div></>:<div className="allocation-summary"><span><b>INVESTED</b>{(invested/Math.max(total,1)*100).toFixed(1)}%</span><span className={(total-invested)<0?"leveraged":""}><b>{(total-invested)<0?"BORROWED CASH":"CASH RESIDUAL"}</b>{money(total-invested)} · {((total-invested)/Math.max(total,1)*100).toFixed(1)}%</span></div>}<div className={`editor-foot ${portfolioError?"editor-error":""}`}>{portfolioError??(hasShort?"Positive values are long positions; negative values are shorts. Dollar or weight edits change only that security and cash/collateral. Costs are explicit assumptions, not embedded in Yahoo prices.":"Changing a security’s dollars or weight changes only that position and the cash residual. Other security weights remain untouched. Negative cash represents an over-allocated portfolio; normalize only when you choose to.")}</div>
        </div>}

        {(dataError||missingHoldings.length>0)&&<div className={`prototype-note ${dataError ? "prototype-error" : missingHoldings.length ? "prototype-warning" : ""}`}><span>{dataError ? dataErrorKind === "request" ? "INVALID REQUEST" : "CONNECTION ISSUE" : missingHoldings.length ? "PARTIAL DATA" : "LIVE DEMO"}</span><p>{dataError ? dataErrorKind === "request" ? dataError : `${dataError} The interface remains available; retry the connection when ready.` : missingHoldings.length ? `No usable Yahoo history for ${missingHoldings.join(", ")}. Analytics exclude those positions and retain their value in portfolio cash.` : `USD portfolio analytics calculated from Yahoo Finance daily adjusted prices${marketData?.asOf ? ` through ${marketData.asOf}` : ""}.`}</p>{dataError && <button onClick={loadMarketData}>Retry</button>}</div>}
        <div className={primarySection === "About" ? "page-head" : "sr-only"}>
          <div className="page-heading-copy"><span className="kicker">{view === "Overview" ? "LIVE PORTFOLIO INTELLIGENCE" : `FACTORSCOPE / ${primarySection.toUpperCase()}`}</span><h1>{displayedViewCopy[0]}</h1><p>{displayedViewCopy[1]}</p></div>

        </div>


        {primarySection === "Strategy Lab" && <div className="section-tabs" role="tablist" aria-label="Strategy lab views">{(["Compare","Optimizer","Hedge Support","Risk Targeting","Scenarios"] as const).map(tab=><button key={tab} role="tab" aria-selected={strategyTab===tab} className={strategyTab===tab?"active":""} onClick={()=>setView(tab==="Hedge Support"?"Hedge Support":tab==="Optimizer"?"Optimizer":tab==="Compare"?"Compare":tab==="Risk Targeting"?"Strategy Analysis":"Scenario Lab")}>{tab}</button>)}</div>}
        {primarySection === "About" && <div className="section-tabs" role="tablist" aria-label="About FactorScope">{(["Methodology","Project Brief"] as const).map(tab=><button key={tab} role="tab" aria-selected={aboutTab===tab} className={aboutTab===tab?"active":""} onClick={()=>setView(tab)}>{tab==="Methodology"?"Guide & methodology":tab}</button>)}</div>}

        {isPublishedFund && <PublishedFundContext />}
        {primarySection!=="About" && loading && !analytics && <DataLoading />}
        {primarySection!=="About" && !loading && !analytics && !dataError && <DataUnavailable />}
        {!loading && analytics && !factorModel && ((view === "Risk Analysis"&&riskTab!=="Risk & Correlation Forecast") || view === "Performance") && <FactorModelUnavailable />}
        {view === "Overview" && analytics && <Overview riskSummary={overviewRiskSummary} total={total} invested={invested} holdings={holdings} analytics={analytics} decomposition={portfolioDecomposition} onSelectTicker={setSelectedTicker} executionCostBps={executionCostBps} shortBorrowRate={shortBorrowRate} publishedFund={isPublishedFund} />}
        {view === "Compare" && analytics && marketData && (!(isResearch||isAI||isExample)||overviewData) && <PortfolioComparisonWorkspace comparisonView={comparisonView} setComparisonView={setComparisonView} testPanel={<HistoryTestComparison runs={testRuns} selectedId={selectedTest} onSelect={setSelectedTest} reference={overviewData?.analytics??analytics} payload={marketData} renderChart={(dates,test,original,testName,originalName)=><PerformanceChart key={selectedTest+originalName} portfolio={test} benchmark={original} dates={dates} startDate={dates[0]} endDate={dates.at(-1)!} primaryLabel={testName} secondaryLabel={originalName} large definition="Growth of $1 from the first close of the test. The tested strategy includes its executed trades and configured costs."/>}/>} onHistoricalTest={()=>{setHistoryTestOpen(true);setView("Optimizer");}} onAdopt={weights=>{const stocks=holdings.filter(h=>h.ticker!=="CASH").map(h=>({...h,value:total*(weights[h.ticker]??0)}));setHoldings([...stocks,{ticker:"CASH",name:"Cash and collateral",sector:"Cash",value:total-stocks.reduce((s,h)=>s+h.value,0),beta:0,vol:0,risk:0}]);setPortfolioSource("uploaded");setPortfolioName("My portfolio");setView("Overview");}} key={`${demoKey}-${portfolioSource}-${optimizerProposal?.signature===holdings.map(h=>`${h.ticker}:${h.value}`).join("|")?optimizerProposal.id:"manual"}`} initialWeights={optimizerProposal?.signature===holdings.map(h=>`${h.ticker}:${h.value}`).join("|")?optimizerProposal.weights:undefined} constructionSnapshot={optimizerProposal?.signature===holdings.map(h=>`${h.ticker}:${h.value}`).join("|")?optimizerProposal.snapshot:undefined} holdings={holdings} savedHoldings={comparisonHoldings} payload={marketData} reference={overviewData?.analytics ?? analytics} baselineHistory={overviewData} historyMode={isResearch?"weekly":isAI?"daily":"monthly"} historyCostBps={isResearch?5:executionCostBps} onMethodology={()=>{setView("Methodology");setTimeout(()=>document.getElementById("about-strategy")?.scrollIntoView({behavior:"smooth"}),0);}} forecast={covarianceForecast} onSelectTicker={setSelectedTicker} renderPerformance={(current,alternative)=><PerformanceChart portfolio={current.curve} benchmark={alternative.curve} dates={current.dates} startDate={current.startDate} endDate={current.endDate} large primaryLabel="Portfolio history" secondaryLabel="Replayed sizing" definition="Growth of $1 using one set of sizing choices across past holdings. The optimizer is not rerun at historical dates. This is separate from a historical optimizer test."/>}/>}
        {view === "Strategy Analysis" && marketData && (isPublishedFund?<section className="data-state"><div><strong>The fund’s allocation is managed by AQR</strong><p>Daily underlying weights are not available here. Risk Targeting controls cannot change the fund’s historical trades. Choose the US Equity Portfolio to construct and inspect a dynamic allocation.</p></div></section>:hasShort?<section className="data-state"><div><strong>Risk Targeting is long-only</strong><p>Switch to the US Equity Portfolio demo or remove short positions. Portfolios with short positions can still be analyzed in Portfolio &amp; Risk, Compare and Scenarios.</p></div></section>:<StrategyAnalysis onHistoricalTest={()=>{setHistoryTestOpen(true);setView("Optimizer");}} strategy={strategyAnalytics} snapshot={riskTargetSnapshot} isUpdating={strategyBacktestUpdating} total={total} frequency={strategyFrequency} setFrequency={setStrategyFrequency} targetVolatility={strategyTargetVolatility} setTargetVolatility={setStrategyTargetVolatility} targetBeta={strategyTargetBeta} setTargetBeta={setStrategyTargetBeta} maxPosition={strategyMaxPosition} setMaxPosition={setStrategyMaxPosition} applied={deferredStrategyConfig} hasPendingChanges={strategyHasPendingChanges} onRunBacktest={()=>setAppliedStrategyConfig({frequency:strategyFrequency,targetVolatility:strategyTargetVolatility,targetBeta:strategyTargetBeta,maxPosition:strategyMaxPosition})} onResetDraft={()=>{setStrategyFrequency(appliedStrategyConfig.frequency);setStrategyTargetVolatility(appliedStrategyConfig.targetVolatility);setStrategyTargetBeta(appliedStrategyConfig.targetBeta);setStrategyMaxPosition(appliedStrategyConfig.maxPosition)}} onSelectTicker={setSelectedTicker} payload={marketData} startDate={analytics?.startDate??analysisStart} endDate={analytics?.endDate??analysisEnd} />)}
        {view === "Security Analysis" && analytics && <SecurityAnalysisWorkspace holdings={holdings} selectedTicker={selectedTicker} onSelectTicker={setSelectedTicker} security={securityAnalytics} portfolio={analytics} total={total} history={securityHistory} onMethodology={openSecurityMethodology} />}
        {view === "Hedge Support" && marketData && <HedgeSupport payload={marketData} holdings={holdings} history={overviewData} asOf={analysisEnd} onMethodology={()=>{setView("Methodology");setTimeout(()=>document.getElementById("about-hedges")?.scrollIntoView({behavior:"smooth"}),0);}}/>}
        {optimizerWorkspaceActive && marketData && <div hidden={view!=="Optimizer"}><PortfolioOptimizer useResearchLimits={isResearch} runs={testRuns} onRunsChange={updateTestRuns} onReviewRun={reviewTest} portfolioName={portfolioName} forecastBook={forecastBook} onUploadForecasts={()=>openUpload("forecasts")} historyTestOpen={historyTestOpen} onHistoryTestOpenChange={setHistoryTestOpen} history={overviewData} referenceHistory={overviewData?.analytics??analytics} key={`${optimizerBaseForecast?.asOf}-${holdings.map(h=>`${h.ticker}:${h.value}`).join("|")}`} holdings={holdings} payload={marketData} forecast={optimizerBaseForecast} riskEstimator={optimizerRiskEstimator} setRiskEstimator={setOptimizerRiskEstimator} onAsOfChange={setAnalysisEnd} onSelectTicker={setSelectedTicker} onApply={(weights,snapshot)=>{setComparisonView("Allocation & forecast");setOptimizerProposal({weights,snapshot,signature:holdings.map(h=>`${h.ticker}:${h.value}`).join("|"),id:Date.now()});setView("Compare");}}/></div>}
        {isStatisticalView && <StatisticalModel historyMethod={isResearch?"weekly-diversification":"monthly-hindsight"} maxDate={marketData?.asOf??""} historicalPortfolio={isResearch?researchData:isExample?exampleData:null} holdings={holdings} holdingsDate={isResearch?overviewSnapshot?.date??"":isAI?AI_PORTFOLIO_DATE:isExample?exampleSnapshot?.date??"":analysisEnd} portfolioName={portfolioName} isAI={isAI}/> }
        {view === "Risk Analysis" && !isStatisticalView && analytics && marketData && !(isPublishedFund&&(riskTab==="Risk & Correlation Forecast"||riskTab==="Correlations")) && <RiskWorkspace tab={riskTab} model={factorModel} total={total} holdings={holdings} analytics={analytics} payload={marketData} forecast={covarianceForecast} onSelectTicker={setSelectedTicker} />}
        {view === "Risk Analysis" && isPublishedFund && (riskTab==="Risk & Correlation Forecast"||riskTab==="Correlations") && <section className="data-state"><div><strong>Underlying holdings history is unavailable</strong><p>The published demo provides the fund’s return series. A cross-security covariance or correlation matrix requires the underlying security universe and dated positions. Use the US Equity Portfolio or an uploaded portfolio for these tools.</p></div></section>}
        {view === "Performance" && analytics && factorModel && marketData && <PerformanceWorkspace tab={performanceTab} setTab={setPerformanceTab} total={total} analytics={analytics} model={factorModel} payload={marketData} holdings={holdings} onSelectTicker={setSelectedTicker} onExploreCorrelations={openEventCorrelations} />}
        {view === "Scenario Lab" && analytics && marketData && <ScenarioLab mode={scenarioMode} setMode={setScenarioMode} market={marketShock} setMarket={setMarketShock} tech={techShock} setTech={setTechShock} total={total} holdings={holdings} analytics={analytics} payload={marketData} />}
        {view === "Methodology" && <AboutMethodology/>}
        {view === "Project Brief" && <ProjectBrief setView={setView} />}
        </>}
        <footer className="site-footer"><span>FactorScope</span><p>Independent quantitative finance project · Product design, research methodology and front-end engineering</p><b>PROTOTYPE v2</b></footer>
      </section>
      {view !== "Security Analysis" && selectedHolding && securityAnalytics && analytics && <SecurityDrilldown holding={selectedHolding} security={securityAnalytics} portfolio={analytics} total={total} history={securityHistory} onMethodology={openSecurityMethodology} onClose={() => setSelectedTicker(null)} />}
    </main>
  );
}


function Overview({ riskSummary, total, invested, holdings, analytics, decomposition, onSelectTicker, executionCostBps, shortBorrowRate, publishedFund = false }: { total: number; invested: number; holdings: Holding[]; analytics: PortfolioAnalytics; decomposition: SecurityDrilldownAnalytics["decomposition"] | null; onSelectTicker: (ticker: string) => void; executionCostBps:number; shortBorrowRate:number; publishedFund?:boolean; riskSummary?:ReactNode }) {
  const positionNames = new Map(holdings.map((holding) => [holding.ticker, holding]));
  const positionAnalytics = new Map(analytics.positions.map((position) => [position.ticker, position]));
  const sectors = [...new Set(holdings.map((holding) => holding.sector))].map((sector) => ({ sector, value: holdings.filter((holding) => holding.sector === sector).reduce((sum, holding) => sum + holding.value, 0) })).filter((item) => item.value > 0).sort((a,b) => b.value-a.value);
  const allocationTotal = sectors.reduce((sum, item) => sum + item.value, 0);
  const sectorSlices = sectors.map((item, index) => {
    const weight = item.value / Math.max(allocationTotal, 1);
    const start = sectors.slice(0, index).reduce((sum, preceding) => sum + preceding.value / Math.max(allocationTotal, 1) * 100, 0);
    return { ...item, weight, color: allocationPalette[index % allocationPalette.length], start, end: start + weight * 100 };
  });
  const allocationGradient = sectorSlices.length ? `conic-gradient(${sectorSlices.map((item) => `${item.color} ${item.start}% ${item.end}%`).join(", ")})` : "#1a242b";
  const factorCurve = decomposition && decomposition.systematic.length === analytics.dates.length - 1 ? [1, ...decomposition.systematic.map((value) => 1 + value)] : null;
  const observedReturn = decomposition?.observed.at(-1) ?? analytics.totalReturn;
  const systematicReturn = decomposition?.systematic.at(-1) ?? 0;
  const idiosyncraticReturn = decomposition?.idiosyncratic.at(-1) ?? observedReturn-systematicReturn;
  const longExposure=holdings.filter(h=>h.ticker!=="CASH").reduce((sum,h)=>sum+Math.max(0,h.value),0);
  const shortExposure=holdings.filter(h=>h.ticker!=="CASH").reduce((sum,h)=>sum+Math.max(0,-h.value),0);
  const grossExposure=longExposure+shortExposure;
  const hasShort=shortExposure>.5;
  const estimatedCosts=grossExposure*executionCostBps/10000+shortExposure*shortBorrowRate/100*Math.max(analytics.dailyReturns.length,1)/252;
  const signedSectors=[...new Set(holdings.filter(h=>h.ticker!=="CASH").map(h=>h.sector))].map(sector=>({sector,long:holdings.filter(h=>h.sector===sector).reduce((sum,h)=>sum+Math.max(0,h.value),0),short:holdings.filter(h=>h.sector===sector).reduce((sum,h)=>sum+Math.max(0,-h.value),0)})).sort((a,b)=>(b.long+b.short)-(a.long+a.short));
  return <>
    <section className="metrics">
      <Metric label="PORTFOLIO VALUE" value={money(total)} sub={hasShort?`${(grossExposure/Math.max(total,1)*100).toFixed(0)}% gross · ${(invested/Math.max(total,1)*100).toFixed(0)}% net`:`${money(invested)} invested`} />
      <Metric label="ANNUALIZED VOLATILITY" value={pct(analytics.annualVolatility * 100).replace("+", "")} sub={`${money(total * analytics.annualVolatility)} one-sigma risk`} tone="amber" />
      <Metric label="MARKET BETA" value={analytics.beta.toFixed(2)} sub="vs. S&P 500" />
      <Metric label="MAX DRAWDOWN" value={pct(analytics.maxDrawdown * 100)} sub={`${analytics.startDate} to ${analytics.endDate}`} tone="red" />
      <Metric label={hasShort?"EST. TOTAL COST":"CASH BALANCE"} value={hasShort?money(estimatedCosts):money(total-invested)} sub={hasShort?`${executionCostBps} bps execution + ${shortBorrowRate.toFixed(1)}% borrow p.a.`:`${(((total-invested)/total)*100).toFixed(1)}% of portfolio`} tone="cyan" />
    </section>
    {riskSummary}
    {decomposition && <article className="panel overview-decomposition"><PanelTitle title="Return anatomy" meta="Common factors + idiosyncratic return = observed portfolio return"/><div className="decomposition-answer-strip"><div><span>OBSERVED RETURN</span><strong>{pct(observedReturn*100)}</strong><small>What the portfolio delivered</small></div><div><span>COMMON-FACTOR RETURN</span><strong>{pct(systematicReturn*100)}</strong><small>Published factors and risk-free return</small></div><div className="idio-answer"><span>IDIOSYNCRATIC RETURN</span><strong>{pct(idiosyncraticReturn*100)}</strong><small>{publishedFund?"Unexplained by the published US factor model":"The remainder beyond common factors"}</small></div></div><DecompositionChart decomposition={decomposition}/></article>}
    <section className="dashboard-grid">
      <article className="panel performance-panel"><PanelTitle title="Historical replay" meta={`${analytics.startDate} — ${analytics.endDate}`} />
        <PerformanceChart portfolio={analytics.curve} benchmark={factorCurve ?? analytics.benchmarkCurve} tertiary={factorCurve ? analytics.benchmarkCurve : undefined} dates={analytics.dates} startDate={analytics.startDate} endDate={analytics.endDate} secondaryLabel={factorCurve ? "Factor benchmark (fitted)" : "S&P 500"} tertiaryLabel="S&P 500 (market reference)" primaryLabel={publishedFund?"QMNIX total return":"Current portfolio"} definition={publishedFund?"Growth of $1 in QMNIX with distributions reinvested. The fund manager changes underlying holdings over time. Factor attribution uses published US factors; the remainder includes exposures outside this model.":factorCurve ? "Growth of $1 from current dollar allocations. The fitted factor benchmark is the cumulative return explained in-sample by market, style and sector factors; the gap to the portfolio is idiosyncratic. SPY is retained as an investable market reference, not the sole benchmark." : "Growth of $1 invested at the start of the period. Current dollar allocations are held buy-and-hold; cash earns 0%."} />
      </article>
      {publishedFund?<PublishedFundHoldings/>:<article className="panel allocation-panel"><PanelTitle title={hasShort?"Signed sector exposure":"Allocation"} meta={hasShort?"Long and short market value by sector":"Every sector · current dollars and weight"}/>{hasShort?<div className="signed-allocation"><div className="signed-allocation-head"><span>SECTOR</span><span>SHORT</span><span>LONG</span><span>NET</span></div>{signedSectors.map(item=><div className="signed-sector-row" key={item.sector}><strong>{item.sector}</strong><div className="signed-track short"><i style={{width:`${item.short/Math.max(longExposure,shortExposure,1)*100}%`}}/></div><div className="signed-track long"><i style={{width:`${item.long/Math.max(longExposure,shortExposure,1)*100}%`}}/></div><b>{signedMoney(item.long-item.short)}</b></div>)}</div>:<><div className="donut" style={{ background: allocationGradient }}><div><strong>100%</strong><span>portfolio</span></div></div><div className="allocation-legend">{sectorSlices.map((item)=><div key={item.sector}><i style={{background:item.color}}/><span>{item.sector}</span><b>{(item.weight*100).toFixed(1)}%</b><em>{money(item.value)}</em></div>)}</div></>}</article>}
      <PortfolioHoldings positions={holdings} total={total} onSelectTicker={onSelectTicker} isAnalyzable={ticker=>positionAnalytics.has(ticker)}/>
      <article className="panel insight-panel"><PanelTitle title="Portfolio summary" meta="Descriptive statistics" />{hasShort?<><Insight tone="amber" title="Gross and net exposure" text={`${money(longExposure)} long and ${money(shortExposure)} short produce ${money(grossExposure)} gross exposure and ${money(invested)} net exposure.`}/><Insight tone="red" title="Estimated carrying cost" text={`${money(estimatedCosts)} combines one-way execution and annualized borrow assumptions over the selected replay window.`}/></>:<><Insight tone="amber" title="Invested capital" text={`${money(invested)} is invested across ${analytics.positions.length} priced positions.`} /><Insight tone="red" title="Cash allocation" text={`${money(total-invested)} represents ${(((total-invested)/total)*100).toFixed(1)}% of current portfolio value.`} /></>}<Insight tone="green" title="Analysis window" text={`${analytics.startDate} through ${analytics.endDate}, using daily adjusted prices.`} /></article>
    </section>
  </>;
}

function TickerLink({ holding, onSelect, showSector = false }: { holding: Holding; onSelect: (ticker: string) => void; showSector?: boolean }) {
  return <button className="ticker-link" aria-label={`Analyze ${holding.ticker} security`} onClick={() => onSelect(holding.ticker)}><span><b>{holding.ticker}</b><small>{holding.name}{showSector ? ` · ${holding.sector}` : ""}</small></span><em>Analyze →</em></button>;
}

function SecurityAnalysisContent({ holding, security, portfolio, total, history, onMethodology }: { holding: Holding; security: SecurityDrilldownAnalytics; portfolio: PortfolioAnalytics; total: number; history: SecurityHoldingHistory | null; onMethodology: () => void }) {
  const [basis, setBasis] = useState<"buyHold" | "portfolio">("buyHold");
  const heldDecomposition = useMemo(() => securityPortfolioDecomposition(security, history), [security, history]);
  const decomposition = basis === "buyHold" ? security.decomposition : heldDecomposition;
  const position = portfolio.positions.find((item) => item.ticker === holding.ticker);
  const weight = holding.value / total;
  const maxExposure = Math.max(...security.factorExposures.map((factor) => Math.abs(factor.exposure)), .01);
  const idiosyncraticVariance = 1 - security.rSquared;
  return <>
    <div className="security-analysis-toolbar"><div className="security-analysis-tabs" role="tablist" aria-label="Security return basis"><button role="tab" id="security-buy-hold" aria-controls="security-analysis-panel" aria-selected={basis === "buyHold"} onClick={() => setBasis("buyHold")}>Buy &amp; hold</button><button role="tab" id="security-portfolio" aria-controls="security-analysis-panel" aria-selected={basis === "portfolio"} onClick={() => setBasis("portfolio")}>Contribution to portfolio</button></div><button className="method-link" onClick={onMethodology}>Methodology</button></div>
    <div id="security-analysis-panel" role="tabpanel" aria-labelledby={basis === "buyHold" ? "security-buy-hold" : "security-portfolio"}>
      <article className="panel security-decomposition"><PanelTitle title={`${holding.ticker} factor decomposition`} meta={basis === "buyHold" ? `Buy-and-hold return · ${security.dates[0]} — ${security.dates.at(-1)}` : history ? `While held · ${history.dates[0]} — ${history.dates.at(-1)} · ${money(history.startingCapital)} starting portfolio capital` : "Dated portfolio holdings required"} />
        {decomposition ? <DecompositionChart decomposition={decomposition} security history={history} contributionBasis={basis === "portfolio"} /> : <p className="security-history-empty">{history ? "Complete, aligned prices and dated holdings are needed to decompose this stock’s portfolio contribution for the selected period." : "No dated holdings are available for this security over the selected period. An allocation snapshot alone cannot show its contribution while held."}</p>}
      </article>
    </div>
    <section className="security-return-summary" aria-label="Security return summary">
      <div><span>Buy-and-hold return</span><strong>{pct(security.totalReturn*100)}</strong></div>
      <div><span>Contribution to portfolio</span><strong>{history?.contribution.at(-1) != null ? pp(history.contribution.at(-1)!*100) : 'Unavailable'}</strong></div>
      <div><span>Portfolio weight · last close</span><strong>{history?.weights.at(-1) != null ? `${(history.weights.at(-1)!*100).toFixed(2)}%` : 'Unavailable'}</strong></div>
    </section>
        <details className="security-risk-details"><summary>Risk &amp; factor details</summary><section className="drilldown-grid">
          <article className="panel security-portfolio"><PanelTitle title="Portfolio relationship" meta="Current portfolio" />
            <dl className="relationship-list">
              <div><dt>Portfolio weight</dt><dd>{(weight*100).toFixed(1)}%</dd></div>
              <div><dt>Share of modeled risk</dt><dd>{((position?.riskShare??0)*100).toFixed(1)}%</dd></div>
              <div><dt>Annual risk contribution</dt><dd>{money(position?.annualRisk??0)}</dd></div>
              <div><dt>Return correlation</dt><dd>{security.correlationWithPortfolio.toFixed(2)}</dd></div>
            </dl>
            <p>Holdings as of {portfolio.endDate}. Definitions in About.</p>
          </article>

          <article className="panel security-factors"><PanelTitle title="Factor exposure" meta="Joint factor regression sensitivity" />
            <div className="security-factor-head"><span>FACTOR</span><span>EXPOSURE</span><span>SENSITIVITY</span></div>
            {security.factorExposures.map((factor) => <div className="security-factor-row" key={factor.name}><strong>{factor.name}</strong><div className="security-factor-track"><i className={factor.exposure < 0 ? "negative" : ""} style={{ width: `${Math.abs(factor.exposure)/maxExposure*48}%` }} /></div><b>{factor.exposure >= 0 ? "+" : ""}{factor.exposure.toFixed(2)}</b></div>)}
          </article>
          <article className="panel security-idio"><PanelTitle title="Explained and unexplained return" meta="Buy-and-hold fit over the displayed period" />
            <div className="security-split"><div><strong>{(security.rSquared*100).toFixed(0)}%</strong><span>Systematic variance</span></div><div><strong>{(idiosyncraticVariance*100).toFixed(0)}%</strong><span>Idiosyncratic variance</span></div></div>
            <div className="security-splitbar"><i style={{width:`${security.rSquared*100}%`}}/><b style={{width:`${idiosyncraticVariance*100}%`}}/></div>
            <dl className="decomposition-list"><div><dt>Observed return</dt><dd>{pct(security.totalReturn*100)}</dd></div><div><dt>Systematic return contribution</dt><dd>{pp(security.systematicReturn*100)}</dd></div><div><dt>Unexplained return contribution</dt><dd>{pp(security.idiosyncraticReturn*100)}</dd></div></dl>
            <p>Return contributions are in percentage points. Variance shares are shown separately above.</p>
          </article>
        </section></details>
  </>;
}

function SecurityAnalysisWorkspace({ holdings, selectedTicker, onSelectTicker, security, portfolio, total, history, onMethodology }: { holdings: Holding[]; selectedTicker: string | null; onSelectTicker: (ticker: string) => void; security: SecurityDrilldownAnalytics | null; portfolio: PortfolioAnalytics; total: number; history: SecurityHoldingHistory | null; onMethodology: () => void }) {
  const pricedTickers = portfolio.positions.map((position) => position.ticker);
  const holding = holdings.find((item) => item.ticker === selectedTicker) ?? null;
  const position = portfolio.positions.find((item) => item.ticker === selectedTicker);
  return <section className="security-workspace">
    <article className="panel security-selector-panel">
      <div><span className="kicker">SELECT SECURITY</span><h2>Explore a portfolio holding</h2><p>Choose a stock to see buy-and-hold performance, its portfolio holding history and factor decomposition.</p></div>
      <label><span>PORTFOLIO SECURITY</span><select aria-label="Select security for analysis" value={selectedTicker ?? ""} onChange={(event) => onSelectTicker(event.target.value)}><option value="" disabled>Select a holding</option>{pricedTickers.map((ticker) => { const item = holdings.find((candidate) => candidate.ticker === ticker); return <option key={ticker} value={ticker}>{ticker} · {item?.name ?? ticker}</option>; })}</select></label>
      {holding && <div className="security-selection-summary"><strong>{holding.ticker}</strong><span>{holding.name} · {holding.sector}</span><b>{money(holding.value)} · {((position?.weight ?? holding.value / total) * 100).toFixed(1)}% weight</b></div>}
    </article>
    {holding && security ? <div className="security-analysis-content"><SecurityAnalysisContent key={`${holding.ticker}:${security.dates[0]}:${security.dates.at(-1)}`} holding={holding} security={security} portfolio={portfolio} total={total} history={history} onMethodology={onMethodology} /></div> : <div className="data-state"><div><strong>Select a priced portfolio security</strong><p>The analysis workspace uses the same dates and Yahoo Finance adjusted-price data as the portfolio views.</p></div></div>}
  </section>;
}

function SecurityDrilldown({ holding, security, portfolio, total, history, onMethodology, onClose }: { holding: Holding; security: SecurityDrilldownAnalytics; portfolio: PortfolioAnalytics; total: number; history: SecurityHoldingHistory | null; onMethodology: () => void; onClose: () => void }) {
  return <div className="drilldown-backdrop" onMouseDown={onClose}>
    <aside className="security-drilldown" role="dialog" aria-modal="true" aria-labelledby="security-drilldown-title" onMouseDown={(event) => event.stopPropagation()}>
      <header className="drilldown-header">
        <div><span className="kicker">SECURITY ANALYSIS</span><div className="security-title"><h2 id="security-drilldown-title">{holding.ticker}</h2><div><strong>{holding.name}</strong><span>{holding.sector} · USD</span></div></div></div>
        <button className="drilldown-close" aria-label="Close security analysis" onClick={onClose}>×</button>
      </header>
      <div className="drilldown-body"><SecurityAnalysisContent key={`${holding.ticker}:${security.dates[0]}:${security.dates.at(-1)}`} holding={holding} security={security} portfolio={portfolio} total={total} history={history} onMethodology={onMethodology} /></div>
    </aside>
  </div>;
}

function FactorRisk({ model, total }: { model: FactorModelAnalytics; total: number }) {
  const [group,setGroup]=useState<"All"|FactorAnalytics["group"]>("All");
  const visible=group==="All"?model.factors:model.factors.filter(factor=>factor.group===group);
  const idiosyncraticShare=1-model.rSquared;
  return <>
    <FactorExposureChart factors={model.factors} label="Selected holdings · static allocation" />
    <section className="metrics factor-summary">
      <Metric label="EXPLAINED EXCESS-RETURN VARIANCE" value={`${(model.rSquared*100).toFixed(0)}%`} sub="Joint excess-return regression · historical fit" tone="cyan" />
      <Metric label="UNEXPLAINED EXCESS-RETURN VARIANCE" value={`${(idiosyncraticShare*100).toFixed(0)}%`} sub="Unexplained daily-return variance" />
      <Metric label="SYSTEMATIC RETURN" value={money(model.systematicAttribution)} sub={`${pp(model.systematicReturn*100)} linked contribution`} tone={model.systematicAttribution<0?"red":"cyan"} />
      <Metric label="IDIOSYNCRATIC RETURN" value={money(model.idiosyncraticAttribution)} sub={`${pp(model.idiosyncraticReturn*100)} arithmetic remainder`} tone={model.idiosyncraticAttribution<0?"red":"cyan"} />
      <Metric label="RECONCILIATION" value={money(model.reconciliationDifference)} sub={`Factor + idiosyncratic = ${money(total*(model.systematicReturn+model.idiosyncraticReturn))}`} />
    </section>
    <section className="factor-layout refined-factor-layout">
      <article className="panel factor-table"><PanelTitle title="Factor drill down" meta="Published FF5 + momentum · joint exposures" /><div className="factor-tabs">{(["All","Core","Style"] as const).map(item=><button key={item} onClick={()=>setGroup(item)} className={group===item?"on":""}>{item}</button>)}</div><div className="factor-head"><span>FACTOR</span><span>EXPOSURE (BETA)</span><span>SHARE OF RISK</span><span>ANNUAL RISK</span><span>LINKED P&amp;L</span></div>{visible.map(factor => <div className="factor-row" key={factor.name}><strong>{factor.name}</strong><div className={`heat ${factor.exposure < 0 ? "neg" : "pos"}`}>{factor.exposure > 0 ? "+" : ""}{factor.exposure.toFixed(2)}{factor.name === "Risk-free" ? " (fixed)" : ""}</div><span>{(factor.riskShare*100).toFixed(1)}%</span><b>{money(factor.annualRisk)}</b><em className={factor.returnAttribution < 0 ? "down" : "up"}>{money(factor.returnAttribution)}</em></div>)}</article>
      <article className="panel model-layers"><PanelTitle title="Risk and return by model layer" meta="Covariance contributions to total portfolio variance" />{model.layers.map(layer=><div className="layer-row" key={layer.name}><strong>{layer.name}</strong><div><span>RISK</span><i><b style={{width:`${Math.max(0,Math.min(100,layer.riskShare*100))}%`}}/></i><em>{(layer.riskShare*100).toFixed(1)}%</em></div><div><span>RETURN</span><em className={layer.returnAttribution<0?"down":"up"}>{money(layer.returnAttribution)}</em></div></div>)}</article>
      <article className="panel factor-diagnostics"><PanelTitle title="Factor overlap diagnostics" meta="Published factor return correlations" /><p>{model.diagnostics.specification}</p><div className="diagnostic-head"><span>PAIR</span><span>GROUP</span><span>CORRELATION</span></div>{model.diagnostics.correlations.map(pair=><div className="diagnostic-row" key={`${pair.factorA}-${pair.factorB}`}><strong>{pair.factorA}<i>×</i>{pair.factorB}</strong><span>{pair.groups}</span><b className={Math.abs(pair.correlation)>=.7?"warning":""}>{pair.correlation.toFixed(2)}</b></div>)}<small>High correlation does not invalidate the total fitted return, but it makes individual within-block attribution more model-dependent. Factor rows are conditional estimates, not independent causal effects.</small></article>
    </section>
  </>;
}

function PositionRisk({ holdings, total, analytics, onSelectTicker }: { holdings: Holding[]; total: number; analytics: PortfolioAnalytics; onSelectTicker: (ticker: string) => void }) { const map=new Map(holdings.map(h=>[h.ticker,h])); return <section className="panel full-table"><PanelTitle title="Position risk" meta="Analyze any security or open the dedicated Security Analysis workspace" /><div className="position-head"><span>#</span><span>POSITION</span><span>MARKET VALUE</span><span>WEIGHT</span><span>VOLATILITY</span><span>BETA</span><span>SHARE OF RISK</span><span>ANNUAL RISK</span></div>{analytics.positions.map((position,i) => {const h=map.get(position.ticker) ?? { ticker: position.ticker, name: position.ticker, sector: "Unclassified", value: position.weight*total, beta: position.beta, vol: position.volatility*100, risk: position.riskShare*100 };return <div className="position-row" key={position.ticker}><span>{i+1}</span><div><TickerLink holding={h} onSelect={onSelectTicker} showSector /></div><strong>{money(h.value)}</strong><span>{(position.weight*100).toFixed(1)}%</span><span>{(position.volatility*100).toFixed(1)}%</span><span>{position.beta.toFixed(2)}</span><div className="riskbar"><i style={{width:`${Math.max(0,Math.min(100,position.riskShare*300))}%`}}/><b>{(position.riskShare*100).toFixed(1)}%</b></div><strong>{money(position.annualRisk)}</strong></div>})}</section>; }

function Performance({ total, analytics, model, onSelectTicker }: { total: number; analytics: PortfolioAnalytics; model: FactorModelAnalytics; onSelectTicker: (ticker: string) => void }) { const maxPnl=Math.max(...analytics.positions.map(p=>Math.abs(p.pnl)),1); const excess=analytics.totalReturn-analytics.benchmarkReturn; const maxLayer=Math.max(...model.layers.map(layer=>Math.abs(layer.returnAttribution)),1); return <section className="performance-layout"><section className="metrics"><Metric label="STARTING VALUE" value={money(total)} sub={analytics.startDate}/><Metric label="ENDING VALUE" value={money(total+analytics.pnl)} sub={`${pct(analytics.totalReturn*100)} portfolio return`} tone="cyan"/><Metric label="TOTAL P&L" value={money(analytics.pnl)} sub="Buy-and-hold historical replay" tone="cyan"/><Metric label="EXCESS RETURN" value={pct(excess*100)} sub={`Portfolio ${pct(analytics.totalReturn*100)} − S&P 500 ${pct(analytics.benchmarkReturn*100)}`} /></section><article className="panel performance-wide"><PanelTitle title="Historical replay" meta="Current holdings · adjusted-price total returns"/><PerformanceChart portfolio={analytics.curve} benchmark={analytics.benchmarkCurve} dates={analytics.dates} startDate={analytics.startDate} endDate={analytics.endDate} large /></article><article className="panel contribution"><PanelTitle title="Position contribution" meta="Analyze any ticker for full detail"/>{analytics.positions.slice().sort((a,b)=>b.pnl-a.pnl).slice(0,8).map(position=><div className="contrib-row" key={position.ticker}><button className="contrib-ticker" aria-label={`Analyze ${position.ticker} security`} onClick={() => onSelectTicker(position.ticker)}>{position.ticker}<span>Analyze →</span></button><div><i className={position.pnl<0?"loss":"gain"} style={{width:`${Math.abs(position.pnl)/maxPnl*100}%`}}/></div><strong className={position.pnl<0?"down":"up"}>{money(position.pnl)}</strong></div>)}</article><article className="panel return-attribution"><PanelTitle title="Factor and idiosyncratic attribution" meta="Arithmetically linked · exact reconciliation"/><div className="attribution-equation">{model.layers.map((layer,index)=><div className="attribution-term" key={layer.name}><span>{layer.name}</span><strong className={layer.returnAttribution<0?"down":"up"}>{money(layer.returnAttribution)}</strong><div className="attribution-track"><i className={layer.returnAttribution<0?"negative":""} style={{width:`${Math.abs(layer.returnAttribution)/maxLayer*48}%`}}/></div>{index<model.layers.length-1&&<em>+</em>}</div>)}<div className="attribution-equals"><em>=</em><span>Observed P&amp;L</span><strong>{money(analytics.pnl)}</strong><small>Difference {money(model.reconciliationDifference)}</small></div></div><p>Each day’s modeled factor return is weighted by beginning-of-day portfolio wealth. The idiosyncratic component includes the intercept and residual required to reconcile exactly to the observed buy-and-hold return.</p></article></section>; }

function ScenarioLab({ mode, setMode, market, setMarket, tech, setTech, total, holdings, analytics, payload }: { mode: string; setMode:(v:"Modelled shock"|"Historical replay")=>void; market:number; setMarket:(n:number)=>void; tech:number; setTech:(n:number)=>void; total:number; holdings:Holding[]; analytics:PortfolioAnalytics; payload:MarketPayload }) {
  return <ScenarioWorkspace mode={mode} setMode={setMode} market={market} setMarket={setMarket} tech={tech} setTech={setTech} total={total} holdings={holdings} analytics={analytics} payload={payload} renderPerformance={a=><PerformanceChart portfolio={a.curve} benchmark={a.benchmarkCurve} dates={a.dates} startDate={a.startDate} endDate={a.endDate} primaryLabel="Portfolio replay" secondaryLabel="S&P 500" definition="Current signed holdings replayed over the selected event."/>} renderDecomposition={d=><DecompositionChart decomposition={d}/>}/>;
}


function ProjectBrief({ setView }:{ setView:(view:View)=>void }) { return <section className="brief-grid">
  <article className="brief-hero panel"><span className="kicker">INDEPENDENT QUANTITATIVE FINANCE PROJECT</span><h2>Does the portfolio deliver something beyond common factors?</h2><p>FactorScope separates performance associated with broad market, style and sector exposures from the idiosyncratic remainder. The goal is not to maximize residual return mechanically, but to test whether a real or mock portfolio produces differentiated, repeatable and risk-adjusted performance after common exposures are controlled.</p><div className="brief-actions"><button onClick={()=>setView("Overview")}>Explore the product</button><button className="secondary" onClick={()=>setView("Methodology")}>Read methodology</button></div></article>
  <article className="panel brief-facts"><PanelTitle title="Project at a glance" meta="Scope and intent"/><dl><div><dt>Investment question</dt><dd>Is performance primarily compensation for common exposures, or is there persistent factor-adjusted differentiation?</dd></div><div><dt>Product decision</dt><dd>Connect ownership, risk, performance, dynamic strategy testing and defined shocks to one editable portfolio or mock book.</dd></div><div><dt>Audience</dt><dd>Fundamental, long-only and long–short investors evaluating US equity portfolios.</dd></div><div><dt>MVP constraint</dt><dd>USD portfolios, daily data and published Fama–French factor returns.</dd></div></dl></article>
  <article className="panel brief-thesis"><PanelTitle title="Why decomposition matters" meta="Exposure is not the same as differentiated return"/><div><span>COMMON FACTORS</span><strong>Accessible exposures</strong><p>If most performance is explained by known factors, the portfolio’s return and Sharpe will be driven toward the behavior of those common premia.</p></div><div><span>IDIOSYNCRATIC REMAINDER</span><strong>Signal plus noise</strong><p>Residual return is not automatically skill. The relevant evidence is persistence, factor-adjusted Sharpe and out-of-sample consistency.</p></div><div><span>MOCK STRATEGY</span><strong>Test decisions through time</strong><p>Rebalance weekly or monthly using CM-IEWMA and constrained risk allocation, then compare Sharpe, turnover, cash, realized risk and drawdown with the static portfolio and market benchmark. Rebalances use preceding observations; retrospective selection of the universe or settings can still bias the results.</p></div></article>
  <article className="panel brief-process"><PanelTitle title="Analytical architecture" meta="From input to decision support"/><div className="process-flow"><div><b>01</b><span>Dollar positions</span><small>Ticker + market value</small></div><i>→</i><div><b>02</b><span>Return model</span><small>Published FF5 + momentum</small></div><i>→</i><div><b>03</b><span>Risk decomposition</span><small>Systematic + idiosyncratic</small></div><i>→</i><div><b>04</b><span>Decision views</span><small>Attribution + strategy + scenarios</small></div></div></article>
  <article className="panel brief-skills"><PanelTitle title="What this project demonstrates" meta="Research translated into product"/><div><span>QUANTITATIVE RESEARCH</span><p>Conditional covariance forecasting, factor modeling, point-in-time portfolio construction, turnover and historical replay.</p></div><div><span>PRODUCT JUDGMENT</span><p>Clear scope, transparent assumptions and deliberate separation of exposure, risk and return.</p></div><div><span>IMPLEMENTATION</span><p>Responsive interface, editable state, CSV ingestion and interactive strategy and scenario controls.</p></div></article>
</section> }

function DataLoading(){return <section className="data-state"><span className="data-spinner"/><div><strong>Loading adjusted market history</strong><p>Loading adjusted portfolio prices and published daily Fama–French factors.</p></div></section>}
function DataUnavailable(){return <section className="data-state"><div><strong>Not enough aligned price history</strong><p>Choose a longer period or remove positions with limited trading history.</p></div></section>}
function FactorModelUnavailable(){return <section className="data-state"><div><strong>Factor history could not be aligned</strong><p>The portfolio view remains available, but at least 39 daily portfolio returns and matching published factor sessions are needed for attribution. No substitute factors are filled in.</p></div></section>}

function Metric({ label, value, sub, tone="" }: { label:string; value:string; sub:string; tone?:string }) { return <article className={`metric ${tone}`}><span>{label}</span><strong>{value}</strong><small>{sub}</small></article>; }
function PanelTitle({ title, meta }: { title:string; meta:string }) { return <header className="panel-title"><h3>{title}</h3><span>{meta}</span></header>; }
function Insight({tone,title,text}:{tone:string;title:string;text:string}){return <div className={`insight ${tone}`}><i/><div><strong>{title}</strong><p>{text}</p></div></div>}
