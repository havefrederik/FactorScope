import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { renderModule } from "./render-with-methodology.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildRiskTargetSnapshot, buildRiskTargetStrategy } from "../lib/analytics.ts";

test("allocation preview changes retain the applied backtest and expose unapplied settings", async () => {
  const directory = await mkdtemp(new URL("../.strategy-render-", import.meta.url));
  try {
    const source = (await readFile(new URL("../app/strategy-workspace.tsx", import.meta.url), "utf8")).replace('from "@/lib/analytics"', 'from "../lib/analytics.ts"');
    const { default: Workspace } = await renderModule(directory, "workspace", source);
    const strategy = { totalReturn: .21, startDate: "2024-01-01", endDate: "2025-01-01", sharpeRatio: 1.2, staticSharpeRatio: .8, benchmarkSharpeRatio: .9, annualVolatility: .1, beta: .7, maxDrawdown: -.08, rebalances: [], totalTurnover: .3, transactionCosts: 30, assumptions: { transactionCostBps: 10 } };
    const baseSnapshot = { asOf: "2025-01-01", effective: "Next trading session", currentVolatility: .2, currentBeta: 1.1, estimatedVolatility: .15, beta: .8, currentCashWeight: .4, cashWeight: .5, turnover: .1, bindingConstraints: ["Risk ceiling"], solverStatus: "Solved", weights: [{ ticker: "ABC", currentWeight: .6, targetWeight: .5, change: -.1, riskBudget: 1, riskContribution: 1 }] };
    const applied = { frequency: "Monthly", targetVolatility: .15, targetBeta: .9, maxPosition: .05 };
    const noop = () => {};
    const render = (snapshot, pending, payload={series:{}}) => renderToStaticMarkup(React.createElement(Workspace, { strategy, snapshot, applied, frequency: "Weekly", targetVolatility: .08, targetBeta: .1, maxPosition: .01, hasPendingChanges: pending, isUpdating: false, total: 1000, payload, startDate: strategy.startDate, endDate: strategy.endDate, setFrequency: noop, setTargetVolatility: noop, setTargetBeta: noop, setMaxPosition: noop, onRunBacktest: noop, onResetDraft: noop, onSelectTicker: noop, renderPerformance: () => React.createElement("div", null, "APPLIED_CHART"), renderExposures: noop }));
    const first = render(baseSnapshot, false);
    const french = render(baseSnapshot, false, {series:{}, academicFactors:{rows:[]}});
    assert.match(first,/BIL cash benchmark/);
    assert.match(french,/French risk-free rate/);
    assert.doesNotMatch(french,/BIL cash benchmark/);
    assert.match(french,/Realized beta · SPY/);
    assert.match(french,/Holdings snapshot · 2025-01-01/);
    const changed = render({ ...baseSnapshot, estimatedVolatility: .08, beta: .1, cashWeight: .9, weights: [{ ...baseSnapshot.weights[0], targetWeight: .1, change: -.5 }] }, true);
    assert.match(first, /Results match applied settings/);
    assert.match(changed, /Unapplied changes/);
    for (const html of [first, changed]) {
      assert.match(html, /Total return<\/span><b>21\.0%/);
      assert.match(html, /Applied settings<\/b><span>Monthly/);
      assert.match(html, /Risk ≤ 15\.0%/);
      assert.match(html, /APPLIED_CHART/);
      assert.match(html, /aria-label="Analyze ABC security"/);
    }
    assert.match(changed, /-50\.00 pp/);
    assert.match(changed, /-\$500/);
    assert.match(changed, /90\.0%/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("current and proposed risk use the same forecast while constraint edits preserve the current baseline", () => {
  const dates = [];
  for (let day = new Date("2025-01-01T00:00:00Z"); dates.length < 150; day.setUTCDate(day.getUTCDate() + 1)) if (day.getUTCDay() % 6) dates.push(day.toISOString().slice(0, 10));
  const series = Object.fromEntries([["SPY", 1], ["AAA", .5], ["BBB", 1.5]].map(([ticker, beta]) => {
    let close = 100;
    return [ticker, { points: dates.map((date, index) => { close *= 1 + beta * (.0002 + .002 * Math.sin(index)); return { date, close }; }) }];
  }));
  const asOf = dates[130];
  const forecast = { tickers: ["AAA", "BBB"], asOf, covarianceMatrix: [[.04, .006], [.006, .09]] };
  const holdings = [{ ticker: "AAA", value: 20 }, { ticker: "BBB", value: 30 }, { ticker: "CASH", value: 50 }];
  const config = { targetVolatility: .25, targetBeta: 1.3, maxPosition: .8 };
  const first = buildRiskTargetSnapshot({ series }, holdings, forecast, config);
  const second = buildRiskTargetSnapshot({ series }, holdings, forecast, { ...config, targetBeta: .1 });
  assert.ok(Math.abs(first.currentVolatility - Math.sqrt(.2 ** 2 * .04 + .3 ** 2 * .09 + 2 * .2 * .3 * .006)) < 1e-12);
  assert.ok(Math.abs(first.currentBeta - .55) < 1e-10);
  assert.equal(first.currentVolatility, second.currentVolatility);
  assert.equal(first.currentBeta, second.currentBeta);
  assert.equal(first.currentCashWeight, second.currentCashWeight);
  assert.ok(second.beta <= .100001);
  assert.ok(second.cashWeight > first.cashWeight);
});

test("Risk Targeting keeps uncovered dollars separate from cash at every rebalance and after drift",()=>{
  const dates=Array.from({length:350},(_,i)=>new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10));
  const rows=dates.map((date,i)=>({date,rf:.0001,values:Array.from({length:6},(_,k)=>.005*Math.sin(i*(.05+k*.13)+k))}));
  const prices=loading=>({currency:"USD",points:dates.map((date,i)=>({date,close:100+i*.08+loading*Math.sin(.28*i)}))});
  const payload={asOf:dates.at(-1),series:{AAA:prices(2),SPY:prices(1)},academicFactors:{through:dates.at(-1),names:["M","S","V","R","C","Mom"],rows}};
  const holdings=[{ticker:"AAA",value:650},{ticker:"MISSING",value:200},{ticker:"CASH",value:150}];
  const config={frequency:"Monthly",startDate:dates[270],targetVolatility:.15,targetBeta:.9,maxPosition:.05,transactionCostBps:10};
  const strategy=buildRiskTargetStrategy(payload,holdings,config);
  assert.ok(strategy.rebalances.length>=3);
  const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-10);
  close(strategy.rebalances[0].cashWeight,.75);
  for(const entry of strategy.rebalances){
    const i=strategy.dates.indexOf(entry.date);
    close(entry.fixedWeight*strategy.curve[i-1],.2);
    close(entry.investedWeight+entry.fixedWeight+entry.cashWeight,1);
    assert.deepEqual(entry.bindingConstraints,["Position ceiling"]);
  }
  close(strategy.finalFixedWeight*strategy.curve.at(-1),.2);
  close(strategy.finalCashWeight+strategy.finalFixedWeight+strategy.finalWeights[0].weight,1);
  const tighter=buildRiskTargetStrategy(payload,holdings,{...config,targetVolatility:.08});
  assert.deepEqual(tighter.curve,strategy.curve);
  const shocked=structuredClone(payload);
  shocked.series.AAA.points[271].close*=1.1;
  const alternative=buildRiskTargetStrategy(shocked,holdings,config);
  assert.deepEqual(alternative.rebalances[0],strategy.rebalances[0]);
  assert.notEqual(alternative.dailyReturns[0],strategy.dailyReturns[0]);
});
