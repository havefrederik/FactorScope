import test from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {averagePairwiseCorrelation,pairwiseCorrelationAnalysis,rollingAveragePairwiseCorrelation} from "../lib/analytics.ts";
import {researchPortfolio} from "../lib/diversification-portfolio.ts";
import {exampleHoldingsSnapshot} from "../lib/example-portfolio.ts";
import {withPublishedFactors} from "../lib/academic-factors.ts";
import {optimizePortfolio} from "../lib/portfolio-optimizer.ts";
import {auditTolerance,constraintDetails,constraintStatus,restoreFactorLimits,tradeEffects} from "../lib/proposal-analysis.ts";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+" vs "+y);
const sum=(values)=>values.reduce((a,b)=>a+b,0);
const names=["A","B"];
const covariance=[[.04,.01],[.01,.16]];
const current=[.5,.5];
const base={covariance,current,objective:"Minimum volatility",longOnly:true,net:1,gross:1,positionCap:.6,turnoverCap:null,changeCap:null,locked:[],exposures:[]};

test("Trade effects sum to the change in volatility and the ratio numerator for signed allocations",()=>{
  const vol=([a,b])=>Math.sqrt(.04*a*a+.02*a*b+.16*b*b);
  for(const proposed of [[.5,.5],[.6,.4],[1.2,-.2],[0,0]]){
    const changes=tradeEffects(names,current,proposed,covariance,[.06,.02]);
    near(sum(changes.map(r=>r.volatility)),vol(proposed)-vol(current));
    near(sum(changes.map(r=>r.numerator)),.06*(proposed[0]-.5)+.02*(proposed[1]-.5));
    assert.ok(Math.abs(changes[0].volatility)>=Math.abs(changes[1].volatility));
  }
  const zero=tradeEffects(names,[0,0],[0,0],covariance,null);
  assert.ok(zero.every(t=>t.volatility===0&&t.numerator===null));
  assert.throws(()=>tradeEffects(names,current,[1],covariance,null),/aligned/);
});

test("The audit identifies actual binding limits and separates fixed targets",()=>{
  const solved=optimizePortfolio(base);
  assert.equal(solved.status,"Solved");
  const rows=constraintDetails(solved.audit,names,current,solved.weights);
  const position=rows.find(r=>r.name==="Largest absolute position");
  assert.equal(position.status,"At max");
  assert.deepEqual(position.atLimit,["A"]);
  assert.equal(rows.find(r=>r.name==="Net exposure").status,"Fixed");
  const changes=tradeEffects(names,current,solved.weights,covariance,null);
  near(sum(changes.map(t=>t.volatility)),solved.volatility-solved.currentVolatility);
  const bound={name:"Position 2 bounds",min:0,max:null,proposed:auditTolerance,passed:true};
  assert.equal(constraintStatus(bound),"At min");
  assert.equal(constraintStatus({...bound,proposed:2*auditTolerance}),"Within limits");
  assert.equal(constraintStatus({...bound,passed:false}),"Failed");
  assert.deepEqual(constraintDetails([bound,{...bound,name:"Locked position 1",max:0}],names,current,current).map(r=>r.name),["B weight","Lock A"]);
});

test("Older residual limits and the separate Statistical Model exposures keep their identities",()=>{
  const old={F2:{min:"-1"},"Statistical F2":{max:"2"},"Custom: F2":{max:"3"}};
  const restored=restoreFactorLimits(old);
  assert.deepEqual(restored,{"Residual PC 2":old.F2,"Statistical F2":old["Statistical F2"],"Custom: F2":old["Custom: F2"]});
  assert.deepEqual(restoreFactorLimits(restored),restored);
});

test("Calendar alignment preserves the raw price endpoint without exposing subsequent prices",()=>{
  const points=Array.from({length:270},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),close:i+100}));
  const factors={names:["M","S","H","R","C","Mo"],rows:points.slice(0,265).map(p=>({date:p.date,values:Array(6).fill(0),rf:0})),through:points[264].date};
  const market=withPublishedFactors({series:{SPY:{points},A:{points}}},factors);
  assert.equal(market.priceThrough,points[269].date);
  assert.equal(market.asOf,points[264].date);
  assert.equal(market.series.A.points.length,265);
  assert.equal(withPublishedFactors(market,factors).priceThrough,market.priceThrough);
});

async function renderComponent(name,props,exportName="default"){
  const dir=await mkdtemp(new URL("../.release-render-",import.meta.url));
  try{
    const outfile=dir+"/component.mjs";
    await build({entryPoints:[fileURLToPath(new URL("../app/"+name+".tsx",import.meta.url))],outfile,bundle:true,platform:"node",format:"esm",packages:"external",jsx:"automatic",alias:{"@":fileURLToPath(new URL("..",import.meta.url))},logLevel:"silent"});
    const Component=(await import(outfile))[exportName];
    return renderToStaticMarkup(React.createElement(Component,props));
  }finally{await rm(dir,{recursive:true,force:true});}
}

test("Overview shows only the strategy close when prices extend beyond the factor cutoff",async()=>{
  const dates=["2026-10-28","2026-10-29","2026-10-30","2026-11-02"];
  const points=dates.map((date,i)=>({date,close:[100,110,105,130][i]}));
  const payload={asOf:dates[2],priceThrough:dates[3],series:{A:{points},SPY:{points}}};
  const account={tickers:["A"],rows:dates.slice(0,3).map((date,i)=>[date,points[i].close/100,[[0,1]],i===0,0])};
  const example=researchPortfolio(account,payload,dates[0]);
  const html=await renderComponent("example-portfolio",{example:{...example,sharpe:1.88},payload,selectedDate:dates[2],firstMonth:"2026-10",
    fixedCosts:true,stockNames:{A:"Company A"},sectors:{A:"Industrials"},renderDecomposition:()=>null,
    valuation:{start:dates[2],date:dates[3],nav:1300000,change:.238,cash:0}});
  assert.match(html,/Strategy history <time[^>]*>2026-10-30<\/time>/);
  assert.ok(html.includes("$1,050,000"));
  assert.ok(html.includes("Max drawdown</span><strong>-4.55%"));
  assert.ok(html.includes("<article><span>Historical Sharpe</span><strong>1.88</strong></article>"));
  assert.doesNotMatch(html,/Latest valuation|2026-11-02|1,300,000|Strategy beta|Historical market beta/);
});

test("The header only reports loading, errors or an earlier model date",async()=>{
  const factorDate="2026-10-30";
  const current=await renderComponent("data-dates",{modelDate:factorDate,factorDate});
  assert.equal(current,"");
  assert.equal(await renderComponent("data-dates",{}),"");
  const earlier=await renderComponent("data-dates",{modelDate:"2026-09-25",factorDate});
  assert.match(earlier,/This view ends before the latest published factor date/);
  for(const view of [current,earlier]){
    assert.doesNotMatch(view,/<time|2026-|Prices|Holdings|French factors|Risk cutoff|Model through/);
  }
  for(const flag of ["failed","loading"]){
    const status=await renderComponent("data-dates",{[flag]:true,modelDate:"2026-09-30",factorDate});
    assert.doesNotMatch(status,/2026-|published factor/);
    assert.match(status,flag==="failed"?/Data unavailable/:/Loading/);
  }
});

test("The chart cutoff is an accessible, initially hidden explanation",async()=>{
  const html=await renderComponent("data-dates",{end:97,onInspect:()=>{}},"FactorDateInfo");
  assert.match(html,/<button[^>]+aria-label="Factor data availability"/);
  const id=html.match(/aria-describedby="([^"]+)"/)?.[1];
  assert.ok(id && html.includes(`id="${id}" role="tooltip" hidden`));
  assert.match(html,/publicly available Fama–French factor data and matching prices/);
});

test("Proposal shows fixed targets, binding constraints, covered risk and two-sided execution cost",async()=>{
  const solved=optimizePortfolio(base);
  const audit=constraintDetails(solved.audit,names,current,solved.weights);
  const effects=tradeEffects(names,current,solved.weights,covariance,null);
  const html=await renderComponent("proposal-analysis",{audit,effects,forecastReturns:false,costBps:5,capital:1000000,turnover:solved.turnover,partial:true,beforeVol:solved.currentVolatility,afterVol:solved.volatility,ratios:null});
  assert.match(html,/Covered positions/);
  assert.match(html,/Execution \$100 at 5 bps/);
  assert.match(html,/Largest absolute position · max 60.00% · A/);
  assert.match(html,/Fixed targets/);
  assert.doesNotMatch(html,/Excess return Δ|Weighted stock volatility Δ/);
});

test("Navigation keeps the hindsight illustration out of the regular selector",async()=>{
  const read=file=>readFile(new URL("../app/"+file,import.meta.url),"utf8");
  const page=await read("page.tsx"),about=await read("about-methodology.tsx");
  assert.match(page,/isExample&&<option value="example">US Equity · hindsight/);
  assert.match(about,/href="\?portfolio=example"/);
  assert.match(page,/"Risk analysis","Benchmarks","Security"/);
  assert.match(page,/"Statistical Model","Historical replay","Risk Targeting"/);
  assert.match(about,/id="about-proposal"/);
  assert.match(about,/id="about-risk-inputs"/);
  assert.doesNotMatch(about,/arcana/i);
});


test("Each historical rolling correlation matches the direct pairwise calculation",()=>{
  const dates=Array.from({length:42},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
  const holdings=["A","B","C","D"].map(ticker=>({ticker,value:25}));
  const series=Object.fromEntries(holdings.map(({ticker},j)=>[ticker,{points:dates.map((date,i)=>({date,close:100+Math.cos(i*j/3)})).filter((_,i)=>!(j===1&&i===5))}]));
  const common=dates.filter((_,i)=>i!==5);
  const rolling=rollingAveragePairwiseCorrelation({series},holdings,dates[0],dates.at(-1),20);
  assert.equal(rolling.length,common.length-20);
  rolling.forEach((point,i)=>{
    assert.equal(point.date,common[i+20]);
    near(point.correlation,averagePairwiseCorrelation({series},holdings,common[i],point.date).averageCorrelation);
  });
});

test("Historical correlations show actual coverage and retain pairs without prior history",async()=>{
  const days=["2026-01-02","2026-01-05","2026-01-06","2026-01-07","2026-01-08","2026-01-09"];
  const holdings=["AAA","BBB"].map(ticker=>({ticker,value:1}));
  const points=days.map((date,i)=>({date,close:100+i*i}));
  const payload={series:{AAA:{points},BBB:{points}}};
  const prior=averagePairwiseCorrelation(payload,holdings,"2025-12-01",days[2]);
  assert.equal(prior.startDate,days[0]);
  assert.equal(prior.endDate,days[2]);
  const [both]=pairwiseCorrelationAnalysis(payload,holdings,days[0],days[2],days[3],days[5]);
  near(both.selected,1);
  near(both.change,0);
  const [current]=pairwiseCorrelationAnalysis(payload,holdings,days[0],days[1],days[3],days[5]);
  near(current.selected,1);
  assert.equal(current.before,null);
  assert.equal(current.change,null);
  const source=await readFile(new URL("../app/page.tsx",import.meta.url),"utf8");
  const section=source.slice(source.indexOf("function RollingCorrelationChart"),source.indexOf("const eventPresets"));
  assert.match(section,/Selected period matrix/);
  assert.doesNotMatch(section,/event|equal-length|correlation-metrics|PRIOR AVERAGE|Selected minus prior period/i);
  assert.match(section,/className="correlation-workspace">\s*<article className="panel correlation-pairwise-panel">[\s\S]*<PairwiseCorrelationExplorer[\s\S]*correlation-average-panel/);
  assert.match(source,/className="portfolio-coverage-slot" ref=\{setCoverageTarget\}\/\>\s*<button ref=\{editorToggle\}/);
});

test("A later market file cannot move a portfolio date past its holdings",async()=>{
  const example={tickers:["A"],days:["2026-09-25","2026-09-28","2026-09-30"].map(date=>({date,nav:100,values:[100],cash:0}))};
  assert.equal(exampleHoldingsSnapshot(example,"2026-10-30").date,"2026-09-30");
  assert.equal(exampleHoldingsSnapshot(example,"2026-09-27").date,"2026-09-25");
  const page=await readFile(new URL("../app/page.tsx",import.meta.url),"utf8");
  assert.ok(page.includes("analysisEnd=overviewSnapshot?.date??requestedEnd"));
  assert.ok(page.includes("availableEndDate = overviewData?.days.at(-1)?.date"));
});

import {isStockTrade,proposedTradesCsv,weightChangeLabel} from '../lib/proposal-analysis.ts';

test("a capped proposal removes solver residue and rechecks locks, bounds, turnover and exposure",()=>{
  const input={...base,covariance:[[.04,0,0],[0,.16,0],[0,0,.4]],current:[.5,.5,0],
    positionCap:1,turnoverCap:.1,objective:"Maximum Sharpe",expectedReturns:[.2,.3,.001],
    exposures:[{name:"Market",values:[1,1,1],min:1,max:1}]};
  const solved=optimizePortfolio(input);
  assert.equal(solved.status,"Solved");
  assert.equal(solved.weights[2],0);
  near(sum(solved.weights),1);
  assert.equal(solved.weights.filter((w,i)=>isStockTrade(w-input.current[i])).length,2);
  assert.ok(solved.audit.every(r=>r.passed));
  near(solved.turnover,sum(solved.weights.map((w,i)=>Math.abs(w-input.current[i]))));
  assert.ok(solved.turnover<=input.turnoverCap+auditTolerance);
  const locked=optimizePortfolio({...input,current:[.5,.4999995,.0000005],locked:[2]});
  assert.equal(locked.weights[2],.0000005);
  const fixed=optimizePortfolio({...input,positionBounds:[{min:null,max:null},{min:null,max:null},{min:1e-6,max:1e-6}]});
  assert.equal(fixed.status,'Solved');
  assert.equal(fixed.weights[2],1e-6);
  assert.ok(fixed.audit.every(r=>r.passed));
});

test("a real $75 trade on $3.125m survives rounding and is counted in the proposal and export",async()=>{
  const capital=3125000,change=75/capital,after=[current[0]-change,current[1]+change];
  const effects=tradeEffects(names,current,after,covariance,null);
  const html=await renderComponent("proposal-analysis",{audit:[],effects,forecastReturns:false,costBps:5,capital,turnover:2*change,partial:false,beforeVol:.2,afterVol:.2});
  assert.ok(html.includes('+0.0024 pp')&&html.includes('−0.0024 pp'));
  assert.equal(weightChangeLabel(0),'0.00 pp');
  const csv=proposedTradesCsv('2026-10-30',[...names,'C'],[...current,0],[...after,0],capital,[{ticker:'D',value:-200}]);
  const rows=csv.split('\n').slice(1).map(l=>l.split(','));
  assert.deepEqual(rows.map(r=>r.at(-1)),['trade','trade','unchanged','fixed','cash']);
  assert.equal(rows.filter(r=>r.at(-1)==='trade').length,effects.filter(e=>isStockTrade(e.change)).length);
  assert.ok(Math.abs(+rows[1][5]-75)<1e-6);
  near(sum(rows.map(r=>+r[2])),1);
  near(sum(rows.map(r=>+r[3])),1);
});

test("the risk comparison reports signed deltas, units, unchanged values and missing metadata",async()=>{
  const forecast={asOf:"2026-10-30",tickers:names,covarianceMatrix:covariance,marketBetas:[1,1.2],forecastSessions:5,
    riskBreakdown:{common:[[.01,.01],[.01,.01]],residual:[[.03,0],[0,.15]]}};
  const props={forecast,capital:100,weights:{A:.9},alternative:{A:.9,B:-.3},excludedHoldings:[{ticker:"OUT",value:10}]};
  const html=await renderComponent("compact-risk-summary",props);
  const rows=html.match(/<tbody>(.*?)<\/tbody>/)[1].split('</tr>').filter(Boolean);
  assert.equal(rows.length,10);
  assert.ok(rows.every(r=>!r.endsWith('<td>—</td>')));
  assert.match(html,/\+30.00 pp \/ −30.00 pp/);
  assert.match(html,/0.00 pp \/ −30.00 pp/);
  assert.match(html,/0\.000 \/ −0\.360/);
  assert.match(html,/\+2.31 pp/);
  assert.match(html,/\+1 \/ \+/);
  const noSplit=await renderComponent("compact-risk-summary",{...props,forecast:{...forecast,marketBetas:undefined,riskBreakdown:undefined}});
  assert.match(noSplit,/— \/ —<\/td><td>— \/ —<\/td><td>— \/ —/);
  assert.doesNotMatch(noSplit,/NaN|Infinity|−0\.00 pp/);
});
