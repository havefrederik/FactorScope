"use client";
import MethodologyLink from "./methodology-link";
import ProposalAnalysis from "./proposal-analysis";
import {isStockTrade,proposedTradesCsv,weightChangeLabel,constraintDetails,restoreFactorLimits,tradeEffects} from "@/lib/proposal-analysis";
import {portfolioRiskModel} from '@/lib/optimizer-risk-model';
import {defaultForecastOptions,forecastHorizons,horizonLabel,horizonVolatility,validateForecastOptions,type ForecastOptions} from '@/lib/forecast-horizon';
import { useEffect,useMemo,useRef,useState } from "react";
import { forecastsAt, type ForecastBook } from "@/lib/portfolio-imports";
import type {CmState} from "./use-cm-forecast";
import { factorDefs,type PortfolioAnalytics,type CovarianceForecastAnalytics,type MarketPayload } from "@/lib/analytics";
import { optimizePortfolio,zeroNetRatioMessage,type OptimizerInput,type OptimizerResult,type ExposureLimit } from "@/lib/portfolio-optimizer";
import { parseCustomExposures,validateCustomExposureSnapshot,type CustomExposure } from "@/lib/custom-exposures";

import { buildConstructionFactors,type ConstructionSnapshot,type ConstructionFactor } from "@/lib/portfolio-construction";
import {objectiveChoices,objectiveChoice,selectObjective,shortExposureStatus,exposurePresets,matchingExposurePreset,minimumNetTrade,type ObjectiveChoice} from "@/lib/optimizer-controls";
import { compareReturnRisk,buildOptimizerReturns,defaultReturnAssumption,restoreReturnAssumption,type ReturnAssumption } from "@/lib/optimizer-returns";

import { riskEstimators, type RiskEstimator } from "@/lib/shrinkage-risk";
import type { StatisticalDisplay, StatisticalMetadata } from "@/lib/statistical-public";

import {summarizeCovariance} from '@/lib/covariance-comparison';
import {type AcademicFactors} from '@/lib/academic-factors';
import { fixedExposure, includeFixedExposure, optimizerCoverage } from "@/lib/optimizer-coverage";
import OptimizerCoverageNotice from "./optimizer-coverage-notice";
import type {HindsightRun} from "@/lib/hindsight-runs";
import OptimizerBacktest from './optimizer-backtest';
import type {ExamplePortfolioResult} from '@/lib/example-portfolio';
import type {FundamentalDisplay} from '@/lib/fundamental-risk';
type RiskChoice={data:{forecast:CovarianceForecastAnalytics;components:ConstructionFactor[];factors?:ConstructionFactor[];specificVolatility?:number[]}|null;error:string};
type Holding={ticker:string;name:string;value:number;sector?:string};
type FactorLimit={on:boolean;min:string;max:string};
const percent=(n:number)=>`${(Math.abs(n)<.00005?0:n*100).toFixed(2)}%`;
const delta=(n:number)=>`${Math.abs(n)<.00005||n>=0?"+":""}${(Math.abs(n)<.00005?0:n*100).toFixed(2)} pp`;
const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(Math.abs(n)<.5?0:n);
const dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);

export default function PortfolioOptimizer({showCoverageNotice=true,useResearchLimits=false,runs,onRunsChange,onReviewRun,portfolioName,forecastBook=null,onUploadForecasts,historyTestOpen=false,onHistoryTestOpenChange,history,referenceHistory,holdings:sourceHoldings,payload,forecast:baseForecast,cm,onApply,onInvalidate,onExecutionChange,onSelectTicker,onAsOfChange,riskEstimator,setRiskEstimator}:{showCoverageNotice?:boolean;useResearchLimits?:boolean;runs:HindsightRun[];onRunsChange:(runs:HindsightRun[])=>void;onReviewRun:(id:string)=>void;portfolioName:string;forecastBook?:ForecastBook|null;onUploadForecasts?:()=>void;historyTestOpen?:boolean;onHistoryTestOpenChange:(open:boolean)=>void;history?:ExamplePortfolioResult|null;referenceHistory?:PortfolioAnalytics|null;holdings:Holding[];payload:MarketPayload;forecast:CovarianceForecastAnalytics|null;cm?:CmState;onInvalidate?:()=>void;onExecutionChange?:(bps:number)=>void;onApply:(weights:Record<string,number>,snapshot:ConstructionSnapshot)=>void;onSelectTicker:(ticker:string)=>void;onAsOfChange:(date:string)=>void;riskEstimator:RiskEstimator;setRiskEstimator:(model:RiskEstimator)=>void}){
  const mode=historyTestOpen?"hindsight":"optimizer";
  const isCm=riskEstimator==="CM-IEWMA";
  const waiting=isCm&&cm?.pending;
  const usesFactors=riskEstimator!=="Ledoit–Wolf"&&!isCm;
  // Retain the controls while the worker runs. Never solve or report risk with a placeholder.
  const tickers=baseForecast?.tickers??[];
  const coverage=useMemo(()=>optimizerCoverage(sourceHoldings,tickers),[sourceHoldings,baseForecast]);
  const {holdings,excluded}=coverage;
  const total=holdings.reduce((s,h)=>s+h.value,0);
  const fixed=fixedExposure(excluded,total);
  const [forecastOptions,setForecastOptions]=useState<ForecastOptions>(defaultForecastOptions);
  const [shrinkageMode,setShrinkageMode]=useState<"Automatic"|"Manual">("Automatic");
  const [manualShrinkage,setManualShrinkage]=useState("0");
  const settingsInputRef=useRef<HTMLInputElement>(null);
  const [modelRetry,setModelRetry]=useState(0);
  const [residualSelection,setResidualSelection]=useState<number[]>([]);
  const [statSelection,setStatSelection]=useState<number[]>([]),[statData,setStatData]=useState<{key:string;data:StatisticalDisplay|null;error:string}>({key:"",data:null,error:""});
  const isFundamental=riskEstimator==='Fundamental factors',isAcademic=riskEstimator==='Fama–French 5 + momentum';
  const [namedSelection,setNamedSelection]=useState<number[]|null>(null);
  const [fundMeta,setFundMeta]=useState<{factorNames:string[];components:number;selectableFactors:boolean}|null>(null);
  const shrinkageOverride=shrinkageMode==='Manual'?Number(manualShrinkage)/100:null;
  const fundKey=JSON.stringify([baseForecast?.asOf,tickers,residualSelection,namedSelection,shrinkageMode,manualShrinkage]);
  const [fundData,setFundData]=useState<{key:string;data:FundamentalDisplay|null;error:string;date:string}>({key:'',data:null,error:'',date:''});
  const [academicData,setAcademicData]=useState<{data:AcademicFactors|null;error:string}>({data:payload.academicFactors??null,error:''});
  useEffect(()=>{
    if(!isFundamental||!baseForecast)return;
    const controller=new AbortController(),url='https://factorscope-v2.frede2200.chatgpt.site/api/fundamental-model';
    setFundData({key:fundKey,data:null,error:'',date:''});let date='';
    (async()=>{const response=await fetch(url,{signal:controller.signal});const meta=await response.json();if(!response.ok)throw Error(meta.error||'Fundamental model unavailable.');date=meta.asOf;setFundMeta(meta);
      if(date!==baseForecast.asOf)throw Error(`Fundamental forecast available for ${date}. Select its model date to continue.`);
      const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({asOf:baseForecast.asOf,tickers,selected:residualSelection,fundamental:namedSelection??undefined,shrinkage:shrinkageOverride})});const data=await r.json();if(!r.ok)throw Error(data.error||'Fundamental coverage unavailable.');
      setFundData({key:fundKey,data,error:'',date});
    })().catch(e=>{if(!controller.signal.aborted)setFundData({key:fundKey,data:null,error:e instanceof TypeError?"Could not load the fundamental model. Retry, or choose another covariance estimator.":e.message,date});});return ()=>controller.abort();
  },[isFundamental,fundKey,modelRetry]);
  useEffect(()=>{
    if(!isAcademic||academicData.data)return;const controller=new AbortController();setAcademicData({data:null,error:''});
    fetch('/api/academic-factors',{signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'Academic factors unavailable.');setAcademicData({data,error:''});}).catch(e=>{if(!controller.signal.aborted)setAcademicData({data:null,error:e.message});});return ()=>controller.abort();
  },[isAcademic,modelRetry]);
  const riskChoice=useMemo<RiskChoice>(()=>{try{
    if(isCm)return cm?.result
      ?{data:{forecast:cm.result.forecast,components:[]},error:""}
      :{data:null,error:cm?.error||"Calculating CM-IEWMA…"};
    if(!baseForecast)return {data:null,error:''};if(shrinkageMode==='Manual'&&(!manualShrinkage.trim()||!Number.isFinite(Number(manualShrinkage))||Number(manualShrinkage)<0||Number(manualShrinkage)>100))throw Error('Enter shrinkage between 0% and 100%.');const weights=tickers.map(t=>(holdings.find(h=>h.ticker===t)?.value??0)/total);
    if(isFundamental){if(fundData.key!==fundKey||!fundData.data)return {data:null,error:fundData.key===fundKey&&fundData.error||'Loading fundamental forecast…'};const d=fundData.data;
      return {data:{forecast:{...baseForecast,...summarizeCovariance(d.covariance,tickers,weights),observations:d.observations,expertWeights:[],modelLabel:d.modelLabel,shrinkage:d.shrinkage},components:d.components,factors:d.factors,specificVolatility:d.specificVolatility},error:''};}
    if(isAcademic&&!academicData.data)return {data:null,error:academicData.error||'Loading academic factor returns…'};
    return {data:portfolioRiskModel(payload,baseForecast,weights,{riskEstimator,academic:academicData.data,named:namedSelection??undefined,selected:residualSelection,shrinkage:shrinkageOverride,options:forecastOptions}),error:''};
  }catch(e){return {data:null,error:(e as Error).message}}},[isCm,cm?.result,cm?.error,payload,baseForecast,holdings,total,riskEstimator,residualSelection,fundData,fundKey,academicData,shrinkageMode,manualShrinkage,namedSelection,forecastOptions]);
  const rawForecast=riskChoice.data?.forecast??baseForecast;
  const forecast=useMemo(()=>rawForecast?{...rawForecast,forecastSessions:forecastOptions.sessions,horizon:horizonLabel(forecastOptions.sessions),forecastMethod:isAcademic?rawForecast.forecastMethod:'Constant covariance scaling'}:null,[rawForecast,forecastOptions,isAcademic]);
  const statKey=JSON.stringify([baseForecast?.asOf,tickers]);
  useEffect(()=>{
    if(!statSelection.length||!baseForecast)return;
    const controller=new AbortController(),url="https://factorscope-v2.frede2200.chatgpt.site/api/statistical-model";
    setStatData({key:statKey,data:null,error:""});
    (async()=>{const metaResponse=await fetch(url,{signal:controller.signal});if(!metaResponse.ok)throw Error("Statistical models could not be loaded.");const meta=await metaResponse.json() as StatisticalMetadata;
      const asOf=meta.snapshots.filter(s=>s.variant==="ONE_YEAR_EQUAL"&&s.asOf<=baseForecast.asOf).map(s=>s.asOf).sort().at(-1);if(!asOf)throw Error("No statistical model precedes this decision date.");
      const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({variant:"ONE_YEAR_EQUAL",asOf,holdings:tickers.map(ticker=>({ticker,value:1}))})});
      const data=await response.json();if(!response.ok)throw Error(data.error??"Statistical exposures unavailable.");
      if(data.data.stocks.length!==tickers.length)throw Error("Statistical coverage is incomplete.");
      setStatData({key:statKey,data,error:""});
    })().catch(e=>{if(!controller.signal.aborted)setStatData({key:statKey,data:null,error:e.message})});
    return ()=>controller.abort();
  },[statKey,statSelection.length>0]);
  const current=tickers.map(ticker=>(holdings.find(h=>h.ticker===ticker)?.value??0)/total);
  const [objective,setObjective]=useState<OptimizerInput["objective"]>(sourceHoldings.some(h=>h.ticker!=="CASH"&&h.value<0)?"Minimum volatility":"Maximum Sharpe");
  const [longOnly,setLongOnly]=useState(!sourceHoldings.some(h=>h.ticker!=="CASH"&&h.value<0));
  const [shortOnly,setShortOnly]=useState(false),[netRange,setNetRange]=useState(false),[netLower,setNetLower]=useState(-10),[netUpper,setNetUpper]=useState(10);
  const [positionBounds,setPositionBounds]=useState<Record<string,{min:string;max:string}>>({}),[preserveSectors,setPreserveSectors]=useState(false);
  const [newBudget,setNewBudget]=useState(useResearchLimits?100:0),[configurationName,setConfigurationName]=useState("Default"),[saved,setSaved]=useState<Record<string,string>>({}),[notice,setNotice]=useState("");
  const [executionBps,setExecutionBps]=useState(5),[borrowRate,setBorrowRate]=useState(1),[financingRate,setFinancingRate]=useState(0);
  const [customFactors,setCustomFactors]=useState<CustomExposure[]>([]);
  const [net,setNet]=useState(Number(((current.reduce((a,b)=>a+b,0)+fixed.net)*100).toFixed(4)));
  const [gross,setGross]=useState(longOnly?100:200),[cap,setCap]=useState(useResearchLimits?100:5);
  const [turnOn,setTurnOn]=useState(!useResearchLimits),[turn,setTurn]=useState(30);
  const [changeOn,setChangeOn]=useState(false),[change,setChange]=useState(5);
  const [locked,setLocked]=useState<string[]>([]),[returns,setReturns]=useState<Record<string,string>>({});
  const [returnAssumption,setReturnAssumption]=useState<ReturnAssumption>(defaultReturnAssumption);
  const actionRef=useRef<HTMLDivElement>(null),errorRef=useRef<HTMLParagraphElement>(null),allocationRef=useRef<HTMLElement>(null);
  const [limits,setLimits]=useState<Record<string,FactorLimit>>({});
  const [result,setResult]=useState<{data:OptimizerResult;sourceId:string;forecast:CovarianceForecastAnalytics}|null>(null),[error,setError]=useState("");
  const [running,setRunning]=useState(false);
  const [historicalRunning,setHistoricalRunning]=useState(false);
  const editingDisabled=running||historicalRunning;
  useEffect(()=>{try{const raw=JSON.parse(localStorage.getItem("factorscope.optimizer.v1")??"{}");if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.values(raw).every(v=>typeof v==="string"))setSaved(raw);}catch{/* Storage can be unavailable in private browsing. */}},[]);
  useEffect(()=>{if(error){actionRef.current?.scrollIntoView({block:"nearest"});errorRef.current?.focus({preventScroll:true});}},[error]);
  const sectors=[...new Set(holdings.filter(h=>h.ticker!=="CASH").map(h=>h.sector??"Unclassified"))];
  const sectorCoverage=holdings.filter(h=>h.ticker!=="CASH").every(h=>h.sector&&h.sector!=="Unclassified");
  const riskInputs=useMemo(()=>isCm
    ? cm?.result?.constraints??{factors:[],idiosyncraticVolatility:[]}
    : isFundamental||isAcademic?{factors:riskChoice.data?.factors??[],idiosyncraticVolatility:riskChoice.data?.specificVolatility??[]}:buildConstructionFactors(riskEstimator==="ETF proxies + residual PCA"?{...payload,academicFactors:undefined}:payload,forecast),[payload,forecast,isFundamental,isAcademic,riskChoice,riskEstimator,isCm,cm?.result]);
  const proxyFactors=riskInputs.factors;
  const [useManual,setUseManual]=useState(false);
  const [chosenHorizon,setChosenHorizon]=useState<number|null>(null);
  const horizons=useMemo(()=>Array.from(forecastBook?.byHorizon.keys()??[]).sort((a,b)=>a-b),[forecastBook]);
  const horizon=chosenHorizon!==null&&horizons.includes(chosenHorizon)?chosenHorizon:horizons.includes(252)?252:horizons[0]??252;
  const usesArchive=objective==="Maximum Sharpe"&&Boolean(forecastBook)&&!useManual&&returnAssumption==="My return forecasts";
  const sourceId=usesArchive?forecastBook!.id+"-"+horizon:"manual";
  const calendar=useMemo(()=>payload.series.SPY?.points.map(p=>p.date)??[],[payload]);
  const dated=useMemo(()=>forecastsAt(forecastBook,horizon,tickers,forecast?.asOf??"",calendar),[forecastBook,horizon,tickers,forecast,calendar]);
  const activeReturns=usesArchive?dated.values:returns;
  const assumedReturns=useMemo(()=>{try{return {values:buildOptimizerReturns({tickers,current,mode:returnAssumption,side:longOnly?"long":shortOnly?"short":"both",idiosyncraticVolatility:riskInputs.idiosyncraticVolatility,covariance:forecast?.covarianceMatrix,overrides:returnAssumption==="My return forecasts"?activeReturns:{}}),error:""};}catch(e){return {values:[] as number[],error:e instanceof Error?e.message:"Invalid return assumptions."};}},[tickers,holdings,forecast,returnAssumption,longOnly,shortOnly,riskInputs,activeReturns]);
  const editReturns=objective==="Maximum Sharpe"&&returnAssumption==="My return forecasts";
  const objectiveLabel=objectiveChoice(objective,returnAssumption);
  const exposurePreset=matchingExposurePreset({longOnly,shortOnly,net:net/100,gross:gross/100,netRange});
  const presetDescription=exposurePresets.find(p=>p.id===exposurePreset)?.description;
  const singleLimits={net:net/100-fixed.net,netMin:netRange?netLower/100-fixed.net:undefined,netMax:netRange?netUpper/100-fixed.net:undefined,gross:gross/100-fixed.gross};
  const minimumTrade=minimumNetTrade([...current,fixed.net],(netRange?netLower:net)/100,(netRange?netUpper:net)/100);
  const tradeBlocked=turnOn&&minimumTrade!==null&&Number.isFinite(turn)&&turn/100<minimumTrade-1e-8;
  const requiredTradePercent=minimumTrade===null?0:Math.ceil(minimumTrade*10000-1e-8)/100;
  const tradeReadiness=tradeBlocked?`Reaching this net target requires at least ${requiredTradePercent}% traded weight; your limit is ${turn}%. Other constraints may require more.`:"";
  function applyExposurePreset(id:string){const p=exposurePresets.find(p=>p.id===id);if(!p)return;edited();setLongOnly(p.longOnly);setShortOnly(p.shortOnly);setNetRange(false);setNet(p.net*100);setGross(p.gross*100);}
  function raiseTradingLimit(){edited();setTurn(requiredTradePercent);}

  const shortStatus=shortExposureStatus({current,longOnly,shortOnly,...singleLimits,positionCap:cap/100,positionBounds:tickers.map(t=>({min:positionBounds[t]?.min.trim()?Number(positionBounds[t].min)/100:null,max:positionBounds[t]?.max.trim()?Number(positionBounds[t].max)/100:null})),locked:locked.map(t=>tickers.indexOf(t)),turnoverCap:turnOn?turn/100:null,changeCap:changeOn?change/100:null,newNameGrossCap:newBudget/100});
  function reviewShortLimits(){const label=shortStatus.focus==="allocation"?"Optimizer position cap":shortStatus.focus==="sides"?"Optimizer position sides":"Optimizer gross exposure limit";const control=document.querySelector<HTMLElement>(`[aria-label="${label}"]`);control?.scrollIntoView({block:"center",behavior:"smooth"});control?.focus({preventScroll:true});}

  const statisticalFactors=statData.key===statKey&&statData.data?statSelection.map(k=>({name:`Statistical F${k+1}`,group:"Statistical",unit:"bp per daily 1σ factor move",asOf:statData.data!.asOf,values:tickers.map(t=>statData.data!.data.stocks.find(s=>s.ticker.replace(/-/g,".")===t.replace(/-/g,"."))?.impactBps[k]??NaN)})):[];
  const residualFactors=(isFundamental||isAcademic||riskEstimator==="ETF proxies + residual PCA")?(riskChoice.data?.components??[]).filter((_,i)=>residualSelection.includes(i)):[];
  const factors=[...proxyFactors,...residualFactors,...statisticalFactors,...customFactors];
  function edited(){setResult(null);setError("");onInvalidate?.();}
  function download(filename:string,content:string,type:string){const url=URL.createObjectURL(new Blob([content],{type}));const link=document.createElement("a");link.href=url;link.download=filename;link.click();URL.revokeObjectURL(url);}
  function configuration(){return {version:6,excludedHoldings:excluded,forecastBookId:usesArchive?forecastBook!.id:null,forecastHorizon:usesArchive?horizon:null,forecastOptions,riskEstimator,namedSelection,shrinkageMode,manualShrinkage,residualSelection,statSelection,tickers,objective,longOnly,shortOnly,net,netRange,netLower,netUpper,gross,cap,turnOn,turn,changeOn,change,locked,returns,returnAssumption,limits,positionBounds,preserveSectors,newBudget,customFactors,executionBps,borrowRate,financingRate};}
  function saveConfiguration(){const name=configurationName.trim();if(!name){setNotice("Enter a name for these settings.");return;}try{const next={...saved,[name]:JSON.stringify(configuration())};localStorage.setItem("factorscope.optimizer.v1",JSON.stringify(next));setSaved(next);setNotice(`Settings saved as ${name} in this browser.`);}catch{setNotice("Browser storage is unavailable. Export settings to a file.");}}
  function loadConfiguration(name:string,raw?:string){try{const c=JSON.parse(raw??saved[name]);if(c.objective==="Minimum tracking error")throw Error("This saved setup uses the retired tracking-error objective. Its historical results remain available in Benchmarks. Choose a current objective to create a new setup.");if(c.forecastBookId && (c.forecastBookId!==forecastBook?.id || !horizons.includes(c.forecastHorizon)))throw Error("Upload the original dated forecast CSV before restoring these settings.");if(![3,4,5,6].includes(c.version)||JSON.stringify(c.tickers)!==JSON.stringify(tickers))throw Error("This configuration uses an older methodology or a different universe. Create new settings for this version.");if(!["Minimum volatility","Maximum Sharpe"].includes(c.objective)||![c.net,c.netLower,c.netUpper,c.gross,c.cap,c.turn,c.change,c.newBudget].every(Number.isFinite)||![c.longOnly,c.shortOnly,c.netRange,c.turnOn,c.changeOn,c.preserveSectors].every(v=>typeof v==="boolean")||!Array.isArray(c.locked)||!c.locked.every((v:unknown)=>typeof v==="string")||![c.returns,c.limits,c.positionBounds].every(v=>v&&typeof v==="object"&&!Array.isArray(v))||!Object.values(c.returns).every(v=>typeof v==="string")||!Object.values(c.limits).every((v:any)=>v&&typeof v.on==="boolean"&&typeof v.min==="string"&&typeof v.max==="string")||!Object.values(c.positionBounds).every((v:any)=>v&&typeof v.min==="string"&&typeof v.max==="string"))throw Error("Invalid configuration.");if(c.riskEstimator==="SEC fundamentals + residual PCA")c.riskEstimator="Fundamental factors";if(c.riskEstimator==="Fundamental factors")throw Error("This saved model has no snapshot within the published-factor analysis period. Choose Fama–French or another available estimate.");if(c.namedSelection!==undefined&&c.namedSelection!==null&&(!Array.isArray(c.namedSelection)||new Set(c.namedSelection).size!==c.namedSelection.length||c.namedSelection.some((i:number)=>!Number.isInteger(i)||i<0||i>=50)))throw Error("Invalid factor selection.");c.returnAssumption=restoreReturnAssumption(c.returnAssumption);if(c.returnAssumption==="Proportional to idiosyncratic volatility"){
      if(c.objective==="Maximum Sharpe")throw Error("This setup uses a retired objective. Saved results are still available. Choose a new objective to continue.");
      c.returnAssumption=defaultReturnAssumption;
    }if(!riskEstimators.includes(c.riskEstimator)||![c.residualSelection,c.statSelection].every(v=>Array.isArray(v)&&new Set(v).size===v.length&&v.every((k:number)=>Number.isInteger(k)&&k>=0&&k<(v===c.statSelection?20:60))))throw Error("Invalid model settings.");if(c.shrinkageMode!==undefined&&(!["Automatic","Manual"].includes(c.shrinkageMode)||typeof c.manualShrinkage!=="string"||!c.manualShrinkage.trim()||!Number.isFinite(Number(c.manualShrinkage))||Number(c.manualShrinkage)<0||Number(c.manualShrinkage)>100))throw Error("Invalid shrinkage settings.");const restoredForecast=c.forecastOptions??{sessions:1,weighting:'Equal-weight'};validateForecastOptions(restoredForecast);const custom=validateCustomExposureSnapshot(c.customFactors??[],tickers,forecast?.asOf??"" );edited();setForecastOptions(restoredForecast);setCustomFactors(custom);setExecutionBps(Number.isFinite(c.executionBps)&&c.executionBps>=0?c.executionBps:5);setBorrowRate(Number.isFinite(c.borrowRate)&&c.borrowRate>=0?c.borrowRate:1);setFinancingRate(Number.isFinite(c.financingRate)&&c.financingRate>=0?c.financingRate:0);setObjective(c.objective);setLongOnly(c.longOnly);setShortOnly(c.shortOnly);setNet(c.net);setNetRange(c.netRange);setNetLower(c.netLower);setNetUpper(c.netUpper);setGross(c.gross);setCap(c.cap);setTurnOn(c.turnOn);setTurn(c.turn);setChangeOn(c.changeOn);setChange(c.change);setLocked(c.locked.filter((t:string)=>tickers.includes(t)));setUseManual(!c.forecastBookId&&Boolean(forecastBook));setChosenHorizon(c.forecastHorizon??null);setReturns(c.returns);setReturnAssumption(c.returnAssumption??"My return forecasts");setRiskEstimator(c.riskEstimator);setNamedSelection(c.namedSelection??null);setShrinkageMode(c.shrinkageMode??"Automatic");setManualShrinkage(c.manualShrinkage??"0");setResidualSelection(c.residualSelection);setStatSelection(c.statSelection);setLimits(restoreFactorLimits<FactorLimit>(c.limits));setPositionBounds(c.positionBounds);setPreserveSectors(c.preserveSectors);setNewBudget(c.newBudget);setConfigurationName(name);setNotice(`Loaded ${name}.${c.version<6?" Benchmark monitoring is now separate; rerun to calculate the investment-universe risk model.":""} ${mode==="hindsight"?"Run historical test to test these settings.":"Run optimization to refresh the proposal."}`);}catch(e){setNotice(e instanceof Error?e.message:"Cannot load configuration.");}}
  async function importExposures(file:File){try{if(file.size>2000000)throw Error("Use an exposure CSV under 2 MB.");const imported=parseCustomExposures(await file.text(),tickers,forecast?.asOf??"");edited();setCustomFactors(imported);setLimits(previous=>Object.fromEntries(Object.entries(previous).filter(([name])=>!name.startsWith("Custom: "))));setNotice(`Imported ${imported.length} factor exposure snapshots.`);}catch(e){setError(e instanceof Error?e.message:"Cannot import exposures.");}}
  function editLimit(name:string,patch:Partial<FactorLimit>){edited();setLimits(previous=>({...previous,[name]:{...(previous[name]??{on:false,min:"",max:""}),...patch}}));}
  const statisticalReadiness=statSelection.length&&(statData.key!==statKey||!statData.data||statisticalFactors.some(f=>f.values.some(v=>!Number.isFinite(v))))?statData.error||"Loading complete statistical exposure coverage…":"";
  const returnReadiness=objective==="Maximum Sharpe"?(assumedReturns.error||(!assumedReturns.values.some(v=>Math.abs(v)>1e-12)?usesArchive?`No active non-zero ${horizon}-session forecasts for these holdings on ${forecast?.asOf}. Choose another date or forecast horizon.`:"Enter at least one non-zero expected excess-return forecast under Universe & allocation, or choose a risk-based objective.":"")):"";
  const neutralReadiness=objective==="Maximum Sharpe"?zeroNetRatioMessage(assumedReturns.values,(netRange?netLower:net)/100,(netRange?netUpper:net)/100,editReturns?"forecasts":"preferences"):"";
  const sideIssue=objectiveLabel==="Maximum diversification"&&!longOnly?"Maximum diversification requires long-only weights. Choose Minimum volatility or Maximum expected Sharpe to allow shorts.":"";
  const fixedIssue=excluded.some(h=>Math.abs(h.value/total)>cap/100+1e-8)?"A fixed holding outside the model exceeds the position limit.":excluded.some(h=>longOnly&&h.value<0||shortOnly&&h.value>0)?"Fixed holdings outside the model conflict with the selected position sides.":"";
  const readinessReason=riskChoice.error||sideIssue||fixedIssue||statisticalReadiness||(shortStatus.severity==="error"?shortStatus.detail:"")||tradeReadiness||returnReadiness||neutralReadiness;
  async function run(){
    edited();if(!forecast||waiting)return;
    if(readinessReason){setError(readinessReason);return;}
    const exposures:ExposureLimit[]=[];
    for(const factor of factors){const limit=limits[factor.name];if(!limit?.on)continue;if(!limit.min.trim()&&!limit.max.trim()){setError(`Enter a minimum or maximum for ${factor.name}.`);return;}exposures.push({name:factor.name,values:factor.values,min:limit.min.trim()?Number(limit.min):null,max:limit.max.trim()?Number(limit.max):null});}
    if(preserveSectors){if(!sectorCoverage){setError("Supply a sector for every asset before preserving sector nets.");return;}for(const sector of sectors){const values=tickers.map(t=>holdings.find(h=>h.ticker===t)?.sector===sector?1:0),target=dot(values,current);exposures.push({name:`${sector} net weight`,values,min:target,max:target});}}
    setRunning(true);
    // Let the browser paint the pending state before the bounded numerical solve.
    await new Promise<void>(resolve=>setTimeout(resolve,20));
    if(!actionRef.current || actionRef.current.closest("[hidden]")){setRunning(false);return;}
    try{const solved=optimizePortfolio({covariance:forecast.covarianceMatrix,current,objective,returnInputKind:editReturns?"forecasts":"preferences",expectedReturns:editReturns?assumedReturns.values:forecast.volatilities,longOnly,shortOnly,...singleLimits,positionCap:cap/100,positionBounds:tickers.map(t=>({min:positionBounds[t]?.min.trim()?Number(positionBounds[t].min)/100:null,max:positionBounds[t]?.max.trim()?Number(positionBounds[t].max)/100:null})),newNameGrossCap:newBudget/100,turnoverCap:turnOn?turn/100:null,changeCap:changeOn?change/100:null,locked:locked.map(ticker=>tickers.indexOf(ticker)),exposures});
      if(solved.status!=="Solved"){setError(solved.message);return;}
      const data=includeFixedExposure(solved,fixed);
      setResult({data,forecast,sourceId});
      onApply(Object.fromEntries(tickers.map((ticker,i)=>[ticker,data.weights[i]])), {
        forecast, factors, excludedHoldings:excluded, executionBps,
        expectedReturns:objective==="Maximum Sharpe"&&editReturns?assumedReturns.values:null,
        relativeSignals:objective==="Maximum Sharpe"&&!editReturns?forecast.volatilities:null,
        objective:objectiveLabel, returnAssumption:objective==="Maximum Sharpe"?returnAssumption:null,
      });
    }catch{setError("The optimization could not be completed. Review the inputs and try again.");}finally{setRunning(false);}
  }
  function datedInput(date:string,weights:number[]):OptimizerInput{
    if(sideIssue)throw Error(sideIssue);
    const choice=portfolioRiskModel(payload,{...baseForecast!,asOf:date},weights,{riskEstimator,academic:academicData.data,named:namedSelection??undefined,selected:residualSelection,shrinkage:shrinkageOverride,options:forecastOptions});
    const inputs=isAcademic?{factors:choice.factors??[],idiosyncraticVolatility:choice.specificVolatility??[]}:buildConstructionFactors(riskEstimator==="ETF proxies + residual PCA"?{...payload,academicFactors:undefined}:payload,choice.forecast);
    const datedFactors=[...inputs.factors,...choice.components.filter((_,i)=>residualSelection.includes(i))];
    const exposures:ExposureLimit[]=activeFactors.map(({name})=>{const l=limits[name];const f=datedFactors.find(f=>f.name===name);if(!f)throw Error(`No dated exposure for ${name}.`);return {name,values:f.values,min:l.min.trim()?Number(l.min):null,max:l.max.trim()?Number(l.max):null};});
    if(preserveSectors)throw Error('Historical sector preservation needs dated sector membership. Disable it for this test.');
    return {riskReturnBasis:isAcademic?'excess':'total',riskHorizonSessions:forecastOptions.sessions,covariance:choice.forecast.covarianceMatrix,current:weights,objective,returnInputKind:editReturns?"forecasts":"preferences",expectedReturns:!editReturns?choice.forecast.volatilities:buildOptimizerReturns({tickers,current:weights,mode:returnAssumption,side:longOnly?'long':shortOnly?'short':'both',idiosyncraticVolatility:inputs.idiosyncraticVolatility,covariance:choice.forecast.covarianceMatrix,overrides:usesArchive?forecastsAt(forecastBook,horizon,tickers,date,calendar).values:{}}),longOnly,shortOnly,net:net/100,netMin:netRange?netLower/100:undefined,netMax:netRange?netUpper/100:undefined,gross:gross/100,positionCap:cap/100,positionBounds:tickers.map(t=>({min:positionBounds[t]?.min.trim()?Number(positionBounds[t].min)/100:null,max:positionBounds[t]?.max.trim()?Number(positionBounds[t].max)/100:null})),newNameGrossCap:newBudget/100,turnoverCap:turnOn?turn/100:null,changeCap:changeOn?change/100:null,locked:locked.map(t=>tickers.indexOf(t)),exposures};
  }
  const duplicateTickers=new Set(sourceHoldings.map(h=>h.ticker)).size!==sourceHoldings.length||new Set(tickers).size!==tickers.length;
  if(!forecast&&isCm&&!duplicateTickers)return <section className="panel data-state">
    <div><p role={waiting?"status":"alert"}>{riskChoice.error}</p>
      <button onClick={()=>{edited();setRiskEstimator("Fama–French 5 + momentum");}}>Use Fama–French 5 + momentum</button></div>
  </section>;
  if(!forecast||!tickers.length||duplicateTickers)return <section className="panel data-state"><div><strong>Optimizer risk data unavailable</strong><p>{duplicateTickers?"Combine duplicate ticker rows into one net position before optimization.":`No stocks have sufficient aligned risk history for this date${excluded.length?`: ${excluded.map(h=>h.ticker).join(", ")}`:""}. Upload price history or choose another allocation date.`}</p></div></section>;
  const proposed=riskChoice.data&&result?.forecast===forecast&&result.sourceId===sourceId&&result.data.status==="Solved"?result.data:null;
  const audit=proposed?constraintDetails(proposed.audit,tickers,current,proposed.weights):[];
  const scores=objective==="Maximum Sharpe"?(editReturns?assumedReturns.values:forecast.volatilities):null;
  const effects=proposed?tradeEffects(tickers,current,proposed.weights,forecast.covarianceMatrix,scores):[];
  const ratios=proposed&&scores?compareReturnRisk(scores,current,proposed.weights,proposed.currentVolatility,proposed.volatility):null;
  const grossValue=sourceHoldings.reduce((g,h)=>g+(h.ticker==="CASH"?0:Math.abs(h.value)),0);
  const uncoveredValue=excluded.reduce((s,h)=>s+Math.abs(h.value),0);
  const currentNet=fixed.net+current.reduce((a,b)=>a+b,0);
  const proposedShort=(proposed?.weights.reduce((s,w)=>s+Math.max(0,-w),0)??0)+(fixed.gross-fixed.net)/2;
  const activeFactors=factors.filter(f=>limits[f.name]?.on);
  const unheld = current.filter(w => Math.abs(w) < 1e-12).length;
  function factorTable(group:"Core"|"Sector"|"Custom"|"Statistical"|"Residual statistical", section?:string) {
    const rows: ConstructionFactor[] = factors.filter(f => group === "Core" ? ["Core","Style"].includes(f.group) : f.group === group);
    if (!rows.length) return null;
    const first = rows[0];
    const sharedUnits = section && first.unit && rows.every(f => f.unit === first.unit && f.asOf === first.asOf);
    const isFrench = sharedUnits && group === "Core" && rows.every(f => f.name.startsWith("French: "));
    const directFrenchLimits = !usesFactors && group==="Core" && !!payload.academicFactors;
    const enabled = rows.filter(f => limits[f.name]?.on).length;

    const table = <table className="optimizer-factor-table" aria-label={section ?? group}>
      <thead><tr><th>Factor</th><th>{mode==="hindsight"?"Preview":"Current"}</th><th>Min</th><th>Max</th><th>On</th></tr></thead>
      <tbody>{rows.map(factor => {
        const limit = limits[factor.name] ?? {on:false,min:"",max:""};
        return <tr key={factor.name}>
          <th scope="row">{(isFrench || directFrenchLimits) && factor.group==="Core" ? "Market factor loading" : isFrench ? factor.name.slice("French: ".length) : factor.name}
            {!sharedUnits && factor.unit && <small>{factor.unit} · {factor.asOf ?? forecast?.asOf}</small>}
          </th>
          <td>{dot(factor.values,current).toFixed(3)}</td>
          <td><input aria-label={`${factor.name} minimum exposure`} type="number" step="0.01" disabled={!limit.on||editingDisabled} value={limit.min} placeholder="−∞" onChange={e=>editLimit(factor.name,{min:e.target.value})}/></td>
          <td><input aria-label={`${factor.name} maximum exposure`} type="number" step="0.01" disabled={!limit.on||editingDisabled} value={limit.max} placeholder="+∞" onChange={e=>editLimit(factor.name,{max:e.target.value})}/></td>
          <td><input aria-label={`Enable ${factor.name} constraint`} type="checkbox" checked={limit.on} disabled={editingDisabled} onChange={e=>editLimit(factor.name,{on:e.target.checked})}/></td>
        </tr>;
      })}</tbody>
    </table>;
    if (!section) return table;
    return <details open={group !== "Sector"}>
      <summary><span className="optimizer-factor-group">
        <span>{section}{enabled > 0 && <b> · {enabled} active</b>}</span>
        {directFrenchLimits&&<small>Fama–French loadings · limits only</small>}
        {sharedUnits && <small>{isFrench && first.unit === "time-series beta" ? "Fama–French loadings" : first.unit} · {first.asOf ?? forecast?.asOf}</small>}
      </span></summary>
      {table}
    </details>;
  }
  return <section className="optimizer-workspace">
    {showCoverageNotice&&<OptimizerCoverageNotice excluded={excluded}/>}
    <div className="optimizer-actions" ref={actionRef}><div className="optimizer-toolbar"><span><b>{objectiveLabel}</b> · {riskChoice.data?forecast.modelLabel??"CM-IEWMA":riskEstimator} · as of <b>{forecast.asOf}</b> · {tickers.length} eligible assets<small className="optimizer-decision-context">One allocation · {horizonLabel(forecast.forecastSessions??1)} risk forecast</small></span><div>{runs.length>0&&<button type="button" disabled={editingDisabled} onClick={()=>onReviewRun(runs.at(-1)!.id)}>Test results</button>}<button disabled={editingDisabled} aria-expanded={historyTestOpen} aria-controls="optimizer-history-panel" onClick={()=>onHistoryTestOpenChange(!historyTestOpen)}>{historyTestOpen?"Close historical test":"Test through history"}</button><button className="optimizer-solve" disabled={editingDisabled||waiting||!riskChoice.data} aria-describedby={readinessReason||error?"optimizer-readiness":undefined} onClick={run}>{waiting?"Calculating risk…":running?"Solving…":`Optimize as of ${forecast.asOf}`}</button></div></div>{shortStatus.severity==="warning"&&<div className="optimizer-short-warning" role="status"><strong>{shortStatus.title}</strong><span>{shortStatus.focus==="exposure"?"These limits allow a long-only proposal.":"These limits leave no stock available to short."}</span><button type="button" onClick={reviewShortLimits}>Review limits ↓</button></div>}{!waiting&&(readinessReason||error)&&<div className="optimizer-readiness"><p id="optimizer-readiness" className="optimizer-error" role={error?"alert":"status"} tabIndex={-1} ref={errorRef}>{error||readinessReason}</p>{tradeBlocked&&<button disabled={editingDisabled} onClick={raiseTradingLimit}>Raise traded-weight limit to {requiredTradePercent}%</button>}{isFundamental&&fundData.date&&fundData.date<=(payload.asOf??"")&&fundData.date!==baseForecast?.asOf&&<button onClick={()=>{edited();onAsOfChange(fundData.date);}}>Use model date {fundData.date}</button>}{isAcademic&&academicData.data&&baseForecast&&baseForecast.asOf>academicData.data.through&&<button onClick={()=>{edited();onAsOfChange(academicData.data!.through);}}>Use latest factor date {academicData.data.through}</button>}{(fundData.error&&isFundamental||academicData.error&&isAcademic)&&<button onClick={()=>{edited();setModelRetry(n=>n+1);}}>Retry model</button>}{riskChoice.error&&riskEstimator!=="Ledoit–Wolf"&&<button onClick={()=>{edited();setRiskEstimator("Ledoit–Wolf");setResidualSelection([]);}}>Use Ledoit–Wolf</button>}</div>}</div>
    {proposed&&mode==="optimizer"&&<ProposalAnalysis audit={audit} effects={effects} forecastReturns={editReturns}
      beforeVol={proposed.currentVolatility} afterVol={proposed.volatility} ratios={ratios}
      partial={uncoveredValue>0} costBps={executionBps} capital={total} turnover={proposed.turnover}/>}
    <div id="optimizer-history-panel" className="hindsight-workspace" hidden={!historyTestOpen}>
      {(statSelection.length>0||customFactors.length>0||preserveSectors)&&<div className="optimizer-error" role="status"><p>This setup includes exposure snapshots or sector locks without a dated history.</p><button disabled={editingDisabled} onClick={()=>{edited();setStatSelection([]);setCustomFactors([]);setPreserveSectors(false);setLimits(previous=>Object.fromEntries(Object.entries(previous).filter(([name])=>!name.startsWith("Custom: ")&&!name.startsWith("Statistical F"))));}}>Remove unsupported historical limits</button></div>}
    <OptimizerBacktest excluded={excluded} runs={runs} onRunsChange={onRunsChange} onReviewRun={onReviewRun} portfolioName={portfolioName} onClose={()=>onHistoryTestOpenChange(false)} onEditSetup={()=>document.getElementById("optimizer-shared-setup")?.scrollIntoView({block:"start",behavior:"smooth"})} onBusyChange={setHistoricalRunning} onLoadSettings={loadConfiguration} payload={payload} tickers={tickers} initial={current} history={history} reference={referenceHistory} modelSignature={JSON.stringify(configuration())} buildModel={datedInput} unavailable={sideIssue?sideIssue:isFundamental?'Historical fundamental snapshots are not yet archived. This model supports dated allocation proposals; use Ledoit–Wolf, Fama–French or ETF proxies for a rolling test.':objective==='Maximum Sharpe'&&editReturns&&!usesArchive?'Upload a dated return forecast CSV and select it as the forecast source to test expected Sharpe through history.':preserveSectors?'Turn off sector preservation; dated sector membership is unavailable.':statSelection.length||customFactors.length?'Remove imported and Statistical Model exposure limits to run a historical test. These inputs lack dated histories.':riskChoice.error||''}/>
    </div>
    <fieldset id="optimizer-shared-setup" className="optimizer-shared-setup" disabled={editingDisabled}>
    <details className="panel optimizer-config"><summary>Settings &amp; exports</summary><div className="optimizer-config-controls"><input aria-label="Settings name" value={configurationName} onChange={e=>setConfigurationName(e.target.value)} placeholder="Settings name"/><button disabled={editingDisabled} onClick={saveConfiguration}>Save settings</button><select aria-label="Load saved optimizer settings" value="" disabled={editingDisabled} onChange={e=>loadConfiguration(e.target.value)}><option value="">Load saved…</option>{Object.keys(saved).map(name=><option key={name}>{name}</option>)}</select><button onClick={()=>download("factorscope-optimizer-config.json",JSON.stringify({...configuration(),asOf:forecast.asOf},null,2),"application/json")}>Export settings</button><button disabled={editingDisabled} onClick={()=>settingsInputRef.current?.click()}>Import settings</button><input ref={settingsInputRef} className="optimizer-settings-input" aria-label="Import optimizer settings" type="file" accept=".json" tabIndex={-1} onChange={async e=>{const input=e.currentTarget,file=input.files?.[0];try{if(file)loadConfiguration(file.name,await file.text());}catch{setNotice("Could not read the settings file. Choose a valid JSON file.");}finally{input.value="";}}}/>{mode==="optimizer"&&<><button disabled={!proposed||editingDisabled} onClick={()=>proposed&&download("factorscope-proposed-trades.csv",proposedTradesCsv(forecast.asOf,tickers,current,proposed.weights,total,excluded),"text/csv")}>Export proposed trades</button><button disabled={!proposed||editingDisabled} onClick={()=>proposed&&download("factorscope-optimization-audit.json",JSON.stringify({asOf:forecast.asOf,settings:configuration(),objectiveLabel,riskModel:forecast.modelLabel,appliedShrinkage:forecast.shrinkage,nav:total,constraintDetails:audit,tradeCount:effects.filter(t=>isStockTrade(t.change)).length,tradeEffects:effects,currentWeights:current,covariance:forecast.covarianceMatrix,exposureVectors:factors,expectedReturns:objective==="Maximum Sharpe"&&editReturns?assumedReturns.values:null,relativeSignals:objective==="Maximum Sharpe"&&!editReturns?forecast.volatilities:null,idiosyncraticVolatility:riskInputs.idiosyncraticVolatility,result:{...proposed,expectedReturn:editReturns?proposed.expectedReturn:null,assumedSharpe:editReturns?proposed.assumedSharpe:null}},null,2),"application/json")}>Export audit</button></>}</div>{notice&&<p role="status">{notice}</p>}</details>
    <article className="panel optimizer-config optimizer-risk-model"><header className="panel-title"><h3>Risk model</h3><span>{riskChoice.data?`${mode==="hindsight"?"Preview · ":""}${forecast.asOf} · ${forecast.observations} observations`:waiting?<span role="status">Calculating CM-IEWMA…</span>:"Risk model needs attention"}</span></header><div className="optimizer-config-controls optimizer-risk-controls"><label>Risk model <select aria-label="Optimizer covariance estimator" value={riskEstimator} disabled={editingDisabled} onChange={e=>{edited();setRiskEstimator(e.target.value as RiskEstimator);setResidualSelection([]);setNamedSelection(null);}}>{riskEstimators.filter(m=>m!=="Fundamental factors").sort((a,b)=>Number(b==="Fama–French 5 + momentum")-Number(a==="Fama–French 5 + momentum")).map(m=><option key={m} value={m}>{m==="Fama–French 5 + momentum"?"Fama–French 5 + momentum · residual LW":m==="Ledoit–Wolf"?"Direct Ledoit–Wolf · stock returns":m==="CM-IEWMA"?"CM-IEWMA · stock returns":m}</option>)}</select></label>{riskEstimator!=="CM-IEWMA"&&<><label>Shrinkage method<select aria-label="Ledoit–Wolf shrinkage method" value={shrinkageMode} disabled={editingDisabled} onChange={e=>{edited();setShrinkageMode(e.target.value as "Automatic"|"Manual");if(e.target.value==="Manual")setManualShrinkage(((forecast.shrinkage??0)*100).toFixed(2));}}><option value="Automatic">Automatic · Ledoit–Wolf estimate</option><option value="Manual">Manual</option></select></label>{shrinkageMode==="Manual"&&<label>Shrinkage (%)<input aria-label="Manual shrinkage percent" type="number" min="0" max="100" step="0.1" value={manualShrinkage} disabled={editingDisabled} onChange={e=>{edited();setManualShrinkage(e.target.value);}}/></label>}</>}<label>Risk forecast horizon<select aria-label="Risk forecast horizon" disabled={editingDisabled} value={forecastOptions.sessions} onChange={e=>{edited();setForecastOptions(o=>({...o,sessions:Number(e.target.value) as ForecastOptions['sessions']}));}}>{forecastHorizons.map(n=><option key={n} value={n}>{horizonLabel(n)}{n===5?' · week':n===21?' · month':''}</option>)}</select></label>{isAcademic&&<label>Risk weighting<select aria-label="Risk weighting" disabled={editingDisabled} value={forecastOptions.weighting} onChange={e=>{edited();setForecastOptions(o=>({...o,weighting:e.target.value as ForecastOptions['weighting']}));}}><option value="Responsive">Responsive · 20 / 125 sessions</option><option value="Equal-weight">Equal-weight · 252 sessions</option></select></label>}</div>
      <div className="optimizer-risk-summary">{mode==="hindsight"&&<span>Selected-date preview · rebuilt at each historical decision</span>}{riskChoice.data&&<span>{horizonLabel(forecastOptions.sessions)} risk: <b>{percent(horizonVolatility(forecast.portfolioVolatility,forecastOptions.sessions))}</b> · {percent(forecast.portfolioVolatility)} annualized{uncoveredValue>0&&grossValue>0&&" · "+percent(1-uncoveredValue/grossValue)+" gross covered"}</span>}{riskChoice.data&&forecast.shrinkage!==undefined&&<span className="shrinkage-readout">{shrinkageMode==="Manual"?"Applied":"Estimated"} shrinkage: {(forecast.shrinkage*100).toFixed(2)}%</span>}
        {isCm&&<span>Direct covariance · daily forecast{forecastOptions.sessions!==1&&" scaled to "+forecastOptions.sessions+" sessions"}</span>}
        <MethodologyLink section="risk-inputs"/>
      </div>
      {usesFactors&&<details className="advanced-risk-options">
        <summary>Factors in the risk model <span>{namedSelection===null?"All named factors":namedSelection.length+" named"} · {residualSelection.length} residual PC{residualSelection.length===1?"":"s"}</span></summary>
        <div className="optimizer-factor-selection optimizer-model-factors"><h4>{isFundamental?"Fundamental factors":isAcademic?"Fama–French factors":"ETF proxy factors"}</h4><div className="factor-checkbox-grid">{(isFundamental?fundMeta?.factorNames??[]:isAcademic?academicData.data?.names??[]:factorDefs.map(f=>f.name)).map((name,i,all)=><label key={name}><input type="checkbox" checked={namedSelection===null||namedSelection.includes(i)} disabled={editingDisabled||isFundamental&&!fundMeta?.selectableFactors} onChange={e=>{edited();setResidualSelection([]);setNamedSelection(old=>e.target.checked?[...(old??all.map((_,j)=>j)),i].sort((a,b)=>a-b):(old??all.map((_,j)=>j)).filter(j=>j!==i));}}/>{name.replace(/^Fundamental: /,'').replace(/^Fundamental market$/,'Market').replace(/^SIC: /,'Industry: ')}</label>)}</div></div>
        <div className="optimizer-factor-selection optimizer-model-factors"><h4>Residual principal components</h4><div className="factor-checkbox-grid residual-checkbox-grid">{(riskChoice.data?.components??(isFundamental?Array.from({length:fundMeta?.components??0},(_,i)=>({name:`Residual PC ${i+1}`})):[])).slice(0,20).map((f,i)=><label key={i}><input type="checkbox" checked={residualSelection.includes(i)} disabled={editingDisabled} onChange={e=>{edited();setResidualSelection(old=>e.target.checked?[...old,i].sort((a,b)=>a-b):old.filter(k=>k!==i));}}/>Residual PC {i+1}</label>)}</div>{!riskChoice.data&&<p>Residual components require a valid model date.</p>}</div>
      {isFundamental&&fundData.key===fundKey&&fundData.data&&<><p className="optimizer-factor-note">{fundData.data.referenceCount} reference issuers · company characteristics as of {fundData.data.asOf}</p>{fundData.data.imputed.length>0&&<details><summary>Characteristic coverage · {fundData.data.imputed.length} stocks with estimated inputs</summary><p>Missing or ambiguous characteristics use the reference-universe median.</p><ul>{fundData.data.imputed.map(s=><li key={s.ticker}>{s.ticker}: {s.characteristics.join(", ")}</li>)}</ul></details>}</>}
      </details>}
    </article>
    <fieldset className="panel optimizer-inputs" aria-label="Objective and constraints" disabled={editingDisabled}>
      <article className="optimizer-objective">
        <header className="panel-title">
          <h3>Objective &amp; universe</h3>
          <MethodologyLink section="optimizer" className="optimizer-method-link"/>
        </header>
        <div className="optimizer-fields">
        <label>Optimize for<select aria-label="Optimization objective" value={objectiveLabel} onChange={e=>{edited();const next=selectObjective(e.target.value as ObjectiveChoice,returnAssumption);setObjective(next.objective);setReturnAssumption(next.assumption);}}>{objectiveChoices.map(choice=><option key={choice} value={choice} disabled={!longOnly&&choice==="Maximum diversification"||mode==="hindsight"&&!forecastBook&&choice==="Maximum expected Sharpe"}>{choice}</option>)}</select></label>
        {mode==="hindsight"&&!forecastBook&&<button type="button" className="optimizer-return-link" onClick={onUploadForecasts}>Upload dated forecasts for expected Sharpe</button>}
        {sideIssue&&<p role="status">{sideIssue}</p>}
        {editReturns&&<div className="optimizer-return-assumptions">
          <div className="forecast-source-controls">
            {forecastBook&&<label>Forecast source<select value={usesArchive?"csv":"manual"} onChange={e=>{edited();setUseManual(e.target.value==="manual");}}><option value="csv">Dated CSV · {forecastBook.name}</option><option value="manual">Manual entry · single decision</option></select></label>}
            {usesArchive&&<label>Return forecast horizon<select value={horizon} onChange={e=>{edited();setChosenHorizon(Number(e.target.value));}}>{horizons.map(h=><option key={h} value={h}>{h} sessions</option>)}</select></label>}
            <button type="button" onClick={onUploadForecasts}>{forecastBook?"Replace forecast CSV":"Upload forecast CSV"}</button>
          </div>
          <p>{usesArchive?`${Object.keys(dated.values).length} of ${tickers.length} active forecasts · ${forecast.asOf}. Missing forecasts use 0%.`:"Annual excess returns · blank entries use 0%."}</p>
          {mode==="optimizer"&&!usesArchive&&<button type="button" className="optimizer-return-link" onClick={()=>{allocationRef.current?.scrollIntoView({block:"start"});allocationRef.current?.querySelector<HTMLInputElement>('input[aria-label$="expected annual excess return"]')?.focus({preventScroll:true});}}>Edit individual forecasts ↓</button>}
        </div>}
        {objective==="Maximum Sharpe"&&!riskChoice.error&&assumedReturns.error&&<p className="optimizer-assumption-note">{assumedReturns.error}</p>}
        <label>Position sides<select aria-label="Optimizer position sides" aria-describedby={shortStatus.severity==="info"&&longOnly?undefined:"optimizer-short-status"} value={longOnly?"Long only":shortOnly?"Short only":"Long and short"} onChange={e=>{edited();setLongOnly(e.target.value==="Long only");setShortOnly(e.target.value==="Short only");}}><option>Long only</option><option>Long and short</option><option>Short only</option></select></label>
        {shortStatus.severity !== "info" ? (
          <div id="optimizer-short-status" className={`optimizer-short-status ${shortStatus.severity}`} role="status">
            <strong>{shortStatus.title}</strong><p>{shortStatus.detail}</p>
            <button type="button" onClick={reviewShortLimits}>Review limits ↓</button>
          </div>
        ) : !longOnly && <p id="optimizer-short-status" role="status">{shortStatus.detail}</p>}
        <div className="optimizer-universe">
          <div className="optimizer-group-heading"><h4>Eligible universe</h4><span>{tickers.length} assets</span></div>
          <div className="optimizer-counts"><span>Held <b>{tickers.length-unheld}</b></span><span>Unheld <b>{unheld}</b></span></div>
        </div>
        <label className="optimizer-bound">Max gross in new positions (% NAV)<input aria-label="New-name gross allocation limit" type="number" min="0" step="1" value={newBudget} onChange={e=>{edited();setNewBudget(e.target.valueAsNumber);}}/></label>
        <div className="optimizer-lock-buttons">
          <div className="optimizer-group-heading"><h4>{mode==="hindsight"?"Lock at each decision":"Lock weights"}</h4><span>{locked.length} locked</span></div>
          <div role="group" aria-label="Lock weights"><button type="button" onClick={()=>{edited();setLocked(tickers.filter((_,i)=>current[i]>0));}}>Longs</button><button type="button" onClick={()=>{edited();setLocked(tickers.filter((_,i)=>current[i]<0));}}>Shorts</button><button type="button" onClick={()=>{edited();setLocked([...tickers]);}}>All</button><button type="button" onClick={()=>{edited();setLocked([]);}}>None</button></div>
        </div>
      </div></article>
      <article className="optimizer-constraints"><header className="panel-title"><h3>Portfolio constraints</h3><span>% of capital</span></header><div className="optimizer-fields">
        <label>Exposure preset<select title={presetDescription} aria-label="Portfolio exposure preset" value={exposurePreset} onChange={e=>applyExposurePreset(e.target.value)}><option value="custom" disabled>Custom limits</option>{exposurePresets.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        {tradeBlocked&&<div className="optimizer-short-status warning" role="status"><strong>Trading limit blocks the net target</strong><p>{tradeReadiness}</p><button type="button" onClick={raiseTradingLimit}>Raise traded-weight limit to {requiredTradePercent}%</button></div>}
        {!netRange&&net===0&&objective==="Minimum volatility"&&<div className="optimizer-short-status" role="status"><strong>Cash can be the minimum-risk solution</strong><p>With 0% net, this objective can close all positions. Maximum gross is a ceiling, not an investment target.</p></div>}

        <div className="optimizer-group-heading">
          <h4>Exposure limits</h4>
          <label>Net range<input aria-label="Use a net exposure range" type="checkbox" checked={netRange} onChange={e=>{edited();setNetRange(e.target.checked);}}/></label>
        </div>
        {netRange?<><label className="optimizer-bound">Min net exposure (%)<input aria-label="Minimum net exposure" type="number" step="1" value={netLower} onChange={e=>{edited();setNetLower(e.target.valueAsNumber);}}/></label><label className="optimizer-bound">Max net exposure (%)<input aria-label="Maximum net exposure" type="number" step="1" value={netUpper} onChange={e=>{edited();setNetUpper(e.target.valueAsNumber);}}/></label></>:<label className="optimizer-bound">Net exposure target (%)<input aria-label="Optimizer net exposure target" type="number" step="1" value={net} onChange={e=>{edited();setNet(e.target.valueAsNumber);}}/></label>}
        <label className="optimizer-bound">Max gross exposure (%)<input aria-label="Optimizer gross exposure limit" type="number" min="0" max="500" step="5" value={gross} onChange={e=>{edited();setGross(e.target.valueAsNumber);}}/></label>
        <label className="optimizer-bound">Max absolute position (%)<input aria-label="Optimizer position cap" type="number" min="0.1" max="500" step="0.5" value={cap} onChange={e=>{edited();setCap(e.target.valueAsNumber);}}/></label>
        <div className="optimizer-group-heading"><h4>Trading limits</h4><span>On</span></div>
        <div className="optimizer-trade-limit">
          <label htmlFor="optimizer-turn-on">Max traded weight (%)</label>
          <input aria-label="Optimizer turnover limit" type="number" min="0" step="5" disabled={!turnOn} value={turn} onChange={e=>{edited();setTurn(e.target.valueAsNumber);}}/>
          <input id="optimizer-turn-on" aria-label="Enable turnover limit" type="checkbox" checked={turnOn} onChange={e=>{edited();setTurnOn(e.target.checked);}}/>
        </div>
        <div className="optimizer-trade-limit">
          <label htmlFor="optimizer-change-on">Max position change (pp)</label>
          <input aria-label="Optimizer position change limit" type="number" min="0" step="0.5" disabled={!changeOn} value={change} onChange={e=>{edited();setChange(e.target.valueAsNumber);}}/>
          <input id="optimizer-change-on" aria-label="Enable position change limit" type="checkbox" checked={changeOn} onChange={e=>{edited();setChangeOn(e.target.checked);}}/>
        </div>
        <label className="optimizer-preserve">Preserve sector net weights<input aria-label="Preserve sector net weights" type="checkbox" disabled={!sectorCoverage||mode==="hindsight"&&!preserveSectors} checked={preserveSectors} onChange={e=>{edited();setPreserveSectors(e.target.checked);}}/></label>
        {mode==="hindsight"&&<small>Sector preservation needs dated sector membership and is unavailable in historical tests.</small>}{!sectorCoverage&&<small>Sector locks require sector classifications for every asset. Supply a sector column in your portfolio CSV.</small>}
      </div></article>
      <article className="optimizer-factors">
        <header className="panel-title"><h3>Factor constraints</h3><span>{activeFactors.length} active</span></header>
        {factorTable("Core","Market & styles")}
        {factorTable("Sector","Sectors")}
        {residualFactors.length>0&&factorTable("Residual statistical","Residual principal components")}
        {mode==="optimizer"&&<details><summary>Statistical exposures{statSelection.length>0&&" · "+statSelection.length+" selected"}</summary><div className="optimizer-factor-selection">{Array.from({length:20},(_,i)=><label key={i}><input type="checkbox" checked={statSelection.includes(i)} disabled={editingDisabled} onChange={e=>{edited();setStatSelection(old=>e.target.checked?[...old,i].sort((a,b)=>a-b):old.filter(k=>k!==i));}}/>Statistical F{i+1}</label>)}</div>{statSelection.length>0&&<p role="status">{statData.key!==statKey||!statData.data?statData.error||"Loading dated exposures…":`Exposure model: ${statData.data.asOf}`}</p>}{factorTable("Statistical")}</details>}
        {factorTable("Custom","Imported exposures")}
        {!waiting&&!proxyFactors.length && <p className="optimizer-factor-note">{isFundamental||isAcademic?"Load the selected dated model to view factor exposures and run optimization.":"Aligned factor history is unavailable. Portfolio constraints remain usable."}</p>}
        {mode==="optimizer"&&<details className="optimizer-custom"><summary>Import your factor exposures</summary><p>Include one row per eligible ticker and factor.</p><input aria-label="Import custom factor exposures" type="file" accept=".csv" disabled={editingDisabled} onChange={e=>{const file=e.target.files?.[0];if(file)void importExposures(file);e.target.value="";}}/><button type="button" onClick={()=>download("factor-exposure-template.csv",["ticker,factor,exposure,as_of,unit",...tickers.map(t=>`${t},My factor,0,${forecast.asOf},z-score`)].join("\n"),"text/csv")}>Download template</button>{customFactors.length>0&&<button type="button" onClick={()=>{edited();setCustomFactors([]);setLimits(previous=>Object.fromEntries(Object.entries(previous).filter(([name])=>!name.startsWith("Custom: "))));}}>Remove imported factors</button>}</details>}</article>
    </fieldset>
    </fieldset>
    {mode==="optimizer"&&<>
    <details className="panel optimizer-config"><summary>Cost assumptions</summary><div className="optimizer-config-controls"><label>Execution (bps traded)<input aria-label="Optimizer execution cost bps" type="number" min="0" value={executionBps} onChange={e=>{const bps=Math.max(0,e.target.valueAsNumber||0);setExecutionBps(bps);onExecutionChange?.(bps);}}/></label><label>Borrow (% p.a. short value)<input aria-label="Optimizer annual short borrow rate" type="number" min="0" step="0.1" value={borrowRate} onChange={e=>setBorrowRate(Math.max(0,e.target.valueAsNumber||0))}/></label><label>Cash financing (% p.a.)<input aria-label="Optimizer annual financing rate" type="number" min="0" step="0.1" value={financingRate} onChange={e=>setFinancingRate(Math.max(0,e.target.valueAsNumber||0))}/></label></div><p>Execution costs apply to buys and sells.</p>{proposed&&<p>Estimated one-time execution: <b>{money(proposed.turnover*total*executionBps/10000)}</b> · Annual borrow run-rate at proposed weights: <b>{money(proposedShort*total*borrowRate/100)}</b> · Annual financing run-rate: <b>{money(Math.max(0,-proposed.cash)*total*financingRate/100)}</b>. Borrow and financing amounts assume unchanged notionals for one year.</p>}</details>
    {proposed&&<article className="panel optimizer-summary"><header className="panel-title"><h3>Optimization preview</h3><span>{proposed.iterations} iterations · all limits passed</span></header><table><thead><tr><th>Measure</th><th>Current</th><th>Proposed</th><th>Change</th></tr></thead><tbody>{activeFactors.map(factor=>{const before=dot(factor.values,current),after=dot(factor.values,proposed.weights);return <tr key={factor.name}><th>{factor.name} exposure</th><td>{before.toFixed(3)}</td><td>{after.toFixed(3)}</td><td>{(after-before).toFixed(3)}</td></tr>;})}<tr><th>Estimated traded notional</th><td>—</td><td>{money(proposed.turnover*total)}</td><td>{percent(proposed.turnover)} of NAV</td></tr></tbody></table></article>}
    </>}
    <details className="panel optimizer-stock-limits" open={mode==="optimizer"}><summary>{mode==="hindsight"?"Per-stock limits & locks":"Universe & allocation"}</summary>
    <article className="optimizer-allocations" ref={allocationRef}><header className="panel-title"><h3>{mode==="hindsight"?"Per-stock constraints":"Allocation details"}</h3><span>Signed bounds · % of NAV</span></header>{mode==="optimizer"&&objective==="Maximum Sharpe"&&<p className="optimizer-factor-note">{editReturns?"Your annual excess-return forecasts. Blank = 0%.":"Forecast volatility by stock"}</p>}{mode==="hindsight"&&<p className="optimizer-factor-note">Bounds apply to each proposed allocation. A locked stock retains its weight at that decision, after any price drift.</p>}<div className="optimizer-allocation-scroll"><table><thead><tr><th>Asset</th><th>Lock</th><th>Min %</th><th>Max %</th>{mode==="optimizer"&&objective==="Maximum Sharpe"&&<th>{editReturns?"Expected excess return (% p.a.)":"Annualized volatility"}</th>}{mode==="optimizer"&&<><th>Current</th><th>Proposed</th><th>Change</th><th>Trade value</th></>}</tr></thead><tbody>{tickers.map((ticker,i)=>{const weight=proposed?.weights[i];return <tr key={ticker}><th><button className="lab-stock" onClick={()=>onSelectTicker(ticker)}>{ticker} ↗</button><small>{holdings.find(h=>h.ticker===ticker)?.name}</small></th><td><input aria-label={`Lock ${ticker} weight`} type="checkbox" disabled={editingDisabled} checked={locked.includes(ticker)} onChange={e=>{edited();setLocked(previous=>e.target.checked?[...previous,ticker]:previous.filter(value=>value!==ticker));}}/></td>{(["min","max"] as const).map(bound=><td key={bound}><input aria-label={`${ticker} ${bound} weight`} type="number" step="0.5" placeholder={bound==="min"?longOnly?"0":String(-cap):shortOnly?"0":String(cap)} disabled={editingDisabled} value={positionBounds[ticker]?.[bound]??""} onChange={e=>{edited();setPositionBounds(previous=>({...previous,[ticker]:{min:previous[ticker]?.min??"",max:previous[ticker]?.max??"",[bound]:e.target.value}}));}}/></td>)}{mode==="optimizer"&&objective==="Maximum Sharpe"&&<td>{editReturns?<><input aria-label={`${ticker} expected annual excess return`} type="number" step="0.5" placeholder="0" value={activeReturns[ticker]??""} disabled={editingDisabled||usesArchive} onChange={e=>{edited();setReturns(previous=>({...previous,[ticker]:e.target.value}));}}/>{usesArchive&&<small>{dated.dates[ticker]??"No active forecast"}</small>}</>:riskChoice.data?percent(forecast.volatilities[i]):"—"}</td>}{mode==="optimizer"&&<><td>{percent(current[i])}</td><td>{weight===undefined?"—":percent(weight)}</td><td>{weight===undefined?"—":weightChangeLabel(weight-current[i])}</td><td>{weight===undefined?"—":money((weight-current[i])*total)}</td></>}</tr>;})}{mode==="optimizer"&&excluded.filter(h=>h.value!==0).map(h=><tr key={h.ticker}><th>{h.ticker}<small>Fixed · outside model</small></th><td colSpan={objective==="Maximum Sharpe"?4:3}/><td>{percent(h.value/total)}</td><td>{proposed?percent(h.value/total):"—"}</td><td>—</td><td>—</td></tr>)}{mode==="optimizer"&&<tr><th>CASH / COLLATERAL</th><td/><td/><td/>{mode==="optimizer"&&objective==="Maximum Sharpe"&&<td/>}<td>{percent(1-currentNet)}</td><td>{proposed?percent(proposed.cash):"—"}</td><td>{proposed?delta(proposed.cash-(1-currentNet)):"—"}</td><td>{proposed?money((proposed.cash-(1-currentNet))*total):"—"}</td></tr>}</tbody></table></div></article>
    </details>
    {mode==="optimizer"&&<>
    <details id="constraint-audit" className="panel optimizer-method"><summary>Constraint audit</summary><p><MethodologyLink section="optimizer"/></p>{proposed&&<><p>Primal residual {proposed.primalResidual.toExponential(2)} · dual residual {proposed.dualResidual.toExponential(2)}</p><table><thead><tr><th>Constraint</th><th>Proposed</th><th>Min</th><th>Max</th><th>Audit</th></tr></thead><tbody>{audit.map((item,i)=><tr key={`${item.name}-${i}`}><th>{item.name}{item.atLimit.length>0&&<small>{item.atLimit.join(", ")}</small>}</th><td>{Number(item.proposed.toFixed(6)).toFixed(6)}</td><td>{item.min?.toFixed(6)??"—"}</td><td>{item.max?.toFixed(6)??"—"}</td><td>{item.status}</td></tr>)}</tbody></table></>}</details>
    </>}

  </section>;
}
