"use client";

import {useEffect,useEffectEvent,useRef,useState} from 'react';
import {analysisHash,analysisId,readAnalysis,readPanel,savePanel,targetQuery,
  type Analysis,type PublicContext,type TargetPanel} from '../lib/analysis-navigation';

type Route=ReturnType<typeof readAnalysis>;
type Demo='diversification'|'ai'|'example';
type Navigation={
  active:Analysis; section:string; ready:boolean; scope:string; demo:Demo|null;
  context:PublicContext;
  open:(page:Analysis,anchor?:string)=>void;
  restore:(route:Route,changeTo?:Demo)=>void;
};
const cacheKey=(demo:string)=>'factorscope:volatility:v1:'+demo;
function cached(demo:string) {
  try{return readPanel(sessionStorage.getItem(cacheKey(demo)));}
  catch{return undefined;}
}

export function useAnalysisNavigation({active,section,ready,scope,demo,context,open,restore}:Navigation) {
  const id=analysisId(active);
  const [hydrated,setHydrated]=useState(false);
  const lastId=useRef('');
  const lastDemo=useRef<Demo|null>(null);
  const lastURL=useRef('');
  const sections=useRef(new Map<string,Analysis>());
  const [previous,setPrevious]=useState<Analysis>();
  const [panels,setPanels]=useState<Record<string,TargetPanel|undefined>>({});
  const panel=panels[scope];
  function updatePanel(next:TargetPanel|undefined,publicKey=demo) {
    setPanels(all=>({...all,[publicKey??scope]:next}));
    if(!publicKey)return;
    try{
      if(next)sessionStorage.setItem(cacheKey(publicKey),savePanel(next));
      else sessionStorage.removeItem(cacheKey(publicKey));
    } catch { /* The in-memory draft still works when storage is disabled. */ }
  }

  // Demo links describe applied results. A matching draft belongs to this tab.
  // Never look up or change a private portfolio from a browser history entry.
  const readLocation=useEffectEvent(()=>{
    if(lastURL.current===location.href)return;
    lastURL.current=location.href;
    const route=readAnalysis(location.hash);
    lastId.current=analysisId(route.page);
    const key=new URLSearchParams(location.search).get('portfolio');
    const requested=key==='ai'||key==='example'?key:'diversification';
    if(demo&&route.page.view!=='Methodology'){
      lastDemo.current=requested;
      restore(route,requested!==demo?requested:undefined);
      if(route.page.mode==='target'){
        const existing=panels[requested]??cached(requested);
        const applied=route.applied;
        if(applied){
          const same=existing&&targetQuery(existing.applied)===targetQuery(applied);
          updatePanel(same?{...existing,tab:route.tab}:{applied,draft:applied,tab:route.tab},requested);
        }else if(existing)updatePanel(existing,requested);
      }
    }
    open(route.page,route.anchor);
  });
  const about=useEffectEvent((event:Event)=>{
    const anchor=(event as CustomEvent<{section?:string}>).detail?.section??'about-models';
    const url=new URL(location.href);
    url.hash=anchor;
    if(url.href!==location.href)history.pushState(null,'',url);
    lastId.current='about';
    lastURL.current=location.href;
    open({view:'Methodology'},anchor);
  });
  useEffect(()=>{
    if(!ready)return;
    const read=()=>readLocation();
    const guide=(e:Event)=>about(e);
    read();
    setHydrated(true);
    window.addEventListener('popstate',read);
    window.addEventListener('hashchange',read);
    window.addEventListener('factorscope-open-about',guide);
    return ()=>{
      window.removeEventListener('popstate',read);
      window.removeEventListener('hashchange',read);
      window.removeEventListener('factorscope-open-about',guide);
    };
  },[ready]);
  useEffect(()=>{
    if(!ready||!demo)return;
    const stored=cached(demo);
    if(stored)setPanels(all=>Object.hasOwn(all,scope)?all:{...all,[scope]:stored});
  },[ready,demo,scope]);

  const hash=analysisHash(id,demo?{...context,panel}:undefined);
  useEffect(()=>{
    if(!hydrated)return;
    if(id!=='about'){
      sections.current.set(section,active);
      setPrevious(active);
    }
    const url=new URL(location.href);
    if(demo) {
      if(demo!=='diversification'||url.searchParams.has('portfolio'))url.searchParams.set('portfolio',demo);
    }else url.searchParams.delete('portfolio');
    if(id!=='about'||!url.hash.startsWith('#about-'))url.hash=hash;
    // Keep edits within one history entry. Changing analyses makes a new one.
    if(url.href!==location.href){
      const switchedDemo=demo&&lastDemo.current&&lastDemo.current!==demo;
      if(switchedDemo||(lastId.current&&lastId.current!==id))history.pushState(null,'',url);
      else history.replaceState(null,'',url);
    }
    lastDemo.current=demo;
    lastId.current=id;
    lastURL.current=location.href;
  },[hydrated,section,id,hash,demo,active]);

  function resume(name:string){
    const page=sections.current.get(name);
    if(!page)return false;
    open(page);
    return true;
  }
  function copyURL(state:TargetPanel) {
    const url=new URL(location.pathname,location.origin);
    if(demo&&demo!=='diversification')url.searchParams.set('portfolio',demo);
    url.hash=analysisHash('risk-targeting',{...context,panel:state});
    return url.href;
  }
  return {panel,updatePanel,resume,previous,copyURL:demo?copyURL:undefined};
}
