import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildCovarianceForecast} from '../lib/analytics.ts';
import {monitorBenchmark} from '../lib/benchmark-monitor.ts';

const dates=Array.from({length:550},(_,i)=>new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10));
const holdings=[{ticker:'AAA',name:'A',value:60},{ticker:'BBB',name:'B',value:35},
  {ticker:'CCC',name:'Candidate',value:0},{ticker:'CASH',name:'Cash',value:5}];
const payload={asOf:dates.at(-1),series:Object.fromEntries(['AAA','BBB','CCC','SPY','BIL'].map((ticker,k)=>{
  let price=100;
  return [ticker,{points:dates.map((date,i)=>({date,close:price*=1+.0001+.006*Math.sin(i*.17+k)+.003*Math.cos(i*(k+1)*.07)}))}];
}))};

async function runWorker(name,request){
  const moduleUrl=new URL('../app/'+name+'.worker.ts',import.meta.url);
  const worker=new Worker([
    "const {parentPort,workerData}=require('node:worker_threads');",
    "globalThis.self={postMessage:message=>parentPort.postMessage(message)};",
    "import(workerData.module).then(()=>self.onmessage({data:workerData.request}));",
  ].join('\n'),{eval:true,workerData:{module:moduleUrl.href,request}});
  try{
    while(true){
      const [message]=await once(worker,'message');
      if(message.error||message.result)return message;
    }
  }finally{await worker.terminate();}
}

test('the editor owns an isolated draft and closing it leaves the active portfolio and view in place',async()=>{
  const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
  const toggle=page.match(/<button ref=\{editorToggle\}[^]*?<\/button>/)?.[0]??"";
  const close=page.match(/function closeEditor\(\)\{[^]*?\n  \}/)?.[0]??"";
  assert.match(toggle,/setEditing\(true\)/);
  assert.match(close,/setEditing\(false\)/);
  assert.doesNotMatch(toggle+close,/set(PortfolioSource|Holdings|PortfolioName|ActiveSaved|BaselineHoldings|View|AnalysisStart|AnalysisEnd)\(/);
  const editor=page.slice(page.indexOf('function PortfolioEditor('),page.indexOf('function Overview({ riskSummary'));
  assert.match(editor,/\[holdings,setHoldings\]=useState\(initial\)/);
  assert.match(editor,/onClick=\{onCancel\}>Cancel/);
  assert.match(editor,/disabled=\{!changed\} onClick=\{\(\)=>onApply\(holdings/);
  assert.match(editor,/percent!==Number\(e.currentTarget.defaultValue\)/);
  assert.match(page,/function applyEdits[^]*?if\(isReadOnlyPortfolio\)[^]*?setPortfolioSource\("uploaded"\)/);
});

test('one CM fit matches the full forecast without producing unused reference estimates',async()=>{
  const date=dates[520];
  const full=buildCovarianceForecast(payload,holdings,date,true);
  const {result}=await runWorker('cm-forecast',{mode:'optimizer',payload,holdings,date});
  assert.deepEqual(result.forecast,{...full,references:[]});
  assert.deepEqual(result.forecast.tickers,['AAA','BBB','CCC']);
  assert.ok(result.constraints);
  const future=structuredClone(payload);
  future.series.AAA.points[521].close*=3;
  const matrix=await runWorker('cm-forecast',{mode:'matrix',payload:future,holdings,date});
  assert.deepEqual(matrix.result.forecast,buildCovarianceForecast(payload,holdings,date));
  assert.deepEqual(matrix.result.forecast.tickers,['AAA','BBB']);
  assert.equal(matrix.result.constraints,undefined);
  const missing=await runWorker('cm-forecast',{mode:'optimizer',payload,holdings,date:dates[500]});
  assert.match(missing.error,/501 overlapping daily returns/);
  assert.equal(missing.result,undefined);
});

test('benchmark worker and dated benchmark calculations agree',async()=>{
  const days=dates.slice(-10);
  const history={dates:days,curve:days.map((_,i)=>1+.001*i),
    holdings:{dates:days,tickers:['AAA','BBB'],weights:days.map(()=>[.6,.35])}};
  const settings={riskEstimator:'CM-IEWMA',academic:null,selected:[],shrinkage:null,options:{sessions:21,weighting:'Responsive'}};
  const reference=await monitorBenchmark(payload,history,'SPY',settings);
  const message=await runWorker('benchmark-monitor',{payload,history,benchmark:'SPY',settings});
  assert.deepEqual(message.result,reference);
  assert.ok(reference.monthly.some(m=>m.forecast>0));
});

test('direct stock covariance has no factor settings, retains exposure constraints and blocks pending solves',async()=>{
  const dir=await mkdtemp(new URL('../.cm-render-',import.meta.url));
  try{
    const outfile=dir+'/optimizer.mjs';
    await build({entryPoints:[fileURLToPath(new URL('../app/portfolio-optimizer.tsx',import.meta.url))],
      outfile,format:'esm',platform:'node',bundle:true,jsx:'automatic',packages:'external'});
    const Optimizer=(await import(pathToFileURL(outfile))).default;
    const {result}=await runWorker('cm-forecast',{mode:'optimizer',payload,holdings,date:payload.asOf});
    const render=cm=>renderToStaticMarkup(React.createElement(Optimizer,{portfolioName:'Test',runs:[],holdings,payload,forecast:result.forecast,riskEstimator:'CM-IEWMA',cm}));
    const pending=render({pending:true,result:null,error:''});
    assert.match(pending,/Calculating CM-IEWMA/);
    assert.match(pending,/class="optimizer-solve" disabled/);
    assert.doesNotMatch(pending,/annualized/);
    const ready=render({pending:false,result,error:''});
    assert.match(ready,/CM-IEWMA · stock returns/);
    assert.match(ready,/daily forecast scaled to 5 sessions/);
    assert.match(ready,/Factor constraints[^]*Statistical exposures/);
    assert.doesNotMatch(ready,/Default factors|Factors in the risk model|residual PCs|class="optimizer-solve" disabled/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
