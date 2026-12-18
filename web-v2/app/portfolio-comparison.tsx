"use client";
import {compatibleWeights,type SavedPortfolio} from "@/lib/saved-portfolios";
import {isStockTrade,weightChangeLabel} from "@/lib/proposal-analysis";
import {horizonLabel} from "@/lib/forecast-horizon";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { buildAnalytics, type CovarianceForecastAnalytics, type MarketPayload, type PortfolioAnalytics } from "@/lib/analytics";
import { comparisonHoldings, comparisonPresetWeights, replayStatistics } from "@/lib/comparison-portfolio";
import { buildConstructionFactors, constructionMeasures, type ConstructionSnapshot } from "@/lib/portfolio-construction";
import { comparisonHistory, historyWindow } from "@/lib/comparison-history";
import { fixedExposure, optimizerCoverage } from "@/lib/optimizer-coverage";
import OptimizerCoverageNotice from "./optimizer-coverage-notice";
import CompactRiskSummary from './compact-risk-summary';
import ReturnRiskComparison from './return-risk-comparison';
import type { ExamplePortfolioResult } from "@/lib/example-portfolio";

type ComparisonHolding = { ticker: string; value: number; name: string };
const percent = (value: number) => `${(Math.abs(value)<.0005?0:value * 100).toFixed(1)}%`;
const historicalPercent = (value: number) => `${(Math.abs(value)<.00005?0:value*100).toFixed(2)}%`;
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
const change = (value: number, percentValue = false, precision = 2) => {
  const rounded = Number((value * (percentValue ? 100 : 1)).toFixed(precision));
  return `${rounded >= 0 ? "+" : ""}${(rounded === 0 ? 0 : rounded).toFixed(precision)}${percentValue ? " pp" : ""}`;
};

export type ComparisonDraft = {
  source:string;
  weights?:Record<string,number>;
  allowShorts?:boolean;
  allowFinancing?:boolean;
};
type ComparisonView = "Allocation & forecast" | "Historical replay";
type ComparisonProps = {
  showCoverageNotice?:boolean;
  comparisonView:ComparisonView;
  setComparisonView:(view:ComparisonView)=>void;
  baselineHistory?: ExamplePortfolioResult | null;
  historyMode?: "daily" | "monthly" | "weekly";
  historyCostBps?: number;
  onMethodology?: () => void;
  initialWeights?:Record<string,number>;
  constructionSnapshot?:ConstructionSnapshot;
  holdings: ComparisonHolding[];
  savedHoldings: ComparisonHolding[];
  payload: MarketPayload;
  reference: PortfolioAnalytics|null;
  forecast?: CovarianceForecastAnalytics | null;
  onSelectTicker: (ticker: string) => void;
  renderPerformance: (current: PortfolioAnalytics, alternative: PortfolioAnalytics) => ReactNode;
  portfolioName:string;
  savedPortfolios:SavedPortfolio[];
  onSavePortfolio:(name:string,weights:Record<string,number>,details:Pick<SavedPortfolio,"asOf"|"method"|"proposalRisk">,covered:string[])=>SavedPortfolio;
  onOpenPortfolio:(item:SavedPortfolio)=>void;
  onOptimize:()=>void;
  draft?:ComparisonDraft;
  onDraftChange:(next:ComparisonDraft|undefined)=>void;
  showBaseline:boolean;
};

export default function PortfolioComparisonWorkspace({
  showCoverageNotice=true,comparisonView,setComparisonView,initialWeights,constructionSnapshot,
  holdings:sourceHoldings,savedHoldings:sourceSavedHoldings,payload,reference,forecast,onSelectTicker,
  renderPerformance,baselineHistory,historyMode="daily",historyCostBps=0,onMethodology,portfolioName,
  savedPortfolios=[],onSavePortfolio,onOpenPortfolio,onOptimize,draft,onDraftChange,showBaseline
}:ComparisonProps) {
  const isReplay = comparisonView === "Historical replay";
  const coverageForecast=constructionSnapshot?.forecast??forecast;
  const coverage=useMemo(()=>coverageForecast?optimizerCoverage(sourceHoldings,coverageForecast.tickers):{holdings:sourceHoldings,excluded:[],excludedValue:0},[sourceHoldings,coverageForecast]);
  const holdings=coverage.holdings;
  const savedHoldings=useMemo(()=>coverageForecast?optimizerCoverage(sourceSavedHoldings,coverageForecast.tickers).holdings:sourceSavedHoldings,[sourceSavedHoldings,coverageForecast]);
  const [detailView, setDetailView] = useState<"Factor changes" | "Concentration">("Factor changes");
  const [savedComparisons, setSavedComparisons] = useState<{name:string; weights:Record<string,number>; start:string; end:string; borrowing:boolean}[]>([]);
  const [saveName,setSaveName] = useState("");
  const [saveMessage,setSaveMessage] = useState("");
  const storageKey = "factorscope-comparisons-v1:" + holdings.map(h=>h.ticker).sort().join(",");
  useEffect(()=>{try{const items=JSON.parse(localStorage.getItem(storageKey)??"[]");setSavedComparisons(Array.isArray(items)?items.filter(item=>item && typeof item.name==="string" && typeof item.start==="string" && typeof item.end==="string" && item.weights && Object.values(item.weights).every(value=>typeof value==="number"&&Number.isFinite(value))).slice(0,10):[]);}catch{setSavedComparisons([]);}},[storageKey]);
  const [saving,setSaving]=useState(false);
  const [newPortfolio,setNewPortfolio]=useState<SavedPortfolio|null>(null);
  const [replayStart, setReplayStart] = useState(reference?.startDate??"");
  const [replayEnd, setReplayEnd] = useState(reference?.endDate??"");
  const fallbackModel = useMemo(() => constructionSnapshot ? null : buildConstructionFactors(payload, forecast ?? null), [constructionSnapshot, payload, forecast]);
  const snapshot = useMemo<ConstructionSnapshot | null>(() => constructionSnapshot ?? (forecast ? { forecast, factors: fallbackModel?.factors ?? [], expectedReturns: null, objective: "What-if allocation", returnAssumption: null } : null), [constructionSnapshot, forecast, fallbackModel]);
  const replayDates = reference?.dates??[];
  const source=draft?.source??(initialWeights?"optimizer":"current");
  const isOptimizer=source==="optimizer"&&!!initialWeights;
  const preset=source==="baseline"?"Saved baseline":"Current weights";
  const total = holdings.reduce((sum, item) => sum + item.value, 0);
  const fixed=fixedExposure(coverage.excluded,total);
  const universe = holdings;
  const weights = useMemo(() => {
    if(draft?.weights)return draft.weights;
    if(isOptimizer&&initialWeights)return initialWeights;
    return comparisonPresetWeights(universe,new Map(),preset,savedHoldings);
  },[draft?.weights,initialWeights,isOptimizer,universe,preset,savedHoldings]);
  const needsShorts=Object.values(weights).some(value=>value< -1e-9);
  const hasShorts=needsShorts||!!draft?.allowShorts;
  const currentBorrowing=sourceHoldings.some(h=>h.ticker==="CASH"&&h.value/total< -2e-6);
  const allowFinancing=draft?.allowFinancing??(currentBorrowing||
    (source!=="manual"&&Object.values(weights).reduce((a,b)=>a+b,0)+fixed.net>1+2e-6));
  const options=useMemo(()=>savedPortfolios.flatMap(item=>{
    if(!coverageForecast||item.name===portfolioName)return [];
    const allocation=compatibleWeights(item,sourceHoldings,coverageForecast.tickers);
    return allocation?[{id:item.id,name:item.name,allocation,asOf:item.asOf}]:[];
  }),[savedPortfolios,portfolioName,sourceHoldings,coverageForecast]);
  const selected=options.find(item=>item.id===source);
  const hasSavedOption=selected||["current","optimizer","manual","baseline"].includes(source)||source.startsWith("legacy-");
  const legacy=savedComparisons.find((_,index)=>source==="legacy-"+index);
  const title=isOptimizer?"Optimizer proposal":source==="manual"?"Manual changes":
    selected?.name??legacy?.name??(source==="baseline"?"Saved baseline":"Manual changes");
  const proposalAsOf=selected?.asOf??(isOptimizer||source==="manual"?snapshot?.forecast.asOf:undefined);
  const alternativeHoldings = useMemo(() => comparisonHoldings(universe, weights), [universe, weights]);
  const cash = (alternativeHoldings.find(item => item.ticker === "CASH")?.value ?? 0)-coverage.excludedValue;
  const valid = total > 0 && (allowFinancing||cash / total >= -2e-6);
  const currentWeights = useMemo(() => Object.fromEntries(universe.filter(h => h.ticker !== "CASH").map(h => [h.ticker, h.value / total])), [universe, total]);
  const results = useMemo(() => {
    if (!isReplay||!reference) return { current: null, alternative: null, error: "" };
    const current = historyWindow(reference, replayStart, replayEnd, total);
    if (!current || !valid) return { current, alternative: null, error: "" };
    try {
      const alternative = baselineHistory
        ? comparisonHistory(payload, baselineHistory, historyMode, currentWeights, weights, current.startDate, current.endDate, total, historyCostBps)
        : buildAnalytics(payload, alternativeHoldings, { startDate: current.startDate, endDate: current.endDate });
      if (alternative && (alternative.dates.length !== current.dates.length || alternative.dates.some((date, i) => date !== current.dates[i])))
        return { current, alternative: null, error: "The proposed allocation does not cover every date in the selected portfolio history." };
      return { current, alternative, error: "" };
    } catch (error) { return { current, alternative: null, error: (error as Error).message }; }
  }, [reference, payload, baselineHistory, historyMode, historyCostBps, currentWeights, weights, alternativeHoldings, replayStart, replayEnd, total, valid, isReplay]);
  const construction = useMemo(() => {
    if (!snapshot || !valid) return null;
    const current = constructionMeasures(snapshot, Object.fromEntries(universe.filter(h => h.ticker !== "CASH").map(h => [h.ticker, h.value / total])));
    const alternative = constructionMeasures(snapshot, weights);
    return current && alternative ? { current, alternative } : null;
  }, [snapshot, valid, universe, weights, total]);
  const riskMetrics = construction ? [
    { label: "Cash / collateral", a: 1 - fixed.net - construction.current.net, b: 1 - fixed.net - construction.alternative.net, percent: true },
  ] : [];
  const current = results.current, alternative = results.alternative;
  const statistics = current && alternative ? [replayStatistics(current.dates, current.dailyReturns, current.totalReturn, payload), replayStatistics(alternative.dates, alternative.dailyReturns, alternative.totalReturn, payload)] : null;
  const metrics = current && alternative && statistics ? [
    { label: "Historical Sharpe", a: statistics[0].sharpe, b: statistics[1].sharpe, percent: false },
    { label: "Total return", a: current.totalReturn, b: alternative.totalReturn, percent: true },
    { label: "Annualized return (CAGR)", a: statistics[0].annualReturn, b: statistics[1].annualReturn, percent: true },
    { label: "Annualized volatility", a: current.annualVolatility, b: alternative.annualVolatility, percent: true },
    { label: "Max drawdown", a: current.maxDrawdown, b: alternative.maxDrawdown, percent: true },
  ] : [];
  const stocks = universe.filter(item => item.ticker !== "CASH");
  const currentCash = sourceHoldings.filter(item => item.ticker === "CASH").reduce((sum, item) => sum + item.value, 0);
  const changedCount = stocks.filter(item => isStockTrade((weights[item.ticker] ?? 0) - item.value / total)).length;
  const traded=stocks.reduce((sum,h)=>sum+Math.abs((weights[h.ticker]??0)-h.value/total),0);
  function updateDraft(next:ComparisonDraft){
    setSaveMessage("");
    setNewPortfolio(null);
    onDraftChange(next);
  }
  function selectSource(key:string){
    const saved=options.find(item=>item.id===key);
    const previous=savedComparisons.find((_,index)=>key==="legacy-"+index);
    if(previous&&reference){
      setReplayStart(previous.start>=reference.startDate&&previous.start<=reference.endDate?previous.start:reference.startDate);
      setReplayEnd(previous.end<=reference.endDate&&previous.end>=reference.startDate?previous.end:reference.endDate);
    }
    updateDraft({source:key,weights:saved?.allocation??previous?.weights,allowFinancing:previous?.borrowing});
  }
  function setCustomWeights(next:Record<string,number>){
    updateDraft({source:"manual",weights:next,allowFinancing,allowShorts:hasShorts});
  }
  function save(){
    if(!valid||!construction||!snapshot||(!changedCount&&!isOptimizer))return;
    try {
      const {forecast}=snapshot;
      const {gross,volatility}=construction.alternative;
      const item=onSavePortfolio(saveName,weights,{
        asOf:forecast.asOf,method:isOptimizer?snapshot.objective:title,
        proposalRisk:{
          annualVolatility:volatility,sessions:forecast.forecastSessions??1,model:forecast.modelLabel??"CM-IEWMA",
          grossCoverage:gross+fixed.gross>0?gross/(gross+fixed.gross):null,
        },
      },forecast.tickers);
      setNewPortfolio(item);
      setSaving(false);
      setSaveMessage("");
      setSaveName("");
    } catch (error) {setSaveMessage(error instanceof Error?error.message:"Could not save this portfolio.");}
  }
  return <section className={`compare-workspace ${isReplay ? "compare-replay" : "compare-review"}`}>
    {showCoverageNotice&&<OptimizerCoverageNotice excluded={coverage.excluded}/>}
    <section className="panel compare-controls" aria-label="Comparison controls">
      <div className="compare-period-row">
        <div className="compare-context">
          <h2>{isReplay?"Historical sizing replay":source==="current"?"Edit weights · "+portfolioName:portfolioName+" → "+title}</h2>
          <span>{isReplay?"One set of weights applied to historical holdings":
            snapshot?[isOptimizer?snapshot.objective:null,snapshot.forecast.modelLabel??"CM-IEWMA",horizonLabel(snapshot.forecast.forecastSessions??1)+" risk",snapshot.forecast.asOf].filter(Boolean).join(" · "):"Current and proposed weights"}</span>
        </div>
        {isReplay&&reference&&<div className="compare-replay-controls"><label>From<input type="date" aria-label="Comparison start date" value={replayStart} min={replayDates[0]} max={replayEnd} onChange={e=>setReplayStart(e.target.value)}/></label><label>To<input type="date" aria-label="Comparison end date" value={replayEnd} min={replayStart} max={replayDates.at(-1)} onChange={e=>setReplayEnd(e.target.value)}/></label><button onClick={()=>{setReplayStart(reference.startDate);setReplayEnd(reference.endDate);}}>Home-page period</button></div>}
        <div className="construction-controls">
          {isReplay?<button onClick={()=>setComparisonView("Allocation & forecast")}>← What-if analysis</button>:<>
            <button onClick={onOptimize}>{initialWeights?"← Edit setup":"Open optimizer"}</button>
            <button type="button" className="save-portfolio" disabled={!valid||!construction||saving||(!changedCount&&!isOptimizer)} aria-expanded={saving}
              onClick={()=>{setSaving(true);setNewPortfolio(null);setSaveMessage("");}}>Save as new portfolio</button>
          </>}
        </div>
      </div>
      {saving&&!isReplay&&<form className="construction-controls save-portfolio-form" onSubmit={event=>{event.preventDefault();save();}}>
        <label>Portfolio name<input autoFocus required maxLength={60} value={saveName} onChange={event=>{setSaveName(event.target.value);setSaveMessage("");}}/></label>
        <button className="save-portfolio" disabled={!saveName.trim()||!valid||!construction||(!changedCount&&!isOptimizer)}>Save portfolio</button>
        <button type="button" onClick={()=>{setSaving(false);setSaveMessage("");}}>Cancel</button>
        {saveMessage?<span role="alert">{saveMessage}</span>:<span>Stored in this browser only</span>}
      </form>}
      {newPortfolio&&!isReplay&&savedPortfolios.some(p=>p.id===newPortfolio.id)&&<div className="construction-controls save-portfolio-form" role="status">
        <span>Saved “{newPortfolio.name}” in this browser.</span><button onClick={()=>onOpenPortfolio(newPortfolio)}>Open portfolio →</button>
      </div>}
      {isReplay&&proposalAsOf&&replayStart<proposalAsOf&&<p className="compare-workflow-context" role="status">The proposal dates from {proposalAsOf}. Earlier replay dates use weights chosen later.</p>}
      <div className="compare-options-row">
        <div className="compare-toolbar">
          <label>Proposed weights<select value={source} onChange={e=>selectSource(e.target.value)}>
            {initialWeights&&<option value="optimizer">Optimizer proposal</option>}
            <option value="current">Current weights</option>
            {(source==="manual"||!hasSavedOption)&&<option value={source}>Manual changes</option>}
            {showBaseline&&<option value="baseline">Saved baseline</option>}
            {options.length>0&&<optgroup label="Saved portfolios">{options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
            {savedComparisons.length>0&&<optgroup label="Previous comparisons">{savedComparisons.map((item,index)=><option key={index} value={"legacy-"+index}>{item.name}</option>)}</optgroup>}
          </select></label>
          {source==="manual"&&<button onClick={()=>selectSource(initialWeights?"optimizer":"current")}>{initialWeights?"Restore proposal":"Reset to current"}</button>}
        </div>
        <div className="compare-position-permissions">
          <label><input type="checkbox" checked={hasShorts} disabled={needsShorts} onChange={e=>updateDraft({...draft,source,allowShorts:e.target.checked})}/>Allow manual shorts</label>
          <label><input type="checkbox" checked={allowFinancing} onChange={e=>updateDraft({...draft,source,allowFinancing:e.target.checked})}/>Allow cash borrowing</label>
        </div>
        <div className="construction-controls">
          {!isReplay&&reference&&<button className="compare-method-link" onClick={()=>setComparisonView("Historical replay")}>Replay in Research ↗</button>}
          {onMethodology&&<button className="compare-method-link" onClick={onMethodology}>Methodology ↗</button>}
        </div>
      </div>
    </section>
    <div className="compare-connected">
      <article className="panel compare-editor"><header className="panel-title"><h3>Allocation changes</h3><span>Current → Proposed</span></header><div className="compare-allocation-status"><span>{changedCount} changed {changedCount===1?"stock":"stocks"} · {money(total)} capital{snapshot?.executionBps!==undefined&&valid&&changedCount>0&&<> · {money(traded*total*snapshot.executionBps/10000)} est. cost</>}</span></div><div className="compare-holdings-scroll"><table><thead><tr><th>Stock</th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead><tbody>{stocks.map(item => { const a = item.value / total, b = weights[item.ticker] ?? 0; return <tr key={item.ticker}><th><button className="lab-stock" aria-label={`Analyze ${item.ticker} security`} onClick={() => onSelectTicker(item.ticker)}>{item.ticker} ↗</button><small>{item.name}</small></th><td>{percent(a)}</td><td><label className="compare-weight-input"><input aria-label={`${item.ticker} proposed weight`} type="number" min={hasShorts ? undefined : 0} step="0.1" value={Number((b * 100).toFixed(3))} onChange={e => setCustomWeights({ ...weights, [item.ticker]: Math.max(hasShorts ? -Infinity : 0, (Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0) / 100) })} /><span>%</span></label></td><td className={!isStockTrade(b-a)?"":b-a<0?"negative":"positive"}>{weightChangeLabel(b-a)}</td></tr>; })}{coverage.excluded.filter(h=>h.value!==0).map(h=><tr key={h.ticker}><th>{h.ticker}<small>Fixed · outside model</small></th><td>{percent(h.value/total)}</td><td>{percent(h.value/total)}</td><td>—</td></tr>)}<tr className="lab-cash"><th>CASH</th><td>{percent(currentCash / total)}</td><td>{percent(cash / total)}</td><td>{change((cash - currentCash) / total, true)}</td></tr></tbody></table></div></article>
    <div className="compare-analysis-main">
    <div className="compare-results-grid">
      {isReplay&&
      <article className="panel compare-summary compare-history-summary"><header className="panel-title"><h3>Replay statistics</h3><span>{results.current?.startDate ?? replayStart} — {results.current?.endDate ?? replayEnd}</span></header>
        {!valid ? <p className="compare-error" role="alert">Proposed weights exceed available capital. Reduce positions or allow cash borrowing.</p> : !current || !alternative ? <p className="lab-note" role="status">{results.error || "Not enough shared history for this period."}</p> : <div className="compare-table-scroll"><table><thead><tr><th>Metric</th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead><tbody>{metrics.map(row=><tr key={row.label} className={row.label==="Historical Sharpe"?"compare-sharpe-row":undefined}><th>{row.label}</th><td>{row.a===null?"—":row.percent?historicalPercent(row.a):row.a.toFixed(2)}</td><td>{row.b===null?"—":row.percent?historicalPercent(row.b):row.b.toFixed(2)}</td><td>{row.a===null||row.b===null?"—":change(row.b-row.a,row.percent)}</td></tr>)}</tbody></table></div>}
        {statistics?.some(s=>s.sharpe===null)&&<p className="lab-note">Sharpe is unavailable without complete cash-benchmark history and nonzero excess-return variability.</p>}
      </article>}
          {!isReplay&&<div className="compare-risk-stack">{construction&&snapshot?.returnAssumption&&(snapshot.relativeSignals||snapshot.expectedReturns)&&<ReturnRiskComparison assumption={snapshot.returnAssumption} returns={(snapshot.expectedReturns??snapshot.relativeSignals)!} current={snapshot.forecast.tickers.map(t=>currentWeights[t]??0)} proposed={snapshot.forecast.tickers.map(t=>weights[t]??0)} currentVol={construction.current.volatility} proposedVol={construction.alternative.volatility} asOf={snapshot.forecast.asOf} alternativeLabel="Proposed" onMethodology={onMethodology}/>}<CompactRiskSummary excludedHoldings={coverage.excluded} showExclusions={false} forecast={snapshot?.forecast??null} weights={currentWeights} alternative={weights} alternativeLabel="Proposed" capital={total} error={!valid?"Proposed weights exceed available capital. Reduce positions or allow cash borrowing.":undefined} onSelectTicker={onSelectTicker} onMethodology={onMethodology}/>          <details className="panel compare-summary risk-summary-extra"><summary>Cash &amp; trades</summary>{!valid?<p className="compare-error" role="alert">Proposed weights exceed available capital. Reduce positions or allow cash borrowing.</p>:!construction?<p className="lab-note">Risk data does not cover every asset in this comparison.</p>:<div className="compare-table-scroll"><table><thead><tr><th>Measure</th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead><tbody>{riskMetrics.map(row=><tr key={row.label}><th>{row.label}</th><td>{row.a===null?"—":row.percent?percent(row.a):row.a.toFixed(3)}</td><td>{row.b===null?"—":row.percent?percent(row.b):row.b.toFixed(3)}</td><td>{row.a===null||row.b===null?"—":change(row.b-row.a,row.percent,row.percent?2:3)}</td></tr>)}<tr><th>Traded stock weight</th><td>—</td><td>{percent(traded)}</td><td>{money(traded*total)}</td></tr></tbody></table></div>}</details></div>}
    </div>
    {!isReplay&&<div className="compare-detail-tabs" role="tablist" aria-label="Forecast detail">{(["Factor changes","Concentration"] as const).map(tab=><button role="tab" aria-selected={detailView===tab} className={detailView===tab?"active":""} key={tab} onClick={()=>setDetailView(tab)}>{tab}</button>)}</div>}
    {isReplay && current && alternative && <article className="panel compare-chart"><header className="panel-title"><h3>Historical replay · one sizing proposal</h3><span>{current.startDate} — {current.endDate}</span></header>{renderPerformance(current, alternative)}</article>}
    <div className="compare-detail-panel">

      <div className="compare-analysis">
          {!isReplay&&detailView==="Factor changes"&&construction&&<article className="panel compare-summary"><header className="panel-title"><h3>Factor comparison</h3><span>Same model · {snapshot?.forecast.asOf}</span></header>{construction.current.factors.length?<div className="compare-table-scroll"><table><thead><tr><th>Factor</th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead><tbody>{construction.current.factors.map((factor,i)=>{const after=construction.alternative.factors[i].exposure;return <tr key={factor.name}><th>{factor.name}{factor.unit&&<small>{factor.unit} · {factor.asOf}</small>}</th><td>{factor.exposure.toFixed(3)}</td><td>{after.toFixed(3)}</td><td>{change(after-factor.exposure,false,3)}</td></tr>;})}</tbody></table></div>:<p className="lab-note">Aligned factor history is unavailable for this model date.</p>}</article>}
      </div>
    </div>
    {!isReplay&&detailView==="Concentration"&&construction&&<article className="panel compare-summary"><header className="panel-title"><h3>Position risk contributions</h3><span>Signed share of forecast variance</span></header><div className="compare-table-scroll"><table><thead><tr><th>Stock</th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead><tbody>{[...new Set([...construction.current.concentration.positions,...construction.alternative.concentration.positions].map(p=>p.ticker))].sort((a,b)=>(construction.alternative.concentration.positions.find(p=>p.ticker===b)?.riskShare??0)-(construction.alternative.concentration.positions.find(p=>p.ticker===a)?.riskShare??0)).map(ticker=>{const a=construction.current.concentration.positions.find(p=>p.ticker===ticker)?.riskShare??(construction.current.volatility>1e-8?0:null),b=construction.alternative.concentration.positions.find(p=>p.ticker===ticker)?.riskShare??(construction.alternative.volatility>1e-8?0:null);return <tr key={ticker}><th><button className="lab-stock" onClick={()=>onSelectTicker(ticker)}>{ticker} ↗</button></th><td>{a===null?"—":percent(a)}</td><td>{b===null?"—":percent(b)}</td><td>{a===null||b===null?"—":change(b-a,true)}</td></tr>;})}</tbody></table></div></article>}
    </div></div>
  </section>;
}
