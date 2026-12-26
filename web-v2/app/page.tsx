"use client";

import {useCmForecast} from "./use-cm-forecast";
import {openMethodology} from "./methodology-link";
import {defaultRiskEstimator,defaultRiskForecast} from "@/lib/default-risk";
import {withPublishedFactors,type AcademicFactors} from '@/lib/academic-factors';
import {DataRequestError,requestData} from '@/lib/data-request';
import {historyWindow} from "@/lib/comparison-history";
import {positionForecast} from "@/lib/portfolio-risk-summary";
import {defaultForecastOptions,horizonLabel} from '@/lib/forecast-horizon';
import SecurityChartOverlays from "./security-holding-chart";
import {securityHoldingHistory, securityPortfolioDecomposition, alignSecurityOverlay, type SecurityHoldingHistory} from "@/lib/security-holding-history";
import DataDates, {FactorDateInfo} from "./data-dates";
import OverviewRiskSummary from './overview-risk-summary';
import type {KeyboardEvent as ReactKeyboardEvent, ReactNode} from 'react';
import ScenarioWorkspace from "./scenario-workspace";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import StatisticalModel from "./statistical-model";
import AboutMethodology from "./about-methodology";
import {useAnalysisNavigation} from "./use-analysis-navigation";
import type {Analysis,View,RiskTab,OverviewSelection} from "../lib/analysis-navigation";
import PortfolioDataNotice, {CoverageTarget} from "./portfolio-data-notice";
import { parseForecastBook, parseHoldingsBundle, parsePrices, withUploadedPrices, type ForecastBook, type UploadedPrices, type CsvKind } from "@/lib/portfolio-imports";
import { priceUniverse, normalizeYahooSymbol } from "@/lib/market-data-request";
import CsvUploadDialog from "./csv-upload-dialog";
import diversificationSeed from "@/lib/diversification-roster.json";
import {completedPriceDate,diversificationName,researchPortfolio,type ResearchAccount} from "@/lib/diversification-portfolio";
import {aiPortfolioSeed} from "@/lib/ai-portfolio";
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
import VolatilityTargeting from "./volatility-targeting";
import StrategyWorkspace, { type StrategySettings, type StrategyWorkspaceProps } from "./strategy-workspace";
import BenchmarkMonitor from "./benchmark-monitor";
import type {BetaSource} from "./use-benchmark-beta";
import type {BetaEstimator} from "@/lib/benchmark-beta";
import type {BenchmarkId} from "@/lib/tracking-benchmark";
import HistoryTestComparison from "./history-test-comparison";
import {historyRunStorage,readHindsightRuns,type HindsightRun} from "@/lib/hindsight-runs";
import {createPortfolio,readPortfolios,savePortfolio,removePortfolio,portfolioStorageKey,type SavedPortfolio} from "@/lib/saved-portfolios";
import PortfolioComparisonWorkspace, {type ComparisonDraft} from "./portfolio-comparison";
import FactorExposureChart from "./factor-exposure-chart";
import { buildExamplePortfolio, exampleHoldingsSnapshot } from "@/lib/example-portfolio";
import { publishedMarketNeutralFund } from "@/lib/published-fund";
import { averagePairwiseCorrelation, buildAnalytics, buildFactorModel, buildPortfolioDecomposition, buildRiskTargetSnapshot, buildRiskTargetStrategy, buildSecurityDrilldown,  pairwiseCorrelationAnalysis, rollingAveragePairwiseCorrelation, rollingPairwiseCorrelation, type CovarianceForecastAnalytics, type FactorAnalytics, type FactorModelAnalytics, type MarketPayload, type PairwiseCorrelationDetail, type PortfolioAnalytics, type RiskTargetSnapshot, type RollingCorrelationPoint, type SecurityDrilldownAnalytics, type StrategyBacktestAnalytics, type StrategyRebalanceFrequency } from "@/lib/analytics";

type Holding = { ticker: string; name: string; sector: string; value: number; beta: number; vol: number; risk: number };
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
    <p className="chart-definition">{chartMode==="return"?definition:"Decline from each series’ previous high within the displayed period."}</p>
  </>;
}

function navigateTabs(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
  if (!(event.target instanceof HTMLButtonElement) || event.target.role !== "tab") return;
  const list = event.target.closest('[role="tablist"]');
  if (!list) return;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]:enabled'));
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  const next = event.key === "ArrowRight" ? (index + 1) % tabs.length
    : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
    : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
  if (next === null) return;
  event.preventDefault();
  tabs[next].focus();
  if (index !== next) tabs[next].click();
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
  const chartFrame = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [tickLimit, setTickLimit] = useState(6);
  const [legendOpen, setLegendOpen] = useState(true);
  useEffect(() => {
    if (!chartFrame.current || !plot.current) return;
    // Keep a manual toggle until the plot crosses the compact layout breakpoint.
    let compact: boolean | undefined;
    const observer = new ResizeObserver(([entry]) => {
      // Allow space on both sides of each 8-character date label.
      setTickLimit(Math.max(2, 1 + Math.floor(entry.contentRect.width / 88)));
      const narrow = (chartFrame.current?.clientWidth ?? 0) < 540;
      if (security || narrow === compact) return;
      compact = narrow;
      setLegendOpen(!narrow);
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, [security]);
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
  const dateTickCount = Math.min(tickLimit, security ? 5 : spanDays <= 90 ? 7 : spanDays <= 400 ? 8 : spanDays <= 1100 ? 10 : 12);
  const dateTickIndexes = [...new Set(Array.from({length:dateTickCount},(_,index)=>Math.round(index*(length-1)/Math.max(dateTickCount-1,1))))];
  const formatDateTick = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", spanDays <= 120 ? { month: "short", day: "numeric", timeZone: "UTC" } : spanDays <= 550 ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", year: "numeric", timeZone: "UTC" });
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
  const readout = <small className="decomposition-readout-date">Cumulative through <time dateTime={readoutDate}>{readoutDate}</time></small>;
  const periodBetas = new Map(decomposition.factors.map(factor => [factor.name, factor.periodBeta]));
  const showBetas = displayMode === "stacked" && !contributionBasis &&
    decomposition.factors.some(factor => Number.isFinite(factor.periodBeta));
  const legendSeries = [
    components[components.length - 1],
    {key:"observed", label:observedLabel, values:decomposition.observed, className:"decomp-observed"},
    ...(displayMode === "stacked" ? components.slice(0, -1) : [
      {key:"systematic", label:"Systematic fitted", values:decomposition.systematic, className:"decomp-systematic"},
    ]),
  ];
  return <>
    <div className="decomposition-toolbar"><div role="group" aria-label="Chart display" className="chart-mode"><button type="button" aria-pressed={displayMode==="stacked"} className={displayMode==="stacked"?"active":""} onClick={()=>setDisplayMode("stacked")}>Stacked</button><button type="button" aria-pressed={displayMode==="cumulative"} className={displayMode==="cumulative"?"active":""} onClick={()=>setDisplayMode("cumulative")}>Cumulative return</button></div><b>{length.toLocaleString()} sessions</b></div>
    {security && <div className="security-overlay-controls" role="group" aria-label="Chart overlays"><span>Overlay</span><label><input type="checkbox" checked={showWeight} disabled={!history} onChange={e => setShowWeight(e.target.checked)} />Portfolio weight</label>{!contributionBasis && <label><input type="checkbox" checked={showContribution} disabled={!history} onChange={e => setShowContribution(e.target.checked)} />Contribution while held</label>}<small>{contributionBasis ? 'Contribution · pp of portfolio return' : 'Buy-and-hold return · %'}{showWeight && ' · Weight · % capital, blue axis'}</small></div>}
    <div ref={chartFrame} className={`decomposition-frame ${security ? "security-chart-frame" : "portfolio-chart-frame"} ${showWeight ? "with-weight-overlay" : ""}`} onPointerLeave={event=>{if(event.pointerType!=="touch")setInspectedDate(null);}}>
      <div className={`decomposition-legend${security || legendOpen ? "" : " folded"}${showBetas ? " has-betas" : ""}`}>
        {security ? readout : (
          <button type="button" className="legend-disclosure" aria-expanded={legendOpen}
            aria-label={legendOpen ? "Collapse chart legend" : "Expand chart legend"}
            onClick={() => setLegendOpen(open => !open)}>
            {legendOpen ? readout : "Legend"}
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        )}
        {(security || legendOpen) && <>
          {showBetas && <div className="legend-columns"><span>Series</span><span>Period β</span><span>Contribution</span></div>}
          {legendSeries.map(component => {
            const beta = periodBetas.get(component.key);
            const value = component.values[readoutIndex] ?? 0;
            const result = component.key === "observed" ? formatObserved(value) : pp(value * 100);
            return (
            <button type="button" key={component.key}
              className={`decomposition-series-toggle ${isVisible(component.key) ? "" : "series-hidden"}`}
              aria-pressed={isVisible(component.key)}
              aria-label={`${isVisible(component.key) ? "Hide" : "Show"} ${component.label}`}
              aria-description={`${showBetas && beta !== undefined ? "Period beta " + beta.toFixed(3) + ". " : ""}${result} through ${readoutDate}`}
              onClick={() => toggleSeries(component.key)}>
              <i className={component.className}/><span>{component.label}</span>
              {showBetas && <span className="legend-beta">{beta?.toFixed(3) ?? "—"}</span>}
              <b>{result}</b>
            </button>
          )})}
          {security && showWeight && <div className="security-overlay-readout weight"><i /><span>Portfolio weight</span><b>{weights[readoutIndex] === null ? 'Unavailable' : `${(weights[readoutIndex]! * 100).toFixed(2)}%`}</b></div>}
          {security && contributionOverlay && <div className="security-overlay-readout contribution"><i /><span>Contribution while held</span><b>{heldContribution[readoutIndex] === null ? 'Unavailable' : pp(heldContribution[readoutIndex]! * 100)}</b></div>}
          {hiddenSeries.length>0&&<div className="decomposition-visibility"><button type="button" onClick={()=>setHiddenSeries([])}>Show all</button></div>}
        </>}
      </div>
      <div className="decomposition-axis">{ticks.map((tick)=><span key={tick} style={{top:`${y(tick)}%`}}>{(tick*100).toFixed(contributionBasis ? 1 : 0)}{contributionBasis ? ' pp' : '%'}</span>)}</div>
      <div className="decomposition-chart" ref={plot} tabIndex={0} role="slider" aria-label="Inspect return decomposition by date" aria-valuemin={0} aria-valuemax={Math.max(0,length-1)} aria-valuenow={readoutIndex} aria-valuetext={readoutDate} onKeyDown={inspectKey} onBlur={()=>setInspectedDate(null)}>
        {security && showWeight && <div className="security-weight-axis" aria-label="Portfolio weight axis">{weightTicks.map(tick => <span key={tick} style={{top:`${weightY(tick)}%`}}>{(tick*100).toFixed(1)}%</span>)}</div>}
        <svg onPointerMove={inspectPointer} onPointerDown={inspectPointer} viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={displayMode==="stacked"?"Cumulative factor-level return decomposition with individual market, style, sector and idiosyncratic contributions":"Cumulative observed, systematic fitted and idiosyncratic contribution return lines"}>
          {ticks.map((tick) => <line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} className="gridline"/>)}
          {dateTickIndexes.map((index)=><line key={index} x1={x(index)} x2={x(index)} y1="5" y2="94" className="decomposition-guide"/>)}
          <line x1="0" x2="100" y1={y(0)} y2={y(0)} className="decomposition-zero"/>
          {stackedBars}
          {displayMode==="cumulative" && <>{isVisible("systematic")&&<polyline points={systematicPoints} className="decomposition-systematic-line"/>}{isVisible("idiosyncratic")&&<polyline points={idiosyncraticPoints} className="decomposition-idio-line"/>}</>}
          {isVisible("observed")&&<>
            <polyline points={observedPoints} className="decomposition-observed-line"/>
            <line x1={x(readoutIndex)} x2={x(readoutIndex)} y1={y(decomposition.observed[readoutIndex])} y2={y(decomposition.observed[readoutIndex])} className="decomposition-marker" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </>}
          {security && <SecurityChartOverlays weights={weights} contribution={heldContribution} showWeight={showWeight} showContribution={contributionOverlay} x={x} y={y} weightY={weightY} />}
          {inspecting&&<g className="decomposition-hover-guide" aria-hidden="true"><line x1={x(readoutIndex)} x2={x(readoutIndex)} y1="5" y2="94"/></g>}
          <rect x="0" y="0" width="100" height="100" fill="transparent" className="decomposition-hit-area"/>

        </svg>
        <div className="decomposition-date-axis">{inspecting&&<b className="decomposition-hover-date" style={{left:`${x(readoutIndex)}%`,transform:`translateX(${readoutIndex<length*.1?0:readoutIndex>length*.9?-100:-50}%)`}}>{readoutDate}</b>}{dateTickIndexes.map((index,tickIndex)=><span key={decomposition.dates[index]} className={tickIndex===0?"first":tickIndex===dateTickIndexes.length-1?"last":""} style={{left:`${x(index)}%`}}>{formatDateTick(decomposition.dates[index])}</span>)}</div>
      </div>
      {decomposition.model==="Published FF5 + momentum" && <FactorDateInfo end={x(length-1)} onInspect={()=>setInspectedDate(null)}/>}
    </div>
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

function RollingCorrelationChart({ points, label }: { points: RollingCorrelationPoint[]; label?: string }) {
  if(!points.length)return <div className="correlation-empty">A rolling correlation needs 20 aligned daily returns.</div>;
  const latest=points[points.length-1];
  const minimum=label||points.some(p=>p.correlation<-.25)?-1:-.25;
  const ticks=minimum===-1?[-1,-.5,0,.5,1]:[-.25,0,.25,.5,.75,1];
  const y=(value:number)=>5+(1-value)/(1-minimum)*90;
  const x=(index:number)=>index/Math.max(points.length-1,1)*100;
  const line=points.map((point,index)=>`${x(index)},${y(point.correlation)}`).join(" ");
  const dates=[...new Set(Array.from({length:5},(_,i)=>Math.round(i*(points.length-1)/4)))];
  return <div className={label?"pair-correlation-chart":"rolling-correlation-chart"}>
    <div className="rolling-readout">Latest 20 days <strong>{latest.correlation.toFixed(2)}</strong></div>
    <div className="rolling-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
        aria-label={`Rolling 20-trading-day ${label?"correlation for "+label:"average pairwise stock correlation"}, ${points[0].date} to ${latest.date}, latest ${latest.correlation.toFixed(2)}`}>
        {ticks.map(tick=><line key={tick} x1="0" x2="100" y1={y(tick)} y2={y(tick)} className={tick===0?"correlation-zero":"gridline"}/>)}
        <polyline points={line}/>
      </svg>
      {ticks.map(tick=><span key={tick} className="rolling-tick" style={{top:`${y(tick)}%`}}>{tick.toFixed(2)}</span>)}
      <div className="rolling-correlation-axis">{dates.map(i=><span key={i} style={{left:`${x(i)}%`}}>{points[i].date}</span>)}</div>
    </div>
  </div>;
}

function correlationChange(value:number|null){
  return value===null?"—":`${value>0?"+":""}${value.toFixed(2)}`;
}

function correlationCellColor(value:number){const opacity=.14+Math.abs(value)*.62;return value>=0?`rgba(38,211,199,${opacity})`:`rgba(240,107,120,${opacity})`}

function PairwiseCorrelationExplorer({ pairs, tickers, selectedKey, onSelect, payload, startDate, endDate }: {
  pairs: PairwiseCorrelationDetail[]; tickers: string[]; selectedKey: string; onSelect: (key:string)=>void;
  payload: MarketPayload; startDate: string; endDate: string;
}) {
  if(!pairs.length)return <div className="correlation-empty">Not enough aligned observations to calculate the pairwise matrix.</div>;
  const pairMap=new Map(pairs.map(pair=>[pair.key,pair]));
  const movers=pairs.filter(p=>p.change!==null).sort((a,b)=>Math.abs(b.change!)-Math.abs(a.change!));
  const selected=pairMap.get(selectedKey)??movers[0]??pairs[0];
  const points=rollingPairwiseCorrelation(payload,selected.tickerA,selected.tickerB,"",endDate,20).filter(p=>p.date>=startDate);
  return <div className="pairwise-explorer">
    <section className="correlation-matrix-wrap">
      <div className="matrix-heading"><strong>Selected period matrix</strong><div className="matrix-scale"><i/>−1 <i/>0 <i/>+1</div></div>
      <div className="correlation-matrix" style={{gridTemplateColumns:`56px repeat(${tickers.length},minmax(42px,1fr))`}}>
        <span className="matrix-corner"/>{tickers.map(ticker=><b className="matrix-column" key={`column-${ticker}`}>{ticker}</b>)}
        {tickers.flatMap((row,rowIndex)=>[<b className="matrix-row" key={`row-${row}`}>{row}</b>,...tickers.map((column,columnIndex)=>{
          if(rowIndex===columnIndex)return <span className="matrix-diagonal" key={`${row}-${column}`}>1.00</span>;
          const pair=pairMap.get(rowIndex<columnIndex?`${row}|${column}`:`${column}|${row}`);
          const text=`${row} / ${column} · ${pair?.selected.toFixed(2)??"Unavailable"}`;
          return <button key={`${row}-${column}`} className={pair===selected?"selected":""} aria-pressed={pair===selected}
            disabled={!pair} style={pair?{background:correlationCellColor(pair.selected)}:undefined}
            onClick={()=>pair&&onSelect(pair.key)} title={text} aria-label={text}>{pair?.selected.toFixed(2)??"—"}</button>;
        })])}
      </div>
    </section>
    <section className="pair-detail">
      <div className="pair-detail-head">
        <div><span>Selected pair</span><strong>{selected.tickerA} / {selected.tickerB}</strong></div>
        <dl>
          <div><dt>Prior</dt><dd>{selected.before?.toFixed(2)??"—"}</dd></div>
          <div><dt>Selected</dt><dd>{selected.selected.toFixed(2)}</dd></div>
          <div><dt>Change</dt><dd>{correlationChange(selected.change)}</dd></div>
        </dl>
      </div>
      <RollingCorrelationChart points={points} label={`${selected.tickerA} / ${selected.tickerB}`}/>
    </section>
    {movers.length>0&&<section className="pair-movers">
      <div><strong>Largest correlation changes</strong><span>Prior → selected period</span></div>
      {movers.map(pair=><button key={pair.key} className={pair===selected?"selected":""} onClick={()=>onSelect(pair.key)}>
        <b>{pair.tickerA}</b><i>×</i><b>{pair.tickerB}</b><span>{pair.before?.toFixed(2)}</span><em>→</em>
        <span>{pair.selected.toFixed(2)}</span><strong className={pair.change!>0?"up-correlation":""}>{correlationChange(pair.change)}</strong>
      </button>)}
    </section>}
  </div>;
}

function CorrelationAnalysis({ payload, holdings, startDate, endDate }: { payload: MarketPayload; holdings: Holding[]; startDate: string; endDate: string }) {
  const [selectedPairKey,setSelectedPairKey]=useState("");
  const {tickers,rolling,pairs}=useMemo(()=>{
    const stocks=holdings.filter(h=>h.ticker!=="CASH"&&h.value!==0&&payload.series[h.ticker]);
    const day=86400000;
    const start=Date.parse(startDate);
    const priorEnd=new Date(start-day).toISOString().slice(0,10);
    const priorStart=new Date(start-day-(Date.parse(endDate)-start)).toISOString().slice(0,10);
    return {
      tickers:stocks.map(h=>h.ticker),
      // Allow the first displayed close to use a full trailing window.
      rolling:rollingAveragePairwiseCorrelation(payload,stocks,"",endDate,20).filter(p=>p.date>=startDate),
      pairs:pairwiseCorrelationAnalysis(payload,stocks,priorStart,priorEnd,startDate,endDate),
    };
  },[payload,holdings,startDate,endDate]);
  return <section className="correlation-workspace">
    <article className="panel correlation-pairwise-panel">
      <PanelTitle title="Pairwise correlation explorer" meta={`${startDate} — ${endDate}`}/>
      <PairwiseCorrelationExplorer pairs={pairs} tickers={tickers} selectedKey={selectedPairKey} onSelect={setSelectedPairKey}
        payload={payload} startDate={startDate} endDate={endDate}/>
    </article>
    <article className="panel correlation-average-panel">
      <PanelTitle title="Portfolio correlation through time" meta="Rolling 20 trading days · average across pairs"/>
      <RollingCorrelationChart points={rolling}/>
    </article>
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



function RiskWorkspace({ tab, model, total, holdings, analytics, payload, forecast, onSelectTicker }: { tab:RiskTab; model:FactorModelAnalytics|null; total:number; holdings:Holding[]; analytics:PortfolioAnalytics; payload:MarketPayload; forecast:CovarianceForecastAnalytics|null; onSelectTicker:(ticker:string)=>void }) {return <>{tab==="Factors"&&model&&<FactorRisk model={model} total={total}/>} {tab==="Correlations"&&<CorrelationAnalysis payload={payload} holdings={holdings} startDate={analytics.startDate} endDate={analytics.endDate}/>} {tab==="Risk & Correlation Forecast"&&<CovarianceForecastView forecast={forecast} payload={payload} holdings={holdings}/>}</>}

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
  return <div className="strategy-exposure-chart"><div className="strategy-chart-legend"><span><i className="risk-line"/>Estimated annual risk</span><span><i className="beta-line"/>Predicted beta · Mkt−RF</span><em>Ceilings shown as dashed lines</em></div><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Point-in-time estimated volatility and market beta"><line className="strategy-divider" x1={left} y1="155" x2={width-right} y2="155"/><line className="strategy-target risk-target" x1={left} y1={scale(targetVolatility*100,volatilityMin,volatilityMax,35,130)} x2={width-right} y2={scale(targetVolatility*100,volatilityMin,volatilityMax,35,130)}/><line className="strategy-target beta-target" x1={left} y1={scale(targetBeta,betaMin,betaMax,185,280)} x2={width-right} y2={scale(targetBeta,betaMin,betaMax,185,280)}/><polyline className="strategy-risk-path" points={volatilityPath}/><polyline className="strategy-beta-path" points={betaPath}/><text x="8" y="45">RISK</text><text x="8" y="195">BETA</text><text x={width-right} y={scale(targetVolatility*100,volatilityMin,volatilityMax,35,130)-5} textAnchor="end">{(targetVolatility*100).toFixed(0)}% ceiling</text><text x={width-right} y={scale(targetBeta,betaMin,betaMax,185,280)-5} textAnchor="end">{targetBeta.toFixed(2)} ceiling</text>{dateIndexes.map(index=><text className="strategy-date" key={index} x={x(index)} y="306" textAnchor={index===0?"start":index===points.length-1?"end":"middle"}>{new Date(`${points[index].date}T00:00:00Z`).toLocaleDateString("en-US",{month:"short",year:"2-digit",timeZone:"UTC"})}</text>)}</svg></div>;
}

function StrategyAnalysis(props: StrategyWorkspaceProps) {
  return <StrategyWorkspace {...props}
    renderPerformance={strategy=><PerformanceChart portfolio={strategy.curve} benchmark={strategy.staticCurve} tertiary={strategy.benchmarkCurve} dates={strategy.dates} startDate={strategy.startDate} endDate={strategy.endDate} large primaryLabel="Covariance-controlled strategy" secondaryLabel="Static current portfolio" tertiaryLabel="S&P 500" definition="Growth of $1 from the applied settings. Each rebalance uses preceding information, executes next session and includes estimated turnover costs. Static holdings use the selected snapshot across the same period."/>}
    renderExposures={(strategy,settings)=><StrategyExposureChart strategy={strategy} targetVolatility={settings.targetVolatility} targetBeta={settings.targetBeta}/>}
  />;
}

export default function Home() {
  const [view, setCurrentView] = useState<View>("Overview");
  const [keepSetup,setKeepSetup]=useState(false);
  // A workspace selection persists between tabs. Only an explicit ticker click opens a dialog.
  const [workspaceTicker, setWorkspaceTicker] = useState<string | null>(null);
  const [drilldownTicker, setDrilldownTicker] = useState<string | null>(null);
  const setView = useCallback((next: View) => {
    if(next==="Optimizer")setKeepSetup(true);
    setDrilldownTicker(null);
    setCurrentView(next);
  }, []);
  useEffect(() => {
    if (view !== "Methodology") window.scrollTo(0, 0);
  }, [view]);
  const [optimizerRiskEstimator,setOptimizerRiskEstimator]=useState<RiskEstimator>(defaultRiskEstimator);
  const [guideTarget, setGuideTarget] = useState<{id:string} | null>(null);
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
    openMethodology("csv");
  }
  useEffect(() => {
    if (!guideTarget || view !== "Methodology") return;
    const frame = requestAnimationFrame(() => {
      const section = document.getElementById(guideTarget.id);
      if (section) {
        section.tabIndex = -1;
        section.focus({preventScroll: true});
        section.scrollIntoView({block: "start"});
      }
      setGuideTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [guideTarget, view]);
  const [demoKey,setDemoKey]=useState<DemoKey>("diversification");
  const [customHoldings, setHoldings] = useState(diversificationSeed);
  const [baselineHoldings, setBaselineHoldings] = useState(diversificationSeed);
  const [editing, setEditing] = useState(false);
  const [marketShock, setMarketShock] = useState(-10);
  const [techShock, setTechShock] = useState(-8);
  const [scenarioMode, setScenarioMode] = useState<"Modelled shock" | "Historical replay">("Modelled shock");
  const [requestedStart, setAnalysisStart] = useState("");
  const [requestedEnd, setAnalysisEnd] = useState("");
  const [marketData, setMarketData] = useState<MarketPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataErrorKind, setDataErrorKind] = useState<"request" | "connection">("connection");
  const [portfolioError,setPortfolioError]=useState<string|null>(null);
  const [portfolioSource,setPortfolioSource]=useState<"demo"|"uploaded"|"saved">("demo");
  const [savedPortfolios,setSavedPortfolios]=useState<SavedPortfolio[]>([]);
  const [activeSaved,setActiveSaved]=useState<SavedPortfolio|null>(null);
  const [workingCopy,setWorkingCopy]=useState<{name:string;holdings:Holding[];baseline:Holding[];start:string;end:string}|null>(null);
  const [draft,setDraft]=useState<ComparisonDraft>();
  useEffect(()=>{
    function refresh(){
      try {setSavedPortfolios(readPortfolios(window.localStorage));}
      catch { /* Storage can be disabled. Saving will report the issue without overwriting existing data. */ }
    }
    function sync(event:StorageEvent){if(event.key===portfolioStorageKey||event.key===null)refresh();}
    refresh();
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  function saveNewPortfolio(name:string,weights:Record<string,number>,details:Pick<SavedPortfolio,"asOf"|"method"|"proposalRisk">,covered:string[]){
    const item=createPortfolio({name,id:crypto.randomUUID(),source:portfolioName,...details},holdings,weights,covered);
    try {
      const updated=savePortfolio(window.localStorage,item,[portfolioName,workingCopy?.name??""]);
      setSavedPortfolios(updated);
      return item;
    } catch (error) {
      if(error instanceof DOMException||error instanceof SyntaxError)
        throw Error("Could not save this portfolio. Check available storage and browser permissions.");
      throw error;
    }
  }
  function rememberWorkingCopy(){
    setKeepSetup(false);
    if(portfolioSource==="uploaded"){
      setWorkingCopy({name:portfolioName,holdings:customHoldings,baseline:baselineHoldings,start:requestedStart,end:requestedEnd});
    }
    setActiveSaved(null);
    setHistoryTestOpen(false);
  }
  function openPortfolio(item:SavedPortfolio|null){
    if(!item&&!workingCopy)return;
    rememberWorkingCopy();
    const url=new URL(window.location.href);
    url.searchParams.delete("portfolio");
    window.history.replaceState(window.history.state,"",url);
    const positions=item?item.holdings.map(h=>({...h,beta:0,vol:0,risk:0})):workingCopy!.holdings;
    setActiveSaved(item);
    setPortfolioName(item?item.name:workingCopy!.name);
    setHoldings(positions);
    setBaselineHoldings(item?positions:workingCopy!.baseline);
    setPortfolioSource(item?"saved":"uploaded");
    setAnalysisStart(item?"":workingCopy!.start);
    setAnalysisEnd(item?item.asOf:workingCopy!.end);
    setPortfolioError(null);
    setEditing(false);
    setWorkspaceTicker(null);
    setView("Overview");
  }
  function deleteSelected(){
    if(!activeSaved||!window.confirm("Delete “"+activeSaved.name+"” from this browser?"))return;
    try {
      setSavedPortfolios(removePortfolio(window.localStorage,activeSaved.id));
      loadDemo("diversification");
      setView("Overview");
    } catch {setPortfolioError("Could not delete the portfolio. Check your browser storage.");}
  }
  function choosePortfolio(id:string){
    if(id==="uploaded")openPortfolio(null);
    else if(id==="diversification"||id==="ai"||id==="example")loadDemo(id);
    else {
      const item=savedPortfolios.find(p=>p.id===id);
      if(item)openPortfolio(item);
    }
  }
  const [portfolioName,setPortfolioName]=useState(diversificationName);
  const [optimizerProposal,setOptimizerProposal]=useState<{weights:Record<string,number>;snapshot:ConstructionSnapshot;signature:string;id:number}|null>(null);
  const [statisticalDate,setStatisticalDate]=useState("");
  const [riskTab,setRiskTab]=useState<RiskTab>("Risk & Correlation Forecast");
  const [performanceTab,setPerformanceTab]=useState<"Overview"|"Event Analysis">("Overview");
  const [strategyMode,setStrategyMode]=useState<"target"|"budget">("target");
  const [strategyFrequency,setStrategyFrequency]=useState<StrategyRebalanceFrequency>("Monthly");
  const [strategyTargetVolatility,setStrategyTargetVolatility]=useState(.15);
  const [strategyTargetBeta,setStrategyTargetBeta]=useState(.90);
  const [strategyMaxPosition,setStrategyMaxPosition]=useState(.05);
  const [appliedStrategyConfig,setAppliedStrategyConfig]=useState<StrategySettings>({frequency:"Monthly",targetVolatility:.15,targetBeta:.90,maxPosition:.05});
  const [executionCostBps,setExecutionCostBps]=useState(5);
  const [overviewSelection,setOverviewSelection]=useState<OverviewSelection>({});
  const [exampleFirstMonth,setExampleFirstMonth]=useState("");
  const [aiMetadata,setAiMetadata]=useState<StatisticalMetadata|null>(null);
  const [aiCoverageError,setAiCoverageError]=useState("");
  const [aiCoverageRetry,setAiCoverageRetry]=useState(0);
  const [shortBorrowRate,setShortBorrowRate]=useState(1);
  const editorOrigin=useRef(0);
  const editorToggle=useRef<HTMLButtonElement>(null);
  const [coverageTarget,setCoverageTarget]=useState<HTMLDivElement|null>(null);
  function closeEditor(){
    setEditing(false);
    requestAnimationFrame(()=>{
      editorToggle.current?.focus({preventScroll:true});
      window.scrollTo({top:editorOrigin.current,behavior:"instant"});
    });
  }
  const marketRequest=useRef(0);
  const marketAbort=useRef<AbortController|null>(null);

  const isPublishedFund=portfolioSource==="demo"&&demoKey==="published-market-neutral";
  const isArchivedPortfolio=portfolioSource==="demo"&&demoKey==="published-dow";
  const isResearch=portfolioSource==="demo"&&demoKey==="diversification";
  const [routeReady,setRouteReady]=useState(false);
  const [account,setAccount]=useState<ResearchAccount|null>(null);
  const isExample=portfolioSource==="demo"&&demoKey==="example";
  const isAI=portfolioSource==="demo"&&demoKey==="ai";
  const isReadOnlyPortfolio=portfolioSource==="saved"||isArchivedPortfolio||isExample||isAI||isResearch;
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
    requestData<StatisticalMetadata>("https://factorscope-v2.frede2200.chatgpt.site/api/statistical-model","AI basket history",{signal:controller.signal}).then(body=>{if(!body.aiCoverage?.length)throw Error("AI basket history is being updated. Please retry shortly.");if(!controller.signal.aborted)setAiMetadata(body);}).catch(e=>{if(!controller.signal.aborted)setAiCoverageError((e as Error).message)});
    return()=>controller.abort();
  },[isAI,aiCoverageRetry]);
  const researchData=useMemo(()=>isResearch&&account&&marketData?researchPortfolio(account,marketData,exampleMonth+"-01"):null,[isResearch,account,marketData,exampleMonth]);
  const overviewData=isResearch?researchData:isAI?aiOverview:exampleData;
  const overviewSnapshot=useMemo(()=>overviewData?exampleHoldingsSnapshot(overviewData,requestedEnd||undefined):null,[overviewData,requestedEnd]);
  // Use the effective trading close in both the selector and the calculations.
  const analysisEnd=overviewSnapshot?.date??requestedEnd;
  const analysisStart=requestedStart||overviewData?.analytics.startDate||"";
  const exampleSnapshot=useMemo(()=>exampleData?exampleHoldingsSnapshot(exampleData,analysisEnd||undefined):null,[exampleData,analysisEnd]);
  const holdings:Holding[]=useMemo(()=>isResearch&&overviewSnapshot?[
    ...diversificationSeed.map(h=>({...h,value:overviewSnapshot.holdings.find(item=>item.ticker===h.ticker)?.value??0})),
    ...overviewSnapshot.holdings.filter(h=>h.ticker==="CASH"&&h.value!==0).map(h=>({...h,name:"Cash",sector:"Cash",beta:0,vol:0,risk:0}))
  ]:isAI&&overviewSnapshot?overviewSnapshot.holdings.map(h=>({...h,name:aiPortfolioSeed.find(s=>s.ticker===h.ticker)?.name??h.ticker,sector:aiPortfolioSeed.find(s=>s.ticker===h.ticker)?.sector??"Cash",beta:0,vol:0,risk:0})):isExample&&exampleSnapshot?exampleSnapshot.holdings.map(h=>{const meta=stockCatalog.find(item=>item[0]===h.ticker);return {...h,name:meta?.[1]??"Cash",sector:meta?.[2]??"Cash",beta:0,vol:0,risk:0}}):customHoldings,[isResearch,isAI,overviewSnapshot,isExample,exampleSnapshot,customHoldings]);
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
  useEffect(()=>{try {setTestRuns(readHindsightRuns(localStorage.getItem(historyRunStorage)));} catch {}},[]);
  function updateTestRuns(next:HindsightRun[]){
    setTestRuns(next);
    const latest=next.at(-1);
    if(!latest)return;
    setSelectedTest(latest.id);
    if(view==="Optimizer")setEditing(false);
    setCurrentView(active=>active==="Optimizer"?"Test results":active);
  }
  function reviewTest(id:string){setEditing(false);setSelectedTest(id);setView("Test results");}
  const [historyTestOpen,setHistoryTestOpen]=useState(false);
  const comparisonActive=view==="What-if analysis"||view==="Historical replay";
  const optimizerWorkspaceActive=keepSetup||["Optimizer","Test results","What-if analysis","Historical replay","Hedge Support","Strategy Analysis","Scenario Lab"].includes(view);
  const matrixView=view==="Risk Analysis"&&riskTab==="Risk & Correlation Forecast";
  const positionView=view==="Risk Analysis"&&riskTab==="Positions";
  const needsRisk=!isPublishedFund&&!isArchivedPortfolio&&(view==="Overview"||matrixView||positionView||view==="Security Analysis"||!!drilldownTicker||optimizerWorkspaceActive);
  const includeCandidates=view==="Optimizer"||view==="Test results"||comparisonActive;
  const riskAsOf=overviewSnapshot?.date||analysisEnd||marketData?.asOf||undefined;
  const bookKey=JSON.stringify([demoKey,portfolioSource,portfolioName,activeSaved?.id,riskAsOf,holdings.map(h=>[h.ticker,h.value,h.sector])]);
  useEffect(()=>{
    setOptimizerProposal(null);
    setDraft(undefined);
  },[bookKey,marketData,forecastBook]);
  const overviewRisk=useMemo(()=>{
    if(!needsRisk||!marketData||!(total>0))return {forecast:null,error:""};
    try{return {forecast:defaultRiskForecast(marketData,holdings,riskAsOf,includeCandidates,defaultForecastOptions,matrixView),error:""};}
    catch(e){return {forecast:null,error:(e as Error).message};}
  },[needsRisk,marketData,holdings,total,riskAsOf,includeCandidates,matrixView]);
  const covarianceForecast=overviewRisk.forecast;
  const cm=useCmForecast(optimizerRiskEstimator==="CM-IEWMA"&&optimizerWorkspaceActive&&needsRisk?marketData:null,holdings,riskAsOf,"optimizer");
  const optimizerBaseForecast=useMemo(()=>{
    if(!optimizerWorkspaceActive||!marketData||!needsRisk)return null;
    if(optimizerRiskEstimator==="CM-IEWMA")return cm.result?.forecast??null;
    if(includeCandidates)return covarianceForecast;
    try{return defaultRiskForecast(marketData,holdings,riskAsOf,true);}catch{return null;}
  },[marketData,holdings,riskAsOf,optimizerWorkspaceActive,optimizerRiskEstimator,includeCandidates,covarianceForecast,needsRisk,cm.result]);
  // Demo Overview unmounts the report. Preserve its controls across tab changes.
  const [benchmark,setBenchmark]=useState<BenchmarkId>("SPY");
  const [benchmarkModel,setBenchmarkModel]=useState<BetaEstimator>(defaultRiskEstimator);
  const [benchmarkTest,setBenchmarkTest]=useState("");
  const betaSource=useMemo<BetaSource|null>(()=>{
    const reference=overviewData?.analytics??analytics;
    const asOf=marketData?.academicFactors?.rows.findLast(r=>r.date<=(riskAsOf??""))?.date??riskAsOf;
    return reference&&asOf&&!isPublishedFund?{asOf,holdings,reference,history:overviewData}:null;
  },[overviewData,analytics,marketData,riskAsOf,holdings,isPublishedFund]);
  const overviewRiskSummary=!isPublishedFund&&<OverviewRiskSummary forecast={overviewRisk.forecast} error={overviewRisk.error} holdings={holdings} capital={total} onSelectTicker={setDrilldownTicker} onMethodology={()=>openMethodology("risk-summary")}/>;
  const riskTargetSnapshot=useMemo(()=>strategyMode==="budget"&&view==="Strategy Analysis"&&marketData&&covarianceForecast&&!hasShort&&!isPublishedFund?buildRiskTargetSnapshot(marketData,holdings,covarianceForecast,{targetVolatility:strategyTargetVolatility,targetBeta:strategyTargetBeta,maxPosition:strategyMaxPosition}):null,[strategyMode,view,marketData,holdings,covarianceForecast,hasShort,isPublishedFund,strategyTargetVolatility,strategyTargetBeta,strategyMaxPosition]);
  const strategyAnalytics = useMemo(() => marketData && !hasShort && !isPublishedFund && strategyMode==="budget"&&view==="Strategy Analysis" && covarianceForecast ? buildRiskTargetStrategy(marketData, holdings, { eligible:covarianceForecast.tickers,...deferredStrategyConfig, startDate: analysisStart || undefined, endDate: analysisEnd || undefined, lookback: 126, transactionCostBps: 10 }) : null, [strategyMode,marketData, holdings, hasShort, isPublishedFund,view,covarianceForecast, deferredStrategyConfig, analysisStart, analysisEnd]);
  const strategyBacktestUpdating=deferredStrategyConfig!==appliedStrategyConfig;
  const strategyHasPendingChanges=strategyFrequency!==appliedStrategyConfig.frequency||strategyTargetVolatility!==appliedStrategyConfig.targetVolatility||strategyTargetBeta!==appliedStrategyConfig.targetBeta||strategyMaxPosition!==appliedStrategyConfig.maxPosition;
  const selectedTicker = view === "Security Analysis"
    ? (holdings.find(h=>h.ticker===workspaceTicker&&h.ticker!=="CASH")?.ticker ?? holdings.find(h=>h.ticker!=="CASH"&&h.value!==0&&marketData?.series[h.ticker])?.ticker ?? holdings.find(h=>h.ticker!=="CASH")?.ticker ?? null)
    : drilldownTicker;
  const selectedHolding = useMemo(() => holdings.find((holding) => holding.ticker === selectedTicker) ?? null, [holdings, selectedTicker]);
  // Use the original account calendar. Another security's listing date
  // must not truncate the selected holding or change its return denominator.
  const securityPeriod=useMemo(()=>{
    if(!selectedTicker)return null;
    if(!overviewData)return analytics;
    const source=overviewData.analytics;
    return historyWindow(source,view==="Overview"?source.startDate:analysisStart,analysisEnd||source.endDate);
  },[selectedTicker,overviewData,analytics,view,analysisStart,analysisEnd]);
  const securityAnalytics = useMemo(() => marketData && securityPeriod && selectedTicker ? buildSecurityDrilldown(marketData, securityPeriod, selectedTicker) : null, [marketData, securityPeriod, selectedTicker]);
  const securityHistory = useMemo(() => marketData && selectedTicker && securityPeriod ? securityHoldingHistory(marketData, overviewData, selectedTicker, securityPeriod.startDate, securityPeriod.endDate) : null, [marketData, overviewData, securityPeriod, selectedTicker]);
  function openSecurityMethodology() { openMethodology("security"); }
  const missingHoldings=marketData?.missingHoldings??[];

  const tickerKey = isExample?exampleUniverse.join("|"):[...new Set([...customHoldings, ...baselineHoldings].map((holding) => holding.ticker))].join("|");
  const loadMarketData = useCallback(async () => {
    const request=++marketRequest.current;
    marketAbort.current?.abort();
    if(!routeReady)return;
    if(isArchivedPortfolio){setMarketData(null);setDataError(null);setLoading(false);return;}
    const controller=new AbortController();marketAbort.current=controller;
    setLoading(true); setMarketData(null); setDataError(null); setDataErrorKind("connection");
    try {
      const requested = tickerKey.split("|").filter(Boolean);
      const universe = priceUniverse(requested);
      const supplied = universe.filter(t => uploadedPrices?.series[normalizeYahooSymbol(t)]);
      const [research,rawPayload,published] = await Promise.all([
        isResearch ? requestData<ResearchAccount>("/data/portfolio-18.json","Default Portfolio’s dated holdings",{signal:controller.signal}) : null,
        requestData<MarketPayload>("/api/market-data", "Price history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tickers: requested, supplied, years: isResearch || isExample ? Math.max(5,new Date().getUTCFullYear()-2019) : 10 }), signal:controller.signal }),
        requestData<AcademicFactors>("/api/academic-factors", "Published factor data", {signal:controller.signal})
      ]);
      if(request!==marketRequest.current||controller.signal.aborted)return;
      const cutoff=research?.rows.at(-1)?.[0];
      if(isResearch && !cutoff)throw new Error("Missing Default Portfolio history.");
      const market=withUploadedPrices(rawPayload,uploadedPrices,universe);
      const completed=research ? completedPriceDate(market) : undefined;
      const payload = withPublishedFactors(completed ? {...market,priceThrough:completed} : market,published,cutoff);
      const availableEnd = payload.asOf || "";
      setAccount(research);
      const availableStart = payload.factorStartDate || payload.series.SPY?.points[0]?.date || "";
      const periodEnd = activeSaved && activeSaved.asOf < availableEnd ? activeSaved.asOf : availableEnd;
      const defaultStartDate = new Date(periodEnd+"T00:00:00Z");
      defaultStartDate.setUTCFullYear(defaultStartDate.getUTCFullYear() - 3);
      const defaultStart = defaultStartDate.toISOString().slice(0,10);
      setAnalysisEnd((current) => current && current <= availableEnd ? current : availableEnd);
      setAnalysisStart((current) => current && current >= availableStart && current < availableEnd ? current : isResearch||isAI||isExample ? "" : (defaultStart < availableStart ? availableStart : defaultStart));
      setMarketData(payload);
    } catch (error) {
      if(request!==marketRequest.current||controller.signal.aborted)return;
      controller.abort();
      if(error instanceof DataRequestError&&error.status!==null)setDataErrorKind(error.status>=400&&error.status<500&&error.status!==408&&error.status!==429?"request":"connection");
      setDataError(error instanceof Error ? error.message : "Unable to load Yahoo Finance data.");
    } finally { if(request===marketRequest.current)setLoading(false); }
  }, [tickerKey,isArchivedPortfolio,isExample,isResearch,routeReady,uploadedPrices,activeSaved]);

  // Synchronize the current ticker set with the external market-data service.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadMarketData(); return()=>marketAbort.current?.abort(); }, [loadMarketData]);
  useEffect(() => {
    if (!drilldownTicker) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setDrilldownTicker(null); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drilldownTicker]);
  function applyEdits(next:Holding[],cost:number,borrow:number){
    if(isReadOnlyPortfolio){
      // A strategy is a dated account. Only an explicit edit creates a static copy.
      const url=new URL(window.location.href);
      url.searchParams.delete("portfolio");
      window.history.replaceState(window.history.state,"",url);
      setBaselineHoldings(holdings.map(item=>({...item})));
      setActiveSaved(null);
      setPortfolioSource("uploaded");
      setPortfolioName("My portfolio");
    }
    setHoldings(next);
    setExecutionCostBps(cost);
    setShortBorrowRate(borrow);
    setPortfolioError(null);
    closeEditor();
  }
  function loadDemo(key:DemoKey){rememberWorkingCopy();setOverviewSelection({});setExampleFirstMonth("");setAnalysisEnd("");setAnalysisStart("");const next=key==="diversification"?diversificationSeed:key==="ai"?aiPortfolioSeed:key==="published-market-neutral"?publishedMarketNeutralSeed:key==="published-dow"?publishedDowSeed:key==="example"?exampleSeed:equitySeed;setDemoKey(key);setHoldings(next.map(item=>({...item})));setBaselineHoldings(next.map(item=>({...item})));setPortfolioSource("demo");setPortfolioName(key==="diversification"?diversificationName:key==="ai"?"AI Theme Portfolio":key==="published-market-neutral"?"AQR Equity Market Neutral":key==="published-dow"?"Published Dow Strategy":key==="example"?"US Equity · hindsight":"US Equity Portfolio");setPortfolioError(null);setWorkspaceTicker(null);setDrilldownTicker(null);setEditing(false)}
  useEffect(()=>{const key=new URLSearchParams(window.location.search).get("portfolio");if(key==="ai"||key==="example")loadDemo(key);setRouteReady(true);},[]);
  function resetDemo(){navigation.updatePanel(undefined);loadDemo(demoKey)}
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
    setWorkspaceTicker(null);
    setActiveSaved(null);
    setWorkingCopy(null);
    setKeepSetup(false);
    setHoldings(portfolio);
    setBaselineHoldings(portfolio.map(item => ({...item})));
    editorOrigin.current=0;
    setEditing(true);
    setPortfolioSource("uploaded");
    setPortfolioName(file.name.replace(/\.csv$/i, ""));
    setPortfolioError(null);
    setView("Overview");
  }

  function openEventCorrelations(startDate:string,endDate:string){setAnalysisStart(startDate);setAnalysisEnd(endDate);setRiskTab("Correlations");setView("Risk Analysis")}
  const availableStartDate = marketData?.factorStartDate ?? marketData?.series.SPY?.points[0]?.date ?? "";
  const firstHoldingsDate = overviewData?.days[0]?.date??availableStartDate;
  const availableEndDate = overviewData?.days.at(-1)?.date??marketData?.asOf??"";
  const [benchmarkVisited,setBenchmarkVisited]=useState(false);
  useEffect(()=>{if(view==="Benchmarks")setBenchmarkVisited(true);},[view]);
  useEffect(()=>setBenchmarkTest(""),[demoKey,portfolioSource,activeSaved]);
  const viewCopy: Record<View, [string, string]> = {
    "Historical replay": ["Historical replay","One allocation applied to past holdings."],
    "Benchmarks": ["Benchmarks", "Portfolio and strategy performance relative to a selected benchmark."],
    "Hedge Support": ["Hedge Support", "Compare individual ETF overlays and validate a dated hedge rule."],
    "Overview": ["See what is driving the portfolio", "Separate performance associated with market, style and sector factors from the idiosyncratic return that remains."],
    "What-if analysis": ["What-if analysis", "Current and proposed weights, forecast risk and exposures."],
    "Test results": ["Test results", "Portfolio and tested strategy over the same dates."],
    "Optimizer": ["Portfolio optimizer", "Set an objective and constraints, inspect a proposed allocation, then compare its effects."],
    "Strategy Analysis": ["Risk Targeting", "Volatility and beta targets for long-only stocks and cash."],
    "Risk Analysis": ["Risk analysis", "Understand factor exposure, position-level risk and changing correlations in one workspace."],
    "Security Analysis": ["Security analysis", "Select a holding to examine its return decomposition, factor loadings and relationship to the current portfolio."],
    "Performance": ["Performance analysis", "Review observed returns, historical events and factor-driven performance attribution."],
    "Scenario Lab": ["Scenario lab", "Stress the portfolio with explicit assumptions or observed historical periods."],
    "Methodology": ["Methods & data", "Definitions, estimation methods and assumptions used in FactorScope."],
  };
  const isStatisticalView=view==="Risk Analysis"&&riskTab==="Statistical Model";
  const primarySection=view==="Methodology"?"About"
    :isStatisticalView||view==="Historical replay"||view==="Strategy Analysis"?"Research"
    :view==="What-if analysis"||view==="Test results"||view==="Optimizer"||view==="Hedge Support"||view==="Scenario Lab"?"Portfolio Construction":"Portfolio & Risk";
  const riskWorkspace=view==="Risk Analysis"&&!isStatisticalView&&riskTab!=="Positions";
  const portfolioRiskTab=view==="Performance"?"Events":view==="Security Analysis"?"Security"
    :view==="Risk Analysis"?(riskWorkspace?"Risk analysis":riskTab):view;
  function openResearch(tab:"Statistical Model"|"Historical replay"|"Risk Targeting"){
    if(tab==="Statistical Model"){setRiskTab(tab);setView("Risk Analysis");}
    else setView(tab==="Historical replay"?"Historical replay":"Strategy Analysis");
  }
  const activeAnalysis=useMemo<Analysis>(()=>({
    view,risk:view==="Risk Analysis"?riskTab:undefined,mode:view==="Strategy Analysis"?strategyMode:undefined,
    ...((isResearch||isAI||isExample)&&view==="Overview"?overviewSelection:{})
  }),[view,riskTab,strategyMode,isResearch,isAI,isExample,overviewSelection]);
  function openAnalysis(page:Analysis,anchor?:string){
    if(page.view==="Overview"){
      const {chart,trough,session,breakdown}=page;
      setOverviewSelection({chart,trough,session,breakdown});
    }
    if(page.risk)setRiskTab(page.risk);
    if(page.mode)setStrategyMode(page.mode);
    if(page.view==="Performance")setPerformanceTab("Event Analysis");
    if(page.view==="Methodology")setGuideTarget({id:anchor||"about-start"});
    setView(page.view);
  }
  const publicDemo=portfolioSource==="demo"&&!uploadedPrices&&!forecastBook&&
    (demoKey==="diversification"||demoKey==="ai"||demoKey==="example")?demoKey:null;
  const navigation=useAnalysisNavigation({
    active:activeAnalysis,section:primarySection,ready:routeReady,demo:publicDemo,
    scope:publicDemo??JSON.stringify([portfolioSource,activeSaved?.id,customHoldings]),
    context:{...overviewSelection,start:strategyMode==="target"&&view==="Strategy Analysis"?analysisStart:requestedStart,
      end:analysisEnd,month:exampleFirstMonth,ticker:workspaceTicker,benchmark},
    open:openAnalysis,
    restore:(route,changeTo)=>{
      if(changeTo)loadDemo(changeTo);
      setAnalysisStart(route.start);
      if(route.end)setAnalysisEnd(route.end);
      setExampleFirstMonth(route.month);
      if(route.ticker)setWorkspaceTicker(route.ticker);
      if(route.benchmark)setBenchmark(route.benchmark);
    }
  });
  const prior=navigation.previous;
  const returnLabel=prior?.chart??(prior?.mode?"Risk Targeting":prior?.risk??(prior?.view==="Performance"?"Events":prior?.view));
  const currentProposal=optimizerProposal?.signature===bookKey?optimizerProposal:undefined;
  const noticeForecast=view==="Optimizer"?optimizerBaseForecast:comparisonActive?(currentProposal?.snapshot.forecast??covarianceForecast):matrixView||positionView||view==="Security Analysis"||view==="Strategy Analysis"?covarianceForecast:null;
  const securityForecast=noticeForecast??covarianceForecast;
  const securityRisk=useMemo(()=>view==="Security Analysis"||drilldownTicker?positionForecast(holdings,total,securityForecast).rows.find(p=>p.holding.ticker===selectedTicker):undefined,[view,drilldownTicker,holdings,total,securityForecast,selectedTicker]);
  const isCovarianceView=view==="Risk Analysis"&&riskTab==="Risk & Correlation Forecast";
  const alignedDate=marketData?.academicFactors?.rows.findLast(r=>r.date<=(riskAsOf??"")&&r.date<=(marketData.asOf??""))?.date;
  const modelDate=isStatisticalView?statisticalDate:noticeForecast?.asOf??covarianceForecast?.asOf??alignedDate;
  const displayedViewCopy:[string,string]=isStatisticalView?["Statistical factor exposure","Understand your portfolio’s statistical factor relationships and sources of risk."]:isCovarianceView?["Risk & correlation forecast","Inspect forecast volatility and correlations."]:viewCopy[view];

  const exampleWorkspace=loading||isResearch&&!account&&!dataError||isAI&&!aiMetadata&&!aiCoverageError?<DataLoading/>:marketData&&overviewData&&overviewSnapshot?<ExamplePortfolio selection={overviewSelection} onSelection={setOverviewSelection} stockNames={overviewStockNames} riskSummary={overviewRiskSummary} key={demoKey} portfolioName={portfolioName} fixedCosts={isResearch} isAI={isAI} sectors={isResearch?Object.fromEntries(diversificationSeed.map(h=>[h.ticker,h.sector])):isAI?Object.fromEntries(aiPortfolioSeed.map(h=>[h.ticker,h.sector])):exampleSectors} payload={marketData} example={overviewData} firstMonth={exampleMonth} setFirstMonth={month=>{setOverviewSelection({chart:overviewSelection.chart});setExampleFirstMonth(month);setAnalysisStart(`${month}-01`);setAnalysisEnd(availableEndDate)}} cost={executionCostBps} setCost={setExecutionCostBps} selectedDate={overviewSnapshot.date} setSelectedDate={setAnalysisEnd} onSelectTicker={setDrilldownTicker} renderDecomposition={d=><DecompositionChart decomposition={d}/>}/>:<section className="data-state"><div><strong>{dataError||aiCoverageError?"Portfolio data unavailable":isAI?"No shared price history in this range":"No complete months in this range"}</strong><p>{(dataError||aiCoverageError||aiResult.error)||"Choose the default period to restore portfolio history."}</p><button onClick={()=>{setExampleFirstMonth("");setAnalysisEnd(availableEndDate);if(aiCoverageError)setAiCoverageRetry(n=>n+1);if(dataError)void loadMarketData();}}>Restore portfolio</button></div></section>;

  return (
    <main className="app-shell" data-section={primarySection} onKeyDown={navigateTabs}>
      <header className="topbar">
        <div className="brand"><span className="brandmark">F</span><span>FactorScope</span></div>
        <nav className="primary-navigation" aria-label="Primary navigation">
          <button onClick={()=>{if(!navigation.resume("Portfolio & Risk"))setView("Overview")}} aria-current={primarySection==="Portfolio & Risk"?"page":undefined} className={primarySection==="Portfolio & Risk"?"active":""}>Portfolio &amp; Risk</button>
          <button disabled={isArchivedPortfolio} onClick={()=>{if(navigation.resume("Portfolio Construction"))return;setHistoryTestOpen(false);setView("Optimizer")}} aria-current={primarySection==="Portfolio Construction"?"page":undefined} className={primarySection==="Portfolio Construction"?"active":""}>Portfolio Construction</button>
          <button disabled={isArchivedPortfolio} onClick={()=>{if(!navigation.resume("Research"))openResearch("Statistical Model")}} aria-current={primarySection==="Research"?"page":undefined} className={primarySection==="Research"?"active":""}>Research</button>
          <button onClick={()=>{setView("Methodology");window.scrollTo(0,0)}} aria-current={primarySection==="About"?"page":undefined} className={primarySection==="About"?"active":""}>About</button>
        </nav>
        {isArchivedPortfolio?<div>Published archive · through 2026-04-27</div>:
          <DataDates modelDate={modelDate} factorDate={marketData?.academicFactors?.through} loading={loading} failed={!!dataError}/>}
      </header>

      {primarySection !== "About" && <section className="portfolio-toolbar" aria-label="Current portfolio">
        <label className="portfolio-switcher">
          <select aria-label="Choose portfolio" value={portfolioSource==="demo"?demoKey:activeSaved?.id??"uploaded"} onChange={event=>choosePortfolio(event.target.value)}>
            <option value="diversification">{diversificationName}</option>
            {isExample&&<option value="example">US Equity · hindsight</option>}
            <option value="ai">AI Theme Portfolio</option>
            {(portfolioSource==="uploaded"||workingCopy)&&<option value="uploaded">{portfolioSource==="uploaded"?portfolioName:workingCopy?.name}</option>}
            {savedPortfolios.length>0&&<optgroup label="Saved portfolios">{savedPortfolios.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
            {activeSaved&&!savedPortfolios.some(p=>p.id===activeSaved.id)&&<option value={activeSaved.id}>{activeSaved.name} · deleted</option>}
          </select>
        </label>
        <div className="toolbar-dates">{(isCovarianceView||view==="Optimizer"||view==="Hedge Support")?<div className="date-control covariance-date-control"><span>{view==="Optimizer"?"Optimize as of":"Forecast as of"}</span><label><small>Date</small><input type="date" aria-label={view==="Optimizer"?"Optimization date":"Risk & correlation forecast date"} min={firstHoldingsDate} max={availableEndDate} value={analysisEnd} disabled={!availableEndDate} onChange={(event)=>setAnalysisEnd(event.target.value)} /></label></div>:!(view==="Overview"&&(isResearch||isAI||isExample))&&!isStatisticalView && !comparisonActive && view !== "Test results" && view !== "Benchmarks" && !(view === "Performance" && performanceTab === "Event Analysis") && <div className="date-control"><span>Period</span><label><small>FROM</small><input type="date" aria-label="Analysis start date" min={firstHoldingsDate} max={analysisEnd || availableEndDate} value={analysisStart} disabled={!availableStartDate} onChange={(event)=>setAnalysisStart(event.target.value)} /></label><i>→</i><label><small>TO</small><input type="date" aria-label="Analysis end date" min={analysisStart>firstHoldingsDate?analysisStart:firstHoldingsDate} max={availableEndDate} value={analysisEnd} disabled={!availableEndDate} onChange={(event)=>setAnalysisEnd(event.target.value)} /></label></div>}</div>
        <strong className="toolbar-value">{money(isAI&&view==="Overview"&&overviewSnapshot?overviewSnapshot.nav:total)}</strong>
        <span className="toolbar-holdings">{(isAI&&view==="Overview"&&overviewSnapshot?overviewSnapshot.holdings:holdings).filter(h=>h.ticker!=="CASH"&&h.value!==0).length} positions · USD{hasShort?` · ${(grossExposure/Math.max(total,1)*100).toFixed(0)}% gross`:""}</span>
        <div className="portfolio-tools">
          {primarySection==="Portfolio Construction"&&<button onClick={()=>downloadHoldings(overviewData,holdings,portfolioName,analysisEnd)}>Export holdings ↓</button>}
          {!isPublishedFund&&!isArchivedPortfolio&&<div className="portfolio-edit-actions">
            <div className="portfolio-coverage-slot" ref={setCoverageTarget}/>
            <button ref={editorToggle} type="button"
            aria-expanded={editing} aria-controls="portfolio-editor"
            disabled={!editing&&(isResearch||isAI||isExample)&&!overviewSnapshot}
            onClick={()=>{
              if(editing)return closeEditor();
              editorOrigin.current=window.scrollY;
              setEditing(true);
            }}>{editing?"Close editor":isReadOnlyPortfolio?"Customize portfolio":"Edit portfolio"}</button>
          </div>}
          <button type="button" onClick={()=>openUpload("holdings")}><Icon name="upload"/>Upload CSV</button>
          {activeSaved?<button onClick={deleteSelected}>Delete portfolio</button>:<button onClick={resetDemo}>Reset demo</button>}
        </div>
      </section>}

      {activeSaved&&portfolioError&&view!=="Methodology"&&<p role="alert" className="saved-allocation-note">{portfolioError}</p>}
      {activeSaved&&view==="Overview"&&<div className="saved-allocation-note">
        <div>Allocation as of {activeSaved.asOf} · {activeSaved.source} · {activeSaved.method}</div>
        {activeSaved.proposalRisk&&<div title={activeSaved.proposalRisk.model}>Proposal risk · {horizonLabel(activeSaved.proposalRisk.sessions)} · <b>{(100*activeSaved.proposalRisk.annualVolatility).toFixed(2)}% annualized</b>
          {activeSaved.proposalRisk.grossCoverage!==null&&activeSaved.proposalRisk.grossCoverage<.99999&&<> · {(100*activeSaved.proposalRisk.grossCoverage).toFixed(1)}% covered</>}</div>}
        <span>Hypothetical history</span><button onClick={()=>openMethodology("strategy")}>Methodology ↗</button>
      </div>}
      {importNotice&&<div className="csv-import-status" role="status">{importNotice}<button aria-label="Dismiss upload status" onClick={()=>setImportNotice("")}>×</button></div>}
      <CsvUploadDialog initialKind={csvKind} loaded={{forecasts:forecastBook?.name,prices:uploadedPrices?.name}} onRemove={removeImport} open={csvUploadOpen} onClose={()=>setCsvUploadOpen(false)} onGuide={openCsvGuide} onUpload={upload}/>

      <CoverageTarget.Provider value={coverageTarget}>
      <section className="workspace">
        {primarySection === "Portfolio & Risk" && <div className="section-tabs" role="tablist" aria-label="Portfolio and risk views">
          {(["Overview","Positions","Risk analysis","Benchmarks","Security","Events"] as const).filter(tab=>tab!=="Events"||!(isResearch||isAI||isExample||isArchivedPortfolio)).map(tab=><button key={tab} role="tab" aria-selected={portfolioRiskTab===tab} tabIndex={portfolioRiskTab===tab?0:-1} disabled={isArchivedPortfolio&&tab!=="Overview"} className={portfolioRiskTab===tab?"active":""} onClick={()=>{
            if(tab==="Overview"||tab==="Benchmarks")setView(tab);
            else if(tab==="Events"){setView("Performance");setPerformanceTab("Event Analysis")}
            else if(tab==="Security")setView("Security Analysis");
            else{setView("Risk Analysis");setRiskTab(tab==="Risk analysis"?"Risk & Correlation Forecast":tab)}
          }}>{tab}</button>)}
        </div>}
        {riskWorkspace&&<div className="risk-view-tabs" role="tablist" aria-label="Risk analysis">
          {([["Risk & Correlation Forecast","Forecast risk & correlations"],["Factors","Historical exposures"],["Correlations","Historical correlations"]] as const).map(([id,label])=><button type="button" role="tab" key={id} aria-selected={riskTab===id} tabIndex={riskTab===id?0:-1} onClick={()=>setRiskTab(id)}>{label}</button>)}
        </div>}
        {primarySection==="Research"&&<div className="section-tabs" role="tablist" aria-label="Research views">
          {(["Statistical Model","Historical replay","Risk Targeting"] as const).map(tab=>{
            const active=tab===(isStatisticalView?"Statistical Model":view==="Strategy Analysis"?"Risk Targeting":"Historical replay");
            return <button role="tab" key={tab} aria-selected={active} tabIndex={active?0:-1} className={active?"active":""} onClick={()=>openResearch(tab)}>{tab}</button>
          })}
        </div>}
        {primarySection==="Portfolio Construction"&&<div className="section-tabs" role="tablist" aria-label="Portfolio construction views">
          {(["Optimizer","What-if analysis","Hedge Support","Scenarios"] as const).map(tab=>{
            const target=tab==="Scenarios"?"Scenario Lab":tab;
            const selected=view===target||(tab==="Optimizer"&&view==="Test results");
            return <button key={tab} role="tab" aria-selected={selected} tabIndex={selected?0:-1} className={selected?"active":""} onClick={()=>setView(target)}>{tab}</button>
          })}
        </div>}
        {primarySection!=="About" && editing && !isPublishedFund && !isArchivedPortfolio &&
          <PortfolioEditor key={JSON.stringify([portfolioName,portfolioSource,holdings])}
            initial={holdings} cost={executionCostBps} borrow={shortBorrowRate}
            onCancel={closeEditor} onApply={applyEdits}
            onBaseline={isReadOnlyPortfolio?undefined:()=>setBaselineHoldings(holdings.map(item=>({...item})))}/>}
        {isArchivedPortfolio&&primarySection!=="About"?<PublishedDowPortfolio/>:(isResearch||isExample||isAI)&&primarySection!=="About"&&(view==="Overview"||!overviewSnapshot)?exampleWorkspace:<>

        {primarySection!=="About"&&<PortfolioDataNotice
          holdings={includeCandidates?holdings:holdings.filter(h=>h.value!==0)}
          missingPrices={view==="Scenario Lab"||view==="Hedge Support"||view==="Test results"||view==="Overview"&&overviewRisk.forecast?[]:missingHoldings}
          riskTickers={noticeForecast?.tickers} error={dataError} invalidRequest={dataErrorKind==="request"} onRetry={loadMarketData}/>}
        <div className={primarySection === "About" ? "page-head about-page-head" : "sr-only"}>
          <div className="page-heading-copy"><h1>{displayedViewCopy[0]}</h1>{primarySection!=="About"&&<p>{displayedViewCopy[1]}</p>}</div>

        </div>




        {isPublishedFund && <PublishedFundContext />}
        {primarySection!=="About" && loading && !analytics && <DataLoading />}
        {primarySection!=="About" && !loading && !analytics && !dataError && !positionView && !comparisonActive && view!=="Test results" && view!=="Optimizer" && view!=="Security Analysis" && <DataUnavailable />}
        {!loading && analytics && !factorModel && ((view === "Risk Analysis"&&riskTab==="Factors") || view === "Performance") && <FactorModelUnavailable />}
        {view === "Overview" && analytics && <Overview riskSummary={overviewRiskSummary} total={total} invested={invested} holdings={holdings} analytics={analytics} decomposition={portfolioDecomposition} onSelectTicker={setDrilldownTicker} executionCostBps={executionCostBps} shortBorrowRate={shortBorrowRate} publishedFund={isPublishedFund} />}
        {view==="Test results"&&marketData&&<section className="compare-workspace" aria-label="Test results">
          <div className="construction-controls"><button onClick={()=>{setHistoryTestOpen(true);setView("Optimizer")}}>← Back to test setup</button><button className="compare-method-link" onClick={()=>openMethodology("strategy")}>Methodology ↗</button></div>
          <HistoryTestComparison runs={testRuns} selectedId={selectedTest} onSelect={setSelectedTest} onMonitorRun={id=>{setBenchmarkTest(id);setView("Benchmarks");}} reference={overviewData?.analytics??analytics} payload={marketData} renderChart={(dates,test,original,testName,originalName)=><PerformanceChart key={selectedTest+originalName} portfolio={test} benchmark={original} dates={dates} startDate={dates[0]} endDate={dates.at(-1)!} primaryLabel={testName} secondaryLabel={originalName} large definition="Growth of $1 from the first close of the test. The tested strategy includes its executed trades and configured costs."/>}/>
        </section>}
        {comparisonActive && marketData && (!(isResearch||isAI||isExample)||overviewData) && <PortfolioComparisonWorkspace
          key={bookKey+(currentProposal?.id??"manual")} showCoverageNotice={false}
          comparisonView={view==="Historical replay"?"Historical replay":"Allocation & forecast"}
          setComparisonView={next=>setView(next==="Historical replay"?next:"What-if analysis")}
          onOptimize={()=>{setHistoryTestOpen(false);setView("Optimizer")}} portfolioName={portfolioName}
          savedPortfolios={savedPortfolios} onOpenPortfolio={openPortfolio} onSavePortfolio={saveNewPortfolio}
          showBaseline={portfolioSource==="uploaded"} draft={draft} onDraftChange={setDraft}
          initialWeights={currentProposal?.weights} constructionSnapshot={currentProposal?.snapshot}
          holdings={holdings} savedHoldings={comparisonHoldings} payload={marketData} reference={overviewData?.analytics ?? analytics} baselineHistory={overviewData} historyMode={isResearch?"weekly":isAI?"daily":"monthly"} historyCostBps={isResearch?5:executionCostBps} onMethodology={()=>openMethodology("strategy")} forecast={covarianceForecast} onSelectTicker={setDrilldownTicker} renderPerformance={(current,alternative)=><PerformanceChart portfolio={current.curve} benchmark={alternative.curve} dates={current.dates} startDate={current.startDate} endDate={current.endDate} large primaryLabel="Portfolio history" secondaryLabel="Replayed sizing" definition="Growth of $1 using one set of sizing choices across past holdings. The optimizer is not rerun at historical dates. This is separate from a historical optimizer test."/>}/>}
        {view === "Strategy Analysis" && marketData && (isPublishedFund?<section className="data-state"><div><strong>The fund’s allocation is managed by AQR</strong><p>Daily underlying weights are not available here. Risk Targeting controls cannot change the fund’s historical trades. Choose Default Portfolio to test an allocation rule.</p></div></section>:hasShort?<section className="data-state"><div><strong>Risk Targeting is long-only</strong><p>Choose Default Portfolio or remove short positions. Portfolios with short positions can still be analyzed in Portfolio &amp; Risk, What-if analysis and Scenarios.</p></div></section>:<>
          <div className="segmented vt-nav" role="group" aria-label="Allocation method">
            <button type="button" className={strategyMode==="target"?"on":""} aria-pressed={strategyMode==="target"} onClick={()=>setStrategyMode("target")}>Volatility targeting</button>
            <button type="button" className={strategyMode==="budget"?"on":""} aria-pressed={strategyMode==="budget"} onClick={()=>setStrategyMode("budget")}>Risk budgeting</button>
          </div>
          <div hidden={strategyMode!=="target"}>{covarianceForecast && (!(isResearch||isAI||isExample)||overviewData) ?
            <VolatilityTargeting key={bookKey+analysisStart} panel={navigation.panel} onPanel={navigation.updatePanel} copyURL={navigation.copyURL} payload={marketData} history={overviewData} holdings={holdings} start={analysisStart} end={covarianceForecast.asOf}
              forecast={covarianceForecast} select={setDrilldownTicker}
              renderPerformance={({dates,target,fixed})=><PerformanceChart portfolio={target.curve} benchmark={fixed.curve} dates={dates}
                startDate={dates[0]} endDate={dates.at(-1)!} primaryLabel="Volatility targeting" secondaryLabel="Fixed gross" definition="Both simulations use the same positions, schedule, trading costs and limits."/>}/>
            : <section className="data-state">{overviewRisk.error||"Waiting for portfolio and factor history…"}</section>}</div>
          {strategyMode==="budget" && <StrategyAnalysis onHistoricalTest={()=>{setHistoryTestOpen(true);setView("Optimizer");}} strategy={strategyAnalytics} snapshot={riskTargetSnapshot} isUpdating={strategyBacktestUpdating} total={total} frequency={strategyFrequency} setFrequency={setStrategyFrequency} targetVolatility={strategyTargetVolatility} setTargetVolatility={setStrategyTargetVolatility} targetBeta={strategyTargetBeta} setTargetBeta={setStrategyTargetBeta} maxPosition={strategyMaxPosition} setMaxPosition={setStrategyMaxPosition} applied={deferredStrategyConfig} hasPendingChanges={strategyHasPendingChanges} onRunBacktest={()=>setAppliedStrategyConfig({frequency:strategyFrequency,targetVolatility:strategyTargetVolatility,targetBeta:strategyTargetBeta,maxPosition:strategyMaxPosition})} onResetDraft={()=>{setStrategyFrequency(appliedStrategyConfig.frequency);setStrategyTargetVolatility(appliedStrategyConfig.targetVolatility);setStrategyTargetBeta(appliedStrategyConfig.targetBeta);setStrategyMaxPosition(appliedStrategyConfig.maxPosition)}} onSelectTicker={setDrilldownTicker} payload={marketData} startDate={analytics?.startDate??analysisStart} endDate={analytics?.endDate??analysisEnd} />}
        </>)}
        {view === "Security Analysis" && marketData && <SecurityAnalysisWorkspace holdings={holdings} selectedTicker={selectedTicker} onSelectTicker={setWorkspaceTicker} security={securityAnalytics} forecast={securityForecast} position={securityRisk} total={total} history={securityHistory} onMethodology={openSecurityMethodology} />}
        {benchmarkVisited && marketData && analytics && (!(isResearch||isAI||isExample)||overviewData||benchmarkTest) && <div hidden={view!=="Benchmarks"}><BenchmarkMonitor active={view==="Benchmarks"} betaSource={betaSource} benchmark={benchmark} setBenchmark={setBenchmark} model={benchmarkModel} setModel={setBenchmarkModel} payload={marketData} reference={overviewData?.analytics??analytics} history={overviewData} portfolioName={portfolioName} runs={testRuns} selectedId={benchmarkTest} onSelect={setBenchmarkTest}/></div>}
        {view === "Hedge Support" && marketData && <HedgeSupport payload={marketData} holdings={holdings} history={overviewData} asOf={riskAsOf??analysisEnd} onMethodology={()=>openMethodology("hedges")}/>}
        {isStatisticalView && <StatisticalModel key={demoKey+portfolioSource+(activeSaved?.id??"")} historyMethod={isResearch?"weekly-diversification":"monthly-hindsight"} maxDate={alignedDate??""} historicalPortfolio={isResearch?researchData:isExample?exampleData:null} holdings={holdings} holdingsDate={overviewSnapshot?.date??"undated snapshot"} onModelDate={setStatisticalDate} portfolioName={portfolioName} isAI={isAI}/> }
        {positionView && marketData && <PositionRisk holdings={holdings} total={total} forecast={covarianceForecast} onSelectTicker={setDrilldownTicker}/>}
        {view === "Risk Analysis" && !positionView && !isStatisticalView && analytics && marketData && !(isPublishedFund&&(riskTab==="Risk & Correlation Forecast"||riskTab==="Correlations")) && <RiskWorkspace tab={riskTab} model={factorModel} total={total} holdings={holdings} analytics={analytics} payload={marketData} forecast={covarianceForecast} onSelectTicker={setDrilldownTicker} />}
        {view === "Risk Analysis" && isPublishedFund && (riskTab==="Risk & Correlation Forecast"||riskTab==="Correlations") && <section className="data-state"><div><strong>Underlying holdings history is unavailable</strong><p>The published demo provides the fund’s return series. A cross-security covariance or correlation matrix requires the underlying security universe and dated positions. Use Default Portfolio or an uploaded portfolio for these tools.</p></div></section>}
        {view === "Performance" && analytics && factorModel && marketData && <PerformanceWorkspace tab={performanceTab} setTab={setPerformanceTab} total={total} analytics={analytics} model={factorModel} payload={marketData} holdings={holdings} onSelectTicker={setDrilldownTicker} onExploreCorrelations={openEventCorrelations} />}
        {view === "Scenario Lab" && marketData && <ScenarioLab forecast={covarianceForecast} mode={scenarioMode} setMode={setScenarioMode} market={marketShock} setMarket={setMarketShock} tech={techShock} setTech={setTechShock} total={total} holdings={holdings} payload={marketData} />}
        {view === "Methodology" && <AboutMethodology back={prior&&returnLabel?{label:returnLabel,go:()=>openAnalysis(prior)}:undefined}/>}
        </>}
        {optimizerWorkspaceActive && marketData && (!(isResearch||isAI||isExample)||overviewSnapshot) && <div hidden={view!=="Optimizer"}><PortfolioOptimizer showCoverageNotice={false} useResearchLimits={isResearch} runs={testRuns} onRunsChange={updateTestRuns} onReviewRun={reviewTest} portfolioName={portfolioName} forecastBook={forecastBook} onUploadForecasts={()=>openUpload("forecasts")} historyTestOpen={historyTestOpen} onHistoryTestOpenChange={setHistoryTestOpen} history={overviewData} referenceHistory={overviewData?.analytics??analytics} key={bookKey} holdings={holdings} payload={marketData} forecast={optimizerBaseForecast??covarianceForecast} cm={cm} riskEstimator={optimizerRiskEstimator} setRiskEstimator={setOptimizerRiskEstimator} onAsOfChange={setAnalysisEnd} onSelectTicker={setDrilldownTicker}
          onExecutionChange={executionBps=>setOptimizerProposal(prev=>prev?{...prev,snapshot:{...prev.snapshot,executionBps}}:null)}
          onInvalidate={()=>{if(optimizerProposal){setOptimizerProposal(null);setDraft(undefined);}}}
          onApply={(weights,snapshot)=>{
            setDraft(undefined);
            setOptimizerProposal({weights,snapshot,signature:bookKey,id:Date.now()});
            setHistoryTestOpen(false);
            setEditing(false);
            setView("What-if analysis");
          }}/></div>}
        <footer className="site-footer"><span>FactorScope</span><p>Daily US equity portfolio analytics</p></footer>
      </section>
      </CoverageTarget.Provider>
      {view !== "Security Analysis" && drilldownTicker && selectedHolding && marketData && <SecurityDrilldown holding={selectedHolding} security={securityAnalytics} forecast={securityForecast} position={securityRisk} total={total} history={securityHistory} onMethodology={openSecurityMethodology} onClose={() => setDrilldownTicker(null)} />}
    </main>
  );
}



function PortfolioEditor({initial,cost,borrow,onCancel,onApply,onBaseline}:{
  initial:Holding[];cost:number;borrow:number;onCancel:()=>void;
  onApply:(items:Holding[],cost:number,borrow:number)=>void;onBaseline?:()=>void;
}){
  // Changes stay local to the editor. Cancelling unmounts only this component.
  const [holdings,setHoldings]=useState(initial);
  const [pendingInput,setPendingInput]=useState(false);
  const [executionCostBps,setExecutionCostBps]=useState(cost);
  const [shortBorrowRate,setShortBorrowRate]=useState(borrow);
  const [portfolioError,setPortfolioError]=useState<string|null>(null);
  const [addingSecurity,setAddingSecurity]=useState(false);
  const [securitySearch,setSecuritySearch]=useState("");
  const editorRef=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>editorRef.current?.scrollIntoView({behavior:"smooth",block:"start"}));
    return()=>cancelAnimationFrame(frame);
  },[]);
  const total=holdings.reduce((sum,h)=>sum+h.value,0);
  const stocks=holdings.filter(h=>h.ticker!=="CASH");
  const longExposure=stocks.reduce((sum,h)=>sum+Math.max(0,h.value),0);
  const shortExposure=stocks.reduce((sum,h)=>sum+Math.max(0,-h.value),0);
  const grossExposure=longExposure+shortExposure;
  const invested=longExposure-shortExposure;
  const hasShort=shortExposure>.5;
  const changed=pendingInput||cost!==executionCostBps||borrow!==shortBorrowRate||
    holdings.length!==initial.length||holdings.some((h,i)=>
      h.ticker!==initial[i].ticker||h.name!==initial[i].name||h.value!==initial[i].value);
  function applySecurityValue(items: Holding[], ticker: string, requestedValue: number) {
    if(ticker==="CASH")return items;
    const targetValue=Number.isFinite(requestedValue)?requestedValue:0;
    const currentValue=items.find(item=>item.ticker===ticker)?.value??0;
    const delta=targetValue-currentValue;
    if(!delta)return items;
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
  return (
    <div id="portfolio-editor" className="editor-panel" ref={editorRef}>
      <div className="panel-head">
        <h2>Edit positions</h2>
        <div className="panel-actions">
          {onBaseline&&<button className="secondary-action" disabled={changed} onClick={onBaseline}>Save current as baseline</button>}
          <button className="secondary-action" onClick={normalizeInvested}>{hasShort?"Normalize to 200% gross":"Normalize invested to 100%"}</button>
          <button className="secondary-action" onClick={()=>setAddingSecurity(current=>!current)}><Icon name="plus" /> Add security</button>
          <button className="secondary-action" onClick={onCancel}>Cancel</button>
          <button disabled={!changed} onClick={()=>onApply(holdings,executionCostBps,shortBorrowRate)}>Apply changes</button>
        </div>
      </div>
      {addingSecurity&&<div className="security-picker"><label><span>SEARCH BY TICKER OR COMPANY</span><input autoFocus value={securitySearch} onChange={event=>setSecuritySearch(event.target.value)} onKeyDown={event=>{if(event.key==="Enter")addSecurity(securitySearch)}} placeholder="Try META, Broadcom or JPMorgan"/></label><div className="security-picker-results">{stockCatalog.filter(item=>!holdings.some(holding=>holding.ticker===item[0])&&(!securitySearch.trim()||`${item[0]} ${item[1]}`.toLowerCase().includes(securitySearch.trim().toLowerCase()))).slice(0,8).map(item=><button key={item[0]} onClick={()=>addSecurity(item[0])}><strong>{item[0]}</strong><span>{item[1]}</span><em>{item[2]}</em></button>)}{securitySearch.trim()&&!stockCatalog.some(item=>item[0]===securitySearch.trim().toUpperCase())&&<button className="add-custom-security" onClick={()=>addSecurity(securitySearch)}><strong>ADD {securitySearch.trim().toUpperCase()}</strong><span>Use typed Yahoo Finance ticker</span><em>Verify after loading</em></button>}</div></div>}
      <div className="editor-grid"><span>TICKER</span><span>NAME</span><span>MARKET VALUE</span><span>WEIGHT</span><span />
            {holdings.map((h,index) => {const isCash=h.ticker==="CASH";return <div className={`edit-row ${isCash?"cash-row":""}`} key={`${h.ticker}-${index}`}><input className="ticker-input" aria-label={h.ticker+" ticker"} defaultValue={h.ticker} disabled={isCash}
              onChange={e=>setPendingInput(e.target.value!==h.ticker)}
              onBlur={e=>{setPendingInput(false);if(e.currentTarget.value!==h.ticker)updateTicker(h.ticker,e.currentTarget.value)}}/><input className="name-input" aria-label={h.ticker+" name"} value={isCash?(hasShort?"Cash and collateral":"Cash (residual)"):h.name} disabled={isCash} onChange={e=>updateName(h.ticker,e.target.value)}/><label>$ <input aria-label={h.ticker+" market value"} value={Math.round(h.value*100)/100} readOnly={isCash} onChange={e => updateValue(h.ticker, Number(e.target.value))} /></label><label className="weight-field"><input key={`${h.ticker}-${(h.value/Math.max(total,1)).toFixed(6)}`} value={isCash?(h.value/Math.max(total,1)*100).toFixed(2):undefined} defaultValue={isCash?undefined:(h.value / Math.max(total,1) * 100).toFixed(2)} readOnly={isCash} onChange={e=>setPendingInput(e.currentTarget.value!==e.currentTarget.defaultValue)} onBlur={e=>{
              setPendingInput(false);
              const percent=Number(e.currentTarget.value);
              if(!Number.isFinite(percent)){e.currentTarget.value=e.currentTarget.defaultValue;return;}
              if(!isCash && percent!==Number(e.currentTarget.defaultValue))updateWeight(h.ticker,percent);
            }} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}} aria-label={`${h.ticker} portfolio weight`}/><span>%</span>{!isCash&&<button type="button" className={`position-side ${h.value<0?"is-short":""}`} aria-label={`Change ${h.ticker} position side`} onClick={()=>updateValue(h.ticker,h.value<0?Math.abs(h.value):-(Math.abs(h.value)||total*.01))}>{h.value<0?"Short":"Long"}</button>}</label><button aria-label={`Remove ${h.ticker}`} disabled={isCash} onClick={() => remove(h.ticker)}>×</button></div>})}
          </div>{hasShort?<><div className="allocation-summary exposure-summary"><span><b>LONG</b>{(longExposure/Math.max(total,1)*100).toFixed(1)}%</span><span><b>SHORT</b>{(shortExposure/Math.max(total,1)*100).toFixed(1)}%</span><span><b>GROSS</b>{(grossExposure/Math.max(total,1)*100).toFixed(1)}%</span><span><b>NET</b>{(invested/Math.max(total,1)*100).toFixed(1)}%</span><span><b>CASH / COLLATERAL</b>{money(total-invested)}</span></div><div className="cost-assumptions"><label><span>EXECUTION COST</span><input type="number" min="0" step="1" value={executionCostBps} onChange={event=>setExecutionCostBps(Math.max(0,Number(event.target.value)||0))}/><b>bps</b></label><label><span>SHORT BORROW</span><input type="number" min="0" step=".1" value={shortBorrowRate} onChange={event=>setShortBorrowRate(Math.max(0,Number(event.target.value)||0))}/><b>% p.a.</b></label></div></>:<div className="allocation-summary"><span><b>INVESTED</b>{(invested/Math.max(total,1)*100).toFixed(1)}%</span><span className={(total-invested)<0?"leveraged":""}><b>{(total-invested)<0?"BORROWED CASH":"CASH RESIDUAL"}</b>{money(total-invested)} · {((total-invested)/Math.max(total,1)*100).toFixed(1)}%</span></div>}<div className={`editor-foot ${portfolioError?"editor-error":""}`}>{portfolioError??(hasShort?"Positive values are long positions; negative values are shorts. Dollar or weight edits change only that security and cash/collateral. Costs are explicit assumptions, not embedded in Yahoo prices.":"Changing a security’s dollars or weight changes only that position and the cash residual. Other security weights remain untouched. Negative cash represents an over-allocated portfolio; normalize only when you choose to.")}</div>
        </div>
  );
}

function Overview({ riskSummary, total, invested, holdings, analytics, decomposition, onSelectTicker, executionCostBps, shortBorrowRate, publishedFund = false }: { total: number; invested: number; holdings: Holding[]; analytics: PortfolioAnalytics; decomposition: SecurityDrilldownAnalytics["decomposition"] | null; onSelectTicker: (ticker: string) => void; executionCostBps:number; shortBorrowRate:number; publishedFund?:boolean; riskSummary?:ReactNode }) {
  const positionNames = new Map(holdings.map((holding) => [holding.ticker, holding]));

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
      <Metric label="TOTAL RETURN" value={pct(analytics.totalReturn * 100)} sub="Selected period" />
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
      <PortfolioHoldings positions={holdings} total={total} onSelectTicker={onSelectTicker}/>
      <article className="panel insight-panel"><PanelTitle title="Portfolio summary" meta="Descriptive statistics" />{hasShort?<><Insight tone="amber" title="Gross and net exposure" text={`${money(longExposure)} long and ${money(shortExposure)} short produce ${money(grossExposure)} gross exposure and ${money(invested)} net exposure.`}/><Insight tone="red" title="Estimated carrying cost" text={`${money(estimatedCosts)} combines one-way execution and annualized borrow assumptions over the selected replay window.`}/></>:<><Insight tone="amber" title="Invested capital" text={`${money(invested)} is invested across ${holdings.filter(h=>h.ticker!=="CASH"&&h.value!==0).length} positions.`} /><Insight tone="red" title="Cash allocation" text={`${money(total-invested)} represents ${(((total-invested)/total)*100).toFixed(1)}% of current portfolio value.`} /></>}<Insight tone="green" title="Analysis window" text={`${analytics.startDate} through ${analytics.endDate}, using daily adjusted prices.`} /></article>
    </section>
  </>;
}

function TickerLink({ holding, onSelect, showSector = false }: { holding: Holding; onSelect: (ticker: string) => void; showSector?: boolean }) {
  return <button className="ticker-link" aria-label={`Analyze ${holding.ticker} security`} onClick={() => onSelect(holding.ticker)}><span><b>{holding.ticker}</b><small>{holding.name}{showSector ? ` · ${holding.sector}` : ""}</small></span><em>Analyze →</em></button>;
}

type SecurityProps={
  holding:Holding; security:SecurityDrilldownAnalytics|null; total:number;
  forecast:CovarianceForecastAnalytics|null; position?:ReturnType<typeof positionForecast>["rows"][number];
  history:SecurityHoldingHistory|null; onMethodology:()=>void;
};
function SecurityAnalysisContent({holding,security,forecast,position,total,history,onMethodology}:SecurityProps) {
  const [basis, setBasis] = useState<"buyHold" | "portfolio">("buyHold");
  const heldDecomposition = useMemo(() => security ? securityPortfolioDecomposition(security, history) : null, [security, history]);
  if(!security) return <article className="panel security-missing" role="status">
    <PanelTitle title={holding.ticker+" · incomplete history"} meta={history?[history.dates[0],history.dates.at(-1)].join(" — "):"Selected period"}/>
    <p>Buy-and-hold return and factor attribution require aligned price and factor history for {holding.ticker}.</p>
    <dl className="relationship-list">
      <div><dt>Portfolio weight</dt><dd>{(holding.value/total*100).toFixed(2)}%</dd></div>
      <div><dt>Contribution while held</dt><dd>{history?.contribution.at(-1)!=null?pp(history.contribution.at(-1)!*100):"Unavailable"}</dd></div>
      <div><dt>Share of forecast risk</dt><dd>{position?.riskShare==null?"Unavailable":(position.riskShare*100).toFixed(1)+"%"}</dd></div>
    </dl>
    <button className="method-link" onClick={onMethodology}>Methodology ↗</button>
  </article>;
  const decomposition = basis === "buyHold" ? security.decomposition : heldDecomposition;
  const weight = holding.value / total;
  const maxExposure = Math.max(...security.factorExposures.map((factor) => Math.abs(factor.exposure)), .01);
  const idiosyncraticVariance = 1 - security.rSquared;
  return <>
    <div className="security-analysis-toolbar"><div className="security-analysis-tabs" role="tablist" aria-label="Security return basis"><button role="tab" id="security-buy-hold" aria-controls="security-analysis-panel" aria-selected={basis === "buyHold"} tabIndex={basis === "buyHold" ? 0 : -1} onClick={() => setBasis("buyHold")}>Buy &amp; hold</button><button role="tab" id="security-portfolio" aria-controls="security-analysis-panel" aria-selected={basis === "portfolio"} tabIndex={basis === "portfolio" ? 0 : -1} onClick={() => setBasis("portfolio")}>Contribution to portfolio</button></div><button className="method-link" onClick={onMethodology}>Methodology ↗</button></div>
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
          <article className="panel security-portfolio"><PanelTitle title="Current portfolio" meta={forecastDescription(forecast)} />
            <dl className="relationship-list">
              <div><dt>Portfolio weight</dt><dd>{(weight*100).toFixed(1)}%</dd></div>
              <div><dt>Share of forecast risk</dt><dd>{!position?"Unheld":position.riskShare==null?"Unavailable":(position.riskShare*100).toFixed(1)+"%"}</dd></div>
              <div><dt>Annual risk contribution</dt><dd>{position?.annualRisk==null?"—":money(position.annualRisk)}</dd></div>
              <div><dt>Historical return correlation</dt><dd>{security.correlationWithPortfolio.toFixed(2)}</dd></div>
            </dl>

          </article>

          <article className="panel security-factors"><PanelTitle title="Factor exposure" meta="Historical fit · buy and hold" />
            <div className="security-factor-head"><span>FACTOR</span><span>EXPOSURE</span><span>SENSITIVITY</span></div>
            {security.factorExposures.map((factor) => <div className="security-factor-row" key={factor.name}><strong>{factor.name}</strong><div className="security-factor-track"><i className={factor.exposure < 0 ? "negative" : ""} style={{ width: `${Math.abs(factor.exposure)/maxExposure*48}%` }} /></div><b>{factor.exposure >= 0 ? "+" : ""}{factor.exposure.toFixed(2)}</b></div>)}
          </article>
          <article className="panel security-idio"><PanelTitle title="Explained and unexplained return" meta="Buy-and-hold fit over the displayed period" />
            <div className="security-split"><div><strong>{(security.rSquared*100).toFixed(0)}%</strong><span>Systematic variance</span></div><div><strong>{(idiosyncraticVariance*100).toFixed(0)}%</strong><span>Idiosyncratic variance</span></div></div>
            <div className="security-splitbar"><i style={{width:`${security.rSquared*100}%`}}/><b style={{width:`${idiosyncraticVariance*100}%`}}/></div>
            <dl className="decomposition-list"><div><dt>Observed return</dt><dd>{pct(security.totalReturn*100)}</dd></div><div><dt>Systematic return contribution</dt><dd>{pp(security.systematicReturn*100)}</dd></div><div><dt>Unexplained return contribution</dt><dd>{pp(security.idiosyncraticReturn*100)}</dd></div></dl>

          </article>
        </section></details>
  </>;
}

function SecurityAnalysisWorkspace({holdings,selectedTicker,onSelectTicker,...details}:Omit<SecurityProps,"holding">&{holdings:Holding[];selectedTicker:string|null;onSelectTicker:(ticker:string)=>void}) {
  const holding=holdings.find(h=>h.ticker===selectedTicker);
  const stocks=holdings.filter(h=>h.ticker!=="CASH");
  return <section className="security-workspace">
    <article className="panel security-selector-panel">
      <label><span>SECURITY</span><select aria-label="Select security for analysis" value={selectedTicker??""} onChange={event=>onSelectTicker(event.target.value)}>
        {[true,false].map(active=>{
          const options=stocks.filter(h=>(h.value!==0)===active);
          return options.length?<optgroup key={String(active)} label={active?"Held":"Other securities"}>{options.map(h=><option key={h.ticker} value={h.ticker}>{h.ticker} · {h.name}</option>)}</optgroup>:null;
        })}
      </select></label>
      {holding&&<div className="security-selection-summary"><strong>{holding.ticker}</strong><span>{holding.name} · {holding.sector}</span><b>{money(holding.value)} · {(holding.value/details.total*100).toFixed(1)}% weight</b></div>}
    </article>
    {holding&&<div className="security-analysis-content"><SecurityAnalysisContent key={holding.ticker} holding={holding} {...details}/></div>}
  </section>;
}

function SecurityDrilldown({holding,onClose,...details}:SecurityProps&{onClose:()=>void}) {
  return <div className="drilldown-backdrop" onMouseDown={onClose}>
    <aside className="security-drilldown" role="dialog" aria-modal="true" aria-labelledby="security-drilldown-title" onMouseDown={(event) => event.stopPropagation()}>
      <header className="drilldown-header">
        <div><span className="kicker">SECURITY ANALYSIS</span><div className="security-title"><h2 id="security-drilldown-title">{holding.ticker}</h2><div><strong>{holding.name}</strong><span>{holding.sector} · USD</span></div></div></div>
        <button className="drilldown-close" aria-label="Close security analysis" onClick={onClose}>×</button>
      </header>
      <div className="drilldown-body"><SecurityAnalysisContent key={holding.ticker} holding={holding} {...details}/></div>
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

function forecastDescription(forecast:CovarianceForecastAnalytics|null){
  return forecast ? [forecast.asOf,horizonLabel(forecast.forecastSessions??1),forecast.modelLabel??"CM-IEWMA"].join(" · ") : "Forecast unavailable";
}
function PositionRisk({holdings,total,forecast,onSelectTicker}:{holdings:Holding[];total:number;forecast:CovarianceForecastAnalytics|null;onSelectTicker:(ticker:string)=>void}){
  const {rows,error}=positionForecast(holdings,total,forecast);
  const percent=(n:number|null)=>n===null?"—":(n*100).toFixed(1)+"%";
  return <section className="panel full-table position-forecast">
    <PanelTitle title="Position risk" meta={error||forecastDescription(forecast)+" · Predicted market beta vs Mkt−RF"}/>
    <div className="position-forecast-scroll">
      <div className="position-head"><span>#</span><span>Position</span><span>Market value</span><span>Weight</span><span>Annual vol.</span><span>Market β</span><span>Risk share</span><span>Annual risk</span></div>
      {rows.map(({holding,weight,volatility,beta,riskShare,annualRisk,covered},i)=><div className="position-row" key={holding.ticker}>
        <span>{i+1}</span><div><TickerLink holding={holding} onSelect={onSelectTicker} showSector/>
        {!covered&&<small>Outside model</small>}</div>
        <strong>{money(holding.value)}</strong><span>{percent(weight)}</span><span>{percent(volatility)}</span><span>{beta?.toFixed(3)??"—"}</span>
        <div className="riskbar">{riskShare!==null&&<i className={riskShare<0?"negative":""} style={{width:Math.min(55,Math.abs(riskShare)*300)+"%"}}/>}<b>{percent(riskShare)}</b></div>
        <strong>{annualRisk===null?"—":money(annualRisk)}</strong>
      </div>)}
    </div>
    {!rows.length&&<p className="security-history-empty">No stock positions at this close.</p>}
  </section>;
}

function Performance({ total, analytics, model, onSelectTicker }: { total: number; analytics: PortfolioAnalytics; model: FactorModelAnalytics; onSelectTicker: (ticker: string) => void }) { const maxPnl=Math.max(...analytics.positions.map(p=>Math.abs(p.pnl)),1); const excess=analytics.totalReturn-analytics.benchmarkReturn; const maxLayer=Math.max(...model.layers.map(layer=>Math.abs(layer.returnAttribution)),1); return <section className="performance-layout"><section className="metrics"><Metric label="STARTING VALUE" value={money(total)} sub={analytics.startDate}/><Metric label="ENDING VALUE" value={money(total+analytics.pnl)} sub={`${pct(analytics.totalReturn*100)} portfolio return`} tone="cyan"/><Metric label="TOTAL P&L" value={money(analytics.pnl)} sub="Buy-and-hold historical replay" tone="cyan"/><Metric label="EXCESS RETURN" value={pct(excess*100)} sub={`Portfolio ${pct(analytics.totalReturn*100)} − S&P 500 ${pct(analytics.benchmarkReturn*100)}`} /></section><article className="panel performance-wide"><PanelTitle title="Historical replay" meta="Current holdings · adjusted-price total returns"/><PerformanceChart portfolio={analytics.curve} benchmark={analytics.benchmarkCurve} dates={analytics.dates} startDate={analytics.startDate} endDate={analytics.endDate} large /></article><article className="panel contribution"><PanelTitle title="Position contribution" meta="Analyze any ticker for full detail"/>{analytics.positions.slice().sort((a,b)=>b.pnl-a.pnl).slice(0,8).map(position=><div className="contrib-row" key={position.ticker}><button className="contrib-ticker" aria-label={`Analyze ${position.ticker} security`} onClick={() => onSelectTicker(position.ticker)}>{position.ticker}<span>Analyze →</span></button><div><i className={position.pnl<0?"loss":"gain"} style={{width:`${Math.abs(position.pnl)/maxPnl*100}%`}}/></div><strong className={position.pnl<0?"down":"up"}>{money(position.pnl)}</strong></div>)}</article><article className="panel return-attribution"><PanelTitle title="Factor and idiosyncratic attribution" meta="Arithmetically linked · exact reconciliation"/><div className="attribution-equation">{model.layers.map((layer,index)=><div className="attribution-term" key={layer.name}><span>{layer.name}</span><strong className={layer.returnAttribution<0?"down":"up"}>{money(layer.returnAttribution)}</strong><div className="attribution-track"><i className={layer.returnAttribution<0?"negative":""} style={{width:`${Math.abs(layer.returnAttribution)/maxLayer*48}%`}}/></div>{index<model.layers.length-1&&<em>+</em>}</div>)}<div className="attribution-equals"><em>=</em><span>Observed P&amp;L</span><strong>{money(analytics.pnl)}</strong><small>Difference {money(model.reconciliationDifference)}</small></div></div></article></section>; }

function ScenarioLab({ mode, setMode, market, setMarket, tech, setTech, total, holdings, forecast, payload }: { mode: string; setMode:(v:"Modelled shock"|"Historical replay")=>void; market:number; setMarket:(n:number)=>void; tech:number; setTech:(n:number)=>void; total:number; holdings:Holding[]; forecast:CovarianceForecastAnalytics|null; payload:MarketPayload }) {
  return <ScenarioWorkspace mode={mode} setMode={setMode} market={market} setMarket={setMarket} tech={tech} setTech={setTech} total={total} holdings={holdings} forecast={forecast} payload={payload} renderPerformance={a=><PerformanceChart portfolio={a.curve} benchmark={a.benchmarkCurve} dates={a.dates} startDate={a.startDate} endDate={a.endDate} primaryLabel="Portfolio replay" secondaryLabel="SPY" definition="Covered positions as a share of starting capital."/>} renderDecomposition={d=><DecompositionChart decomposition={d}/>}/>;
}


function DataLoading(){return <section className="data-state"><span className="data-spinner"/><div><strong>Loading adjusted market history</strong><p>Loading adjusted portfolio prices and published daily Fama–French factors.</p></div></section>}
function DataUnavailable(){return <section className="data-state"><div><strong>Not enough aligned price history</strong><p>Choose a longer period or remove positions with limited trading history.</p></div></section>}
function FactorModelUnavailable(){return <section className="data-state"><div><strong>Factor history could not be aligned</strong><p>The portfolio view remains available, but at least 39 daily portfolio returns and matching published factor sessions are needed for attribution. No substitute factors are filled in.</p></div></section>}

function Metric({ label, value, sub, tone="" }: { label:string; value:string; sub:string; tone?:string }) { return <article className={`metric ${tone}`}><span>{label}</span><strong>{value}</strong><small>{sub}</small></article>; }
function PanelTitle({ title, meta }: { title:string; meta:string }) { return <header className="panel-title"><h3>{title}</h3><span>{meta}</span></header>; }
function Insight({tone,title,text}:{tone:string;title:string;text:string}){return <div className={`insight ${tone}`}><i/><div><strong>{title}</strong><p>{text}</p></div></div>}
