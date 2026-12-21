import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {optimizerCoverage,coverageMessage,coveredStartingWeights,fixedExposure,includeFixedExposure} from '../lib/optimizer-coverage.ts';
import {buildCovarianceForecast} from '../lib/analytics.ts';
import {optimizePortfolio} from '../lib/portfolio-optimizer.ts';
import {constructionMeasures} from '../lib/portfolio-construction.ts';
import {comparisonHoldings} from '../lib/comparison-portfolio.ts';
import {backtestOptimizer} from '../lib/optimizer-backtest.ts';

const holdings=[{ticker:'AAA',name:'A',value:40},{ticker:'BBB',name:'B',value:40},{ticker:'TECH',name:'Missing',value:15},{ticker:'CASH',name:'Cash',value:5}];
const tickers=['AAA','BBB'];
const dates=Array.from({length:560},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const payload={asOf:dates.at(-1),series:Object.fromEntries([...tickers,'SPY','BIL'].map((ticker,k)=>{let close=100;return [ticker,{points:dates.map((date,i)=>({date,close:close*=1+.0001+.003*Math.sin(i*.17+k)+.002*Math.cos(i*.11)}))}];}))};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('exclusion preserves capital, stock dollars and signed cash without changing uploaded holdings',()=>{
  const original=structuredClone(holdings),c=optimizerCoverage(holdings,tickers);
  assert.deepEqual(c.excluded,[{ticker:'TECH',value:15}]);
  assert.equal(c.holdings.reduce((s,h)=>s+h.value,0),100);
  assert.deepEqual(c.holdings.slice(0,2),holdings.slice(0,2));
  assert.equal(c.holdings.at(-1).value,20);
  assert.deepEqual(holdings,original);
  const short=optimizerCoverage([...holdings,{ticker:'MISSING_SHORT',name:'Short',value:-10}],tickers);
  assert.equal(short.excludedValue,5);assert.equal(short.holdings.at(-1).value,10);
  assert.equal(short.holdings.reduce((s,h)=>s+h.value,0),90);
  assert.match(coverageMessage(short.excluded),/Risk excludes TECH, MISSING_SHORT.*\$5 net value remains in portfolio exposure/);
});

test('zero-weight candidates are disclosed, cash is never excluded, and all-missing leaves calculation cash',()=>{
  const c=optimizerCoverage([...holdings,{ticker:'UNKNOWN',name:'Candidate',value:0}],tickers);
  assert.equal(c.excluded.length,2);assert.equal(c.excludedValue,15);
  assert.deepEqual(optimizerCoverage(holdings,[]).holdings,[{ticker:'CASH',name:'Cash / collateral',value:100}]);
  const full=optimizerCoverage(holdings,[...tickers,'TECH']);
  assert.equal(full.holdings,holdings);assert.equal(coverageMessage(full.excluded),'');
});

test('a missing TECH position no longer prevents a solved proposal and a consistent before/after review',()=>{
  const forecast=buildCovarianceForecast(payload,holdings,undefined,true);
  assert.deepEqual(forecast.tickers,tickers);
  const c=optimizerCoverage(holdings,forecast.tickers),current=tickers.map(t=>c.holdings.find(h=>h.ticker===t).value/100);
  const solved=optimizePortfolio({covariance:forecast.covarianceMatrix,current,objective:'Maximum Sharpe',expectedReturns:forecast.covarianceMatrix.map((row,i)=>Math.sqrt(row[i])),returnInputKind:'preferences',longOnly:true,net:.8,gross:1,positionCap:.8,turnoverCap:1,changeCap:null,locked:[],exposures:[]});
  assert.equal(solved.status,'Solved');assert.ok(solved.audit.every(a=>a.passed));close(solved.cash,.2);
  const snapshot={forecast,factors:[],expectedReturns:null,returnAssumption:null,objective:'Maximum diversification',excludedHoldings:c.excluded};
  const before=constructionMeasures(snapshot,Object.fromEntries(tickers.map((t,i)=>[t,current[i]])));
  const weights=Object.fromEntries(tickers.map((t,i)=>[t,solved.weights[i]]));
  const after=constructionMeasures(snapshot,weights);
  close(before.volatility,solved.currentVolatility);close(after.volatility,solved.volatility);
  const alternative=comparisonHoldings(c.holdings,weights);
  assert.ok(alternative.every(h=>h.ticker!=='TECH'));close(alternative.at(-1).value/100,.2);
  // Strict coverage remains intact: undisclosed omitted risk must not produce a number.
  assert.equal(constructionMeasures(snapshot,{AAA:.4,BBB:.4,TECH:.15}),null);
});

test('historical starts use dated covered weights, preserve omitted value in cash, and reject undisclosed gaps',async()=>{
  const c=optimizerCoverage(holdings,tickers);
  const starting=coveredStartingWeights(tickers,['BBB','TECH','AAA'],[60,30,10],100,c.excluded);
  assert.deepEqual(starting,[.1,.6]);close(1-starting.reduce((s,w)=>s+w,0),.3);
  assert.throws(()=>coveredStartingWeights(tickers,['AAA','OTHER'],[50,50],100,c.excluded),/OTHER/);
  assert.throws(()=>coveredStartingWeights(tickers,['AAA'],[50],0,c.excluded),/Invalid starting/);
  const policy={interval:'Once',trigger:'Interval',drift:.02,volatility:.3,costBps:0,costGate:false,riskAversion:3,horizon:21,borrowRate:0,financingRate:0};
  const result=await backtestOptimizer(payload,tickers,dates[253],dates[260],starting,policy,(_,current)=>({covariance:[[.04,0],[0,.09]],current,objective:'Minimum volatility',longOnly:true,net:.7,gross:1,positionCap:1,turnoverCap:2,changeCap:null,locked:[],exposures:[]}));
  assert.ok(result.events.some(e=>e.status==='Traded'));
  const ratio=t=>payload.series[t].points[254].close/payload.series[t].points[253].close;
  close(result.curve[1],.1*ratio('AAA')+.6*ratio('BBB')+.3*ratio('BIL'));
});

test('optimizer and comparison render covered stocks, an explicit warning and usable controls',async()=>{
  const directory=await mkdtemp(new URL('../.coverage-render-',import.meta.url));
  try{
    const components={};
    for(const name of ['portfolio-optimizer','portfolio-comparison','portfolio-data-notice']){
      const outfile=`${directory}/${name}.mjs`;
      await build({entryPoints:[fileURLToPath(new URL(`../app/${name}.tsx`,import.meta.url))],outfile,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',alias:{'@':fileURLToPath(new URL('..',import.meta.url))},logLevel:'silent'});
      components[name]=(await import(outfile)).default;
    }
    const forecast=buildCovarianceForecast(payload,holdings,undefined,true),noop=()=>{};
    const props={runs:[],onRunsChange:noop,onReviewRun:noop,portfolioName:'Missing-data test',payload,forecast,holdings,riskEstimator:'Ledoit–Wolf',onApply:noop,onSelectTicker:noop,onAsOfChange:noop,setRiskEstimator:noop,onHistoryTestOpenChange:noop};
    for(const historyTestOpen of [false,true]){
      const html=renderToStaticMarkup(React.createElement(components['portfolio-optimizer'],{...props,historyTestOpen}));
      assert.match(html,/Partial coverage/);assert.match(html,/TECH.*\$15 net value/);assert.match(html,/2 eligible assets/);
      assert.match(html,/aria-label="AAA min weight"/);assert.doesNotMatch(html,/aria-label="TECH min weight"|Optimizer risk data unavailable/);
      assert.match(html,/aria-label="Optimizer net exposure target"[^>]*value="95"/);
    }
    const DataNotice=components['portfolio-data-notice'];
    const noticeProps={holdings,missingPrices:['TECH'],riskTickers:forecast.tickers,onRetry:noop};
    for(const historyTestOpen of [false,true]){
      const page=renderToStaticMarkup(React.createElement(React.Fragment,null,
        React.createElement(DataNotice,noticeProps),
        React.createElement(components['portfolio-optimizer'],{...props,historyTestOpen,showCoverageNotice:false})));
      assert.equal((page.match(/Partial coverage/g)||[]).length,1);
      assert.match(page,/TECH.*Forecast risk excludes \$15 in net positions/);assert.match(page,/2 eligible assets/);
    }
    const priceOnly=renderToStaticMarkup(React.createElement(DataNotice,{...noticeProps,riskTickers:undefined}));
    assert.equal((priceOnly.match(/Partial coverage/g)||[]).length,1);
    assert.match(priceOnly,/button type="button" class="coverage-trigger" aria-label="Partial coverage/);
    assert.match(priceOnly,/aria-expanded="false"/);
    const target=priceOnly.match(/aria-controls="([^"]+)"/)[1];
    assert.ok(priceOnly.includes(`id="${target}" class="coverage-details" hidden=""`));
    assert.match(priceOnly,/Price history is unavailable for <b>TECH<\/b>/);
    assert.match(priceOnly,/href="#about-data"/);
    assert.doesNotMatch(priceOnly,/prototype-warning|role="alert"/);
    const mixed=renderToStaticMarkup(React.createElement(DataNotice,{...noticeProps,riskTickers:undefined,missingPrices:['TECH','TECH','BBB','OLD','CASH']}));
    assert.match(mixed,/Price history is unavailable for <b>TECH, BBB<\/b>/);
    assert.doesNotMatch(mixed,/TECH, TECH|OLD|CASH/);
    assert.equal(renderToStaticMarkup(React.createElement(DataNotice,{...noticeProps,riskTickers:undefined,missingPrices:['OLD','CASH']})),'');
    const extraModelGap=renderToStaticMarkup(React.createElement(DataNotice,{...noticeProps,riskTickers:['AAA']}));
    assert.equal((extraModelGap.match(/Partial coverage/g)||[]).length,1);
    assert.equal((extraModelGap.match(/TECH/g)||[]).length,1);
    assert.match(extraModelGap,/Price history is unavailable for .*TECH.*BBB.*outside the risk model.*\$55 in net positions/);
    assert.equal(renderToStaticMarkup(React.createElement(DataNotice,{...noticeProps,missingPrices:[],riskTickers:[...tickers,'TECH']})),'');
    const failed=renderToStaticMarkup(React.createElement(DataNotice,{...noticeProps,error:'Prices could not load'}));
    assert.match(failed,/role="alert".*Connection issue/);assert.match(failed,/>Retry</);assert.doesNotMatch(failed,/Partial coverage/);
    const empty=renderToStaticMarkup(React.createElement(components['portfolio-optimizer'],{...props,forecast:null}));
    assert.match(empty,/No stocks have sufficient aligned risk history/);
    const duplicate=renderToStaticMarkup(React.createElement(components['portfolio-optimizer'],{...props,holdings:[...holdings,holdings[0]]}));
    assert.match(duplicate,/Combine duplicate ticker/);
    const reference={startDate:dates[0],endDate:dates.at(-1),dates,positions:tickers.map(ticker=>({ticker,beta:1}))};
    const html=renderToStaticMarkup(React.createElement(components['portfolio-comparison'],{comparisonView:'Allocation & forecast',setComparisonView:noop,portfolioName:'Original',initialWeights:{AAA:.6,BBB:.2},constructionSnapshot:{forecast,factors:[],expectedReturns:null,objective:'Minimum volatility',returnAssumption:null},holdings,savedHoldings:holdings,payload,reference,onSelectTicker:noop,renderPerformance:noop}));
    assert.match(html,/Partial coverage/);assert.match(html,/TECH.*\$15 net value/);
    assert.match(html,/Original → Optimizer proposal/);
    assert.match(html,/Save as new portfolio/);
    assert.match(html,/Minimum volatility/);
    assert.doesNotMatch(html,/Use alternative as portfolio|Save comparison/);
    assert.match(html,/aria-label="AAA proposed weight"/);assert.doesNotMatch(html,/aria-label="TECH proposed weight"|Risk data does not cover every asset/);
    assert.match(html,/<th>CASH<\/th><td>5.0%<\/td><td>5.0%<\/td>/);
    const combined=renderToStaticMarkup(React.createElement(React.Fragment,null,
      React.createElement(DataNotice,noticeProps),
      React.createElement(components['portfolio-comparison'],{showCoverageNotice:false,comparisonView:'Allocation & forecast',setComparisonView:noop,portfolioName:'Original',holdings,savedHoldings:holdings,payload,forecast,reference,onSelectTicker:noop,renderPerformance:noop})));
    assert.equal((combined.match(/Partial coverage/g)||[]).length,1);assert.match(combined,/TECH.*\$15 in net positions/);

  }finally{await rm(directory,{recursive:true,force:true});}
});

test('fixed longs and shorts flow into actual cash, gross, net and audited limits',()=>{
  const fixed=fixedExposure([{ticker:'X',value:15},{ticker:'Y',value:-5}],100);
  const result=optimizePortfolio({covariance:[[.02,0],[0,.02]],current:[.4,.4],objective:'Minimum volatility',
    longOnly:true,net:.8,gross:.8,positionCap:1,turnoverCap:null,changeCap:null,locked:[],exposures:[]});
  const all=includeFixedExposure(result,fixed);
  assert.equal(all.status,'Solved');
  assert.ok(Math.abs(all.cash-.1)<1e-6);
  assert.ok(Math.abs(all.gross-1)<1e-6);
  for(const [name,target] of [['Net exposure',.9],['Gross exposure',1]]){
    const row=all.audit.find(r=>r.name===name);
    for(const value of [row.current,row.proposed,row.max])assert.ok(Math.abs(value-target)<1e-6);
  }
});
