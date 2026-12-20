import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {portfolioRiskSummary} from '../lib/portfolio-risk-summary.ts';

test('Overview renders covered risk on unchanged capital and names omitted long and short holdings',async()=>{
  const directory=await mkdtemp(new URL('../.coverage-render-',import.meta.url));
  try{
    const outfile=`${directory}/overview-risk.mjs`;
    await build({entryPoints:[fileURLToPath(new URL('../app/overview-risk-summary.tsx',import.meta.url))],outfile,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',alias:{'@':fileURLToPath(new URL('..',import.meta.url))},logLevel:'silent'});
    const {default:Summary}=await import(outfile);
    const forecast={asOf:'2026-09-30',tickers:['A','B'],covarianceMatrix:[[.04,.01],[.01,.09]],forecastSessions:5,modelLabel:'Test model'};
    const render=(holdings,override={})=>renderToStaticMarkup(React.createElement(Summary,{forecast,holdings,capital:100,...override}));
    const market={...forecast,marketBetas:[1.2,.55],marketBetaLabel:'French market excess return'};
    const mixed=[{ticker:'A',value:60},{ticker:'B',value:-20},{ticker:'CASH',value:60}];
    const betaHtml=render(mixed,{forecast:market});
    assert.ok(betaHtml.includes('Predicted market beta · Mkt−RF</th><td>0.610<small>$61 equivalent'));
    assert.doesNotMatch(betaHtml,/SPY|IWM|Compare historical and predicted beta/);
    for(const missing of [15,-15]){
      const holdings=[{ticker:'A',name:'A',value:60},{ticker:'B',name:'B',value:20},{ticker:'TECH',name:'Missing',value:missing},{ticker:'CASH',name:'Cash',value:20-missing}];
      const original=structuredClone(holdings),html=render(holdings);
      assert.equal((html.match(/Partial coverage/g)||[]).length,1);
      assert.match(html,/TECH excluded from forecast risk/);
      assert.ok(html.includes(`${missing<0?'-':''}$15 net value remains in portfolio exposure`));
      assert.match(html,/Capital basis<small>\$100<\/small>/);
      assert.ok(html.includes('Gross / net exposure</th><td>95.0% / '+(missing>0?'95.0%':'65.0%')));
      assert.ok(html.includes('84.2%<small>2 of 3 positions'));
      assert.match(html,/<th>Positions · actual \/ effective<\/th><td>3 \/ 2.1<\/td>/);
      const expected=portfolioRiskSummary(forecast,{A:.6,B:.2},100);
      assert.ok(html.includes(`${(expected.volatility*100).toFixed(2)}%`));
      assert.doesNotMatch(html,/Risk data does not cover every held asset|risk-summary-unavailable/);
      assert.deepEqual(holdings,original);
    }
    assert.doesNotMatch(render([{ticker:'A',name:'A',value:100}]),/Partial coverage/);
    assert.doesNotMatch(render([{ticker:'A',name:'A',value:100},{ticker:'FORMER',name:'Former holding',value:0}]),/Partial coverage|FORMER/);
    assert.match(render([{ticker:'TECH',name:'Missing',value:100}]),/No held stocks have sufficient forecast coverage/);
    assert.doesNotMatch(render([{ticker:'TECH',name:'Missing',value:100}]),/risk-summary-table/);
    assert.match(render([{ticker:'A',name:'A',value:100}],{forecast:null}),/Complete dated risk data is unavailable/);
    assert.match(render([{ticker:'A',name:'A',value:100}],{forecast:{...forecast,covarianceMatrix:[[NaN,0],[0,.09]]}}),/complete covariance matrix/);
    assert.match(render([{ticker:'TECH',name:'Missing',value:NaN}]),/invalid market value/);
  }finally{await rm(directory,{recursive:true,force:true});}
});
