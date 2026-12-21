"use client";

import {createContext, useContext, useEffect, useId, useRef, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import MethodologyLink from "./methodology-link";
import { optimizerCoverage, type CoverageHolding } from "@/lib/optimizer-coverage";

// Each analysis supplies its own exclusions, including those specific to a scenario or hedge.
export const CoverageTarget=createContext<HTMLDivElement|null|undefined>(undefined);

export function CoverageInfo({children}:{children:ReactNode}) {
  const target=useContext(CoverageTarget);
  const id=useId();
  const container=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);

  useEffect(()=>{
    if(!open)return;
    function dismiss(event:PointerEvent|FocusEvent){
      if(!container.current?.contains(event.target as Node))setOpen(false);
    }
    function onKey(event:KeyboardEvent){
      if(event.key!=="Escape")return;
      setOpen(false);
      trigger.current?.focus({preventScroll:true});
    }
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("focusin",dismiss);
    document.addEventListener("keydown",onKey);
    return ()=>{
      document.removeEventListener("pointerdown",dismiss);
      document.removeEventListener("focusin",dismiss);
      document.removeEventListener("keydown",onKey);
    };
  },[open]);

  const control=<div className="portfolio-coverage" ref={container}>
    <button type="button" className="coverage-trigger" ref={trigger}
      aria-label="Partial coverage. View missing data" title="View missing data"
      aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <span aria-hidden="true">i</span>
    </button>
    <div id={id} className="coverage-details" hidden={!open} role="region" aria-label="Data coverage">
      <strong>Data coverage</strong>
      <p>{children}</p>
      <MethodologyLink section="data">Details in About ↗</MethodologyLink>
    </div>
  </div>;
  if(target===undefined)return control;
  return target?createPortal(control,target):null;
}

export default function PortfolioDataNotice({holdings,missingPrices,riskTickers,error,invalidRequest=false,onRetry}:{holdings:CoverageHolding[];missingPrices:string[];riskTickers?:string[];error?:string|null;invalidRequest?:boolean;onRetry:()=>void}) {
  if(error) return <div className="prototype-note prototype-error" role="alert"><span>{invalidRequest?"Invalid request":"Connection issue"}</span><p>{error}</p><button onClick={onRetry}>Retry</button></div>;
  const coverage=riskTickers?optimizerCoverage(holdings,riskTickers):null;
  const excluded=coverage?.excluded??[];
  const tickers=new Set(holdings.filter(h=>h.ticker!=="CASH").map(h=>h.ticker));
  const missing=[...new Set(missingPrices.filter(ticker=>tickers.has(ticker)))];
  if(!excluded.length&&!missing.length)return null;
  const modelOnly=excluded.map(h=>h.ticker).filter(ticker=>!missing.includes(ticker));
  const amount=coverage?.excludedValue.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
  return <CoverageInfo>
    {missing.length>0&&<>Price history is unavailable for <b>{missing.join(", ")}</b>. </>}
    {modelOnly.length>0&&<><b>{modelOnly.join(", ")}</b> {modelOnly.length===1?"is":"are"} outside the risk model. </>}
    {excluded.length>0
      ?<>Forecast risk excludes {amount} in net positions. Portfolio exposure includes them.</>
      :<>Price-based results exclude {missing.length===1?"this position":"these positions"}.</>}
  </CoverageInfo>;
}
