import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

test('One optimizer exposes a dated proposal and a collapsible historical test with the same setup',async()=>{
  const directory=await mkdtemp(new URL('../.hindsight-render-',import.meta.url));
  try{
    const outfile=`${directory}/optimizer.mjs`;
    await build({entryPoints:[fileURLToPath(new URL('../app/portfolio-optimizer.tsx',import.meta.url))],outfile,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',alias:{'@':fileURLToPath(new URL('..',import.meta.url))},logLevel:'silent'});
    const {default:Optimizer}=await import(outfile);
    const dates=Array.from({length:280},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
    const tickers=['AAA','BBB'];
    const series=Object.fromEntries([...tickers,'SPY'].map((ticker,k)=>{let close=100;return [ticker,{points:dates.map((date,i)=>({date,close:close*=1+.0001+.003*Math.sin(i*.17+k)+.002*Math.cos(i*.11)}))}];}));
    const payload={asOf:dates.at(-1),series};
    const forecast={asOf:payload.asOf,tickers,covarianceMatrix:[[.04,.01],[.01,.05]],portfolioVolatility:.16,observations:252};
    const noop=()=>{};
    const props={runs:[],onRunsChange:noop,onReviewRun:noop,portfolioName:"Test portfolio",payload,forecast,holdings:tickers.map(ticker=>({ticker,name:ticker,value:50})),riskEstimator:'Ledoit–Wolf',onApply:noop,onSelectTicker:noop,onAsOfChange:noop,setRiskEstimator:noop,onHistoryTestOpenChange:noop};
    const hindsight=renderToStaticMarkup(React.createElement(Optimizer,{...props,historyTestOpen:true}));
    const optimizer=renderToStaticMarkup(React.createElement(Optimizer,{...props,historyTestOpen:false}));
    for(const label of ['Optimizer covariance estimator','Ledoit–Wolf shrinkage method','Risk forecast horizon','Optimization objective','Portfolio exposure preset','Optimizer gross exposure limit','Optimizer position cap','Optimizer turnover limit','AAA min weight','Lock AAA weight']){
      for(const html of [hindsight,optimizer])assert.equal(html.split(`aria-label="${label}"`).length-1,1,label);
    }
    assert.doesNotMatch(hindsight,/Hindsight Lab|Export proposed trades/);
    assert.match(hindsight,/aria-expanded="true" aria-controls="optimizer-history-panel"/);
    assert.match(optimizer,/id="optimizer-history-panel" class="hindsight-workspace" hidden=""/);
    assert.match(hindsight,/Optimize as of/);
    assert.match(optimizer,/Test through history/);
    assert.match(hindsight,/Run historical test/);
    assert.match(hindsight,/Selected-date preview · rebuilt at each historical decision/);
    assert.match(hindsight,/<option value="Maximum expected Sharpe" disabled="">/);
    assert.doesNotMatch(optimizer,/<option value="Maximum expected Sharpe" disabled="">/);
    const withBook=renderToStaticMarkup(React.createElement(Optimizer,{...props,historyTestOpen:true,forecastBook:{id:"csv",name:"forecasts.csv",count:1,byHorizon:new Map([[5,new Map()]])}}));
    assert.doesNotMatch(withBook,/<option value="Maximum expected Sharpe" disabled="">/);
    assert.match(optimizer,/Optimize as of/);
    assert.match(hindsight,/Bounds apply to each proposed allocation/);
    assert.doesNotMatch(hindsight,/<th>Proposed<\/th>|<th>Trade value<\/th>/);
    const run={id:'one',name:'Run 1',comparisonKey:'same',start:dates[253],end:dates.at(-1),modelLabel:'Maximum diversification · Proportional to total volatility · Fama–French 5 + momentum · Excluded: TECH (cash assumption) · Next 5 sessions · Responsive · Automatic',modelSignature:'{}',policy:{interval:'Monthly',trigger:'Interval',minHoldingSessions:21,infeasibleAction:'Hold existing positions'},sharpe:1.79,sharpeBenchmark:'French RF',baselineSharpe:1.82,totalReturn:1.9177,volatility:.1336,maxDrawdown:-.0848,trades:32,turnover:15.5892,cost:.0153,riskCalibration:{bias:1.94,windows:32}};
    const saved=renderToStaticMarkup(React.createElement(Optimizer,{...props,historyTestOpen:true,runs:[run]}));
    assert.match(saved,/price history · 1 run</);assert.doesNotMatch(saved,/1 runs/);
    assert.match(saved,/<th scope="row">Run 1<\/th>/);
    assert.match(saved,/<tr class="hindsight-run-details"><td colSpan="12"><span>Maximum diversification/);
    assert.equal((saved.match(/>Load setup<\/button>/g)||[]).length,1);
    assert.equal((saved.match(/>View in Compare<\/button>/g)||[]).length,1);

  }finally{await rm(directory,{recursive:true,force:true});}
});
