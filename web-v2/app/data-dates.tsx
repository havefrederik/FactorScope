import {useEffect,useId,useRef,useState} from "react";

type Props = {
  modelDate?:string;
  factorDate?:string;
  loading:boolean;
  failed:boolean;
};

export default function DataDates({modelDate,factorDate,loading,failed}:Props){
  const earlier=modelDate && factorDate && modelDate<factorDate;
  if(!loading && !failed && !earlier)return null;
  return <div className="model-date" aria-live="polite">
    {loading ? "Loading…" : failed ? "Data unavailable" : "This view ends before the latest published factor date."}
  </div>;
}

export function FactorDateInfo({end,onInspect}:{end:number;onInspect:()=>void}){
  const id=useId();
  const container=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState<"hover"|"focus"|"pinned"|null>(null);
  const visible=open!==null;

  useEffect(()=>{
    if(!visible)return;
    function dismiss(event:KeyboardEvent){
      if(event.key==="Escape")setOpen(null);
    }
    function outside(event:PointerEvent){
      if(!container.current?.contains(event.target as Node))setOpen(null);
    }
    document.addEventListener("keydown",dismiss);
    document.addEventListener("pointerdown",outside);
    return ()=>{
      document.removeEventListener("keydown",dismiss);
      document.removeEventListener("pointerdown",outside);
    };
  },[visible]);

  return <div className="factor-date-info" ref={container} style={{left:`${end}%`}}
    onPointerEnter={event=>{
      onInspect();
      if(event.pointerType==="mouse")setOpen(current=>current??"hover");
    }}
    onPointerLeave={()=>setOpen(current=>current==="hover"?null:current)}>
    <button type="button" aria-label="Factor data availability" aria-describedby={id}
      onFocus={event=>{if(event.currentTarget.matches(":focus-visible"))setOpen("focus");}}
      onBlur={()=>setOpen(null)}
      onClick={()=>setOpen(current=>current==="pinned"?null:"pinned")}>
      <span aria-hidden="true">i</span>
    </button>
    <div id={id} role="tooltip" hidden={!visible}>
      The latest date depends on publicly available Fama–French factor data and matching prices.
    </div>
  </div>;
}
