import {replayDefaults,validReplaySettings,type TargetSettings} from './volatility-targeting.ts';
import {benchmarkChoices,type BenchmarkId} from './tracking-benchmark.ts';

export type RiskTab = 'Statistical Model'|'Factors'|'Positions'|'Correlations'|'Risk & Correlation Forecast';
export type View = 'Historical replay'|'Benchmarks'|'Hedge Support'|'Overview'|'What-if analysis'|'Test results'|'Optimizer'|'Strategy Analysis'|'Risk Analysis'|'Security Analysis'|'Performance'|'Scenario Lab'|'Methodology';
export type DrawdownView='Factors'|'Stocks'|'Sectors'|'Days';
export type OverviewSelection={chart?:'Drawdowns'|'Returns by group';trough?:string;session?:string;breakdown?:DrawdownView};
export type Analysis = OverviewSelection & {view:View; risk?:RiskTab; mode?:'budget'|'target'};
const routes:Record<string,Analysis>={
  overview:{view:'Overview'}, drawdowns:{view:'Overview',chart:'Drawdowns'},
  groups:{view:'Overview',chart:'Returns by group'}, positions:{view:'Risk Analysis',risk:'Positions'},
  risk:{view:'Risk Analysis',risk:'Risk & Correlation Forecast'},
  exposures:{view:'Risk Analysis',risk:'Factors'}, correlations:{view:'Risk Analysis',risk:'Correlations'},
  benchmarks:{view:'Benchmarks'}, security:{view:'Security Analysis'}, events:{view:'Performance'},
  optimizer:{view:'Optimizer'}, 'what-if':{view:'What-if analysis'}, hedges:{view:'Hedge Support'},
  scenarios:{view:'Scenario Lab'}, tests:{view:'Test results'},
  statistical:{view:'Risk Analysis',risk:'Statistical Model'}, replay:{view:'Historical replay'},
  'risk-targeting':{view:'Strategy Analysis',mode:'target'}, 'risk-budgeting':{view:'Strategy Analysis',mode:'budget'},
  about:{view:'Methodology'},
};

export function analysisId({view,risk,mode,chart}:Analysis) {
  return Object.keys(routes).find(key=>{
    const r=routes[key];
    return r.view===view && r.chart===chart && (!r.risk||r.risk===risk) && (!r.mode||r.mode===mode);
  })??'overview';
}

export type ResultTab='Risk tracking'|'Performance'|'Rebalances';
export type TargetPanel={applied:TargetSettings;draft:TargetSettings;tab:ResultTab;limits?:boolean;assumptions?:boolean;trades?:boolean};

export function validTarget(s:TargetSettings){
  return !!s && (s.basis==='Residual'||s.basis==='Total') && (s.frequency==='Weekly'||s.frequency==='Monthly') &&
    Number.isFinite(s.budget) && s.budget>=.01 && Number.isFinite(s.maxGross) && s.maxGross>0 && s.maxGross<=1 &&
    [s.maxPosition,s.maxBeta,s.maxVolatility].every(v=>v===undefined||Number.isFinite(v)&&v>0) &&
    (s.maxPosition??1)<=1 && validReplaySettings(s);
}

// Only these public simulation inputs can appear in a link. Never serialize
// the portfolio, its identifier, saved test IDs, files or unsubmitted edits.
const fields=['basis','budget','frequency','maxGross','maxPosition','maxVolatility','maxBeta','cashRate','costBps','delay','comparison'] as const;
export function targetQuery(settings:TargetSettings) {
  const s={...replayDefaults,...settings};
  const params=new URLSearchParams();
  for(const key of fields) if(s[key]!==undefined) params.set(key,String(s[key]));
  return params.toString();
}

function parseSettings(params:URLSearchParams) {
  if(!params.has('budget'))return;
  const entries=fields.flatMap(key=>{
    const value=params.get(key);
    if(value===null)return [];
    return [[key,['basis','frequency','cashRate','comparison'].includes(key)?value:value.trim()===''?NaN:Number(value)]];
  });
  const s=Object.fromEntries(entries) as TargetSettings;
  if(validTarget(s))return {...replayDefaults,...s};
}

const tabName=(tab:unknown):ResultTab=>tab==='Performance'||tab==='Rebalances'?tab:'Risk tracking';
export function savePanel(panel:TargetPanel){
  return JSON.stringify({applied:targetQuery(panel.applied),draft:validTarget(panel.draft)?targetQuery(panel.draft):undefined,
    tab:panel.tab,limits:panel.limits,assumptions:panel.assumptions,trades:panel.trades});
}
export function readPanel(value:string|null):TargetPanel|undefined{
  try{
    const stored=value&&JSON.parse(value);
    if(!stored||typeof stored.applied!=='string')return;
    const applied=parseSettings(new URLSearchParams(stored.applied));
    if(!applied)return;
    return {applied,draft:parseSettings(new URLSearchParams(stored.draft))??applied,tab:tabName(stored.tab),
      limits:stored.limits===true,assumptions:stored.assumptions===true,trades:stored.trades===true};
  }catch{return;}
}

function isoDate(value:string|null){
  if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value)))return '';
  return new Date(value).toISOString().slice(0,10)===value?value:'';
}

export function readAnalysis(hash:string){
  const [id,query]=hash.replace(/^#/,'').split('?',2);
  const anchor=/^about-[a-z0-9-]+$/.test(id)?id:'';
  const page={...(anchor?routes.about:Object.hasOwn(routes,id)?routes[id]:routes.overview)};
  const params=new URLSearchParams(query);
  if(id==='drawdowns'){
    page.trough=isoDate(params.get('trough'))||undefined;
    page.session=isoDate(params.get('session'))||undefined;
    const mode=params.get('breakdown');
    if(mode==='Stocks'||mode==='Sectors'||mode==='Days')page.breakdown=mode;
  }
  const start=isoDate(params.get('from')),end=isoDate(params.get('to'));
  const ticker=params.get('stock')??'';
  return {page,anchor,start:end&&start>end?'':start,end,month:isoDate(params.get('month')+'-01').slice(0,7),
    ticker:page.view==='Security Analysis'&&/^[A-Z0-9.-]{1,14}$/.test(ticker)?ticker:null,
    benchmark:page.view==='Benchmarks'?benchmarkChoices.find(b=>b.id===params.get('benchmark'))?.id:undefined,
    applied:page.mode==='target'?parseSettings(params):undefined,tab:tabName(params.get('chart'))};
}

export type PublicContext=OverviewSelection & {start:string;end:string;month:string;benchmark:BenchmarkId;ticker:string|null;panel?:TargetPanel};
export function analysisHash(id:string,context?:PublicContext){
  const params=new URLSearchParams();
  if(context && id!=='about' && !id.startsWith('about-')){
    const {start,end,month,ticker,benchmark,panel}=context;
    if(start)params.set('from',start);
    if(end)params.set('to',end);
    if(month)params.set('month',month);
    if(id==='drawdowns'){
      if(context.trough)params.set('trough',context.trough);
      if(context.session)params.set('session',context.session);
      if(context.breakdown&&context.breakdown!=='Factors')params.set('breakdown',context.breakdown);
    }
    if(id==='security'&&ticker)params.set('stock',ticker);
    if(id==='benchmarks')params.set('benchmark',benchmark);
    if(id==='risk-targeting'&&panel){
      new URLSearchParams(targetQuery(panel.applied)).forEach((value,key)=>params.set(key,value));
      if(panel.tab!=='Risk tracking')params.set('chart',panel.tab);
    }
  }
  if(!params.size&&id==='overview')return '';
  return '#'+id+(params.size?'?'+params:'');
}
