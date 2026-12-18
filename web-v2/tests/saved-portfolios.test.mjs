import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createPortfolio, savePortfolio, readPortfolios, removePortfolio, compatibleWeights, portfolioStorageKey} from "../lib/saved-portfolios.ts";

const store = () => {
  const values = new Map();
  return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
};
const position=(ticker,value)=>({ticker,value,name:ticker,sector:"Industry"});
const book=[position("A",65),position("B",10),position("C",0),position("GAP",15),position("CASH",10)];
const snapshot={id:"p1",name:"  Lower risk  ",asOf:"2026-10-30",source:"Default Portfolio",method:"Minimum volatility"};
const covered=["A","B","C"];
const build=(weights={A:.55,B:.2,C:.05},info=snapshot)=>createPortfolio(info,book,weights,covered);

test("a proposal is an independent named allocation with fixed holdings and residual cash",()=>{
  const original=structuredClone(book);
  const target=build();
  assert.equal(target.name,"Lower risk");
  assert.deepEqual(target.holdings.map(h=>h.ticker),["A","B","C","GAP","CASH"]);
  assert.ok(Math.abs(target.holdings[0].value-55)<1e-10);
  assert.ok(Math.abs(target.holdings.at(-1).value-5)<1e-10);
  assert.equal(target.holdings[3].value,15);
  target.holdings[3].value=0;
  assert.deepEqual(book,original);
});

test("short, borrowing, zero candidates and fixed short exposures survive saving",()=>{
  const target=build({A:1.2,B:-.2,C:0});
  assert.deepEqual(target.holdings.map(h=>h.value),[120,-20,0,15,-15]);
  const short=createPortfolio(snapshot,[position("GAP",-10),position("A",110)],{A:1},["A"]);
  assert.deepEqual(short.holdings.map(h=>h.value),[-10,100,10]);
  assert.equal(short.holdings.reduce((n,h)=>n+h.value,0),100);
});

test("reloading a saved portfolio and deleting one entry leave other entries intact",()=>{
  const storage=store(), first=build(), second=build(undefined,{...snapshot,id:"p2",name:"Diversified"});
  assert.deepEqual(readPortfolios(storage),[]);
  savePortfolio(storage,first);
  savePortfolio(storage,second);
  const loaded=readPortfolios(storage);
  assert.deepEqual(loaded,[first,second]);
  loaded[0].name="Edited";
  assert.deepEqual(readPortfolios(storage),[first,second]);
  assert.deepEqual(removePortfolio(storage,second.id),[first]);
  assert.deepEqual(readPortfolios(storage),[first]);
  assert.doesNotMatch(storage.getItem(portfolioStorageKey),/covariance|expectedReturns|forecastBook/);
});

test("saved risk is dated, immutable after reload and independent of refitting the new holdings",()=>{
  const storage=store();
  const proposalRisk={annualVolatility:.0631,sessions:5,model:"Fama–French 5 + momentum",grossCoverage:.985};
  const item=build(undefined,{...snapshot,proposalRisk});
  savePortfolio(storage,item);
  item.proposalRisk.annualVolatility=.066;
  const [stored]=readPortfolios(storage);
  assert.equal(stored.asOf,snapshot.asOf);
  assert.equal(stored.proposalRisk.annualVolatility,.0631);
  assert.throws(()=>build(undefined,{...snapshot,proposalRisk:{...proposalRisk,grossCoverage:1.02}}));
  assert.throws(()=>build(undefined,{...snapshot,proposalRisk:{...proposalRisk,annualVolatility:-.1}}));
});

test("duplicates and invalid inputs cannot replace a saved or original portfolio",()=>{
  const storage=store(), first=build();
  savePortfolio(storage,first);
  for(const name of ["LOWER   Risk","Default Portfolio","AI Theme Portfolio","Imported"]){
    assert.throws(()=>savePortfolio(storage,{...first,id:"p2",name},["Imported"]),/in use/);
  }
  assert.throws(()=>build(undefined,{...snapshot,name:"  "}),/name/);
  assert.throws(()=>build({A:.9,B:NaN,C:0}));
  assert.throws(()=>build({A:.9,B:0}));
  assert.throws(()=>build({A:.4,B:.4,C:0,D:.1}));
  assert.deepEqual(readPortfolios(storage),[first]);
});

test("unreadable storage and storage failures do not report success or erase data",()=>{
  const storage=store();
  storage.setItem(portfolioStorageKey,"[{}]");
  assert.throws(()=>savePortfolio(storage,build()),/could not be read/);
  assert.equal(storage.getItem(portfolioStorageKey),"[{}]");
  assert.throws(()=>savePortfolio({...store(),setItem(){throw Error("Quota exceeded");}},build()),/Quota/);
});

test("saved weights can scale across capital only if the active book can reproduce them",()=>{
  const target=build({A:.5,B:.2,C:0});
  assert.deepEqual(compatibleWeights(target,book.map(h=>({...h,value:2*h.value})),covered),{A:.5,B:.2,C:0});
  assert.equal(compatibleWeights(target,book.filter(h=>h.ticker!=="A"),covered),null);
  assert.equal(compatibleWeights(target,book,["B","C"]),null);
});

test("construction opens on Optimizer and routes solved allocations and historical runs separately",async()=>{
  const source=async name=>readFile(new URL("../app/"+name+".tsx",import.meta.url),"utf8");
  const [page,optimizer,comparison,about]=await Promise.all(["page","portfolio-optimizer","portfolio-comparison","about-methodology"].map(source));
  assert.match(page,/setView\("Optimizer"\)\}\} aria-current=\{primarySection==="Portfolio Construction"/);
  assert.match(page,/\["Optimizer","What-if analysis","Hedge Support","Scenarios"\]/);
  assert.match(page,/onApply=\{\(weights,snapshot\)=>\{[^]*?setOptimizerProposal\([^]*?setView\("What-if analysis"\)/);
  assert.match(page,/active==="Optimizer"\?"Test results":active/);
  assert.match(optimizer,/if\(solved.status!=="Solved"\).*return;\}[^]*?onApply\(Object.fromEntries/);
  assert.match(optimizer,/onInvalidate\?\.\(\)/);
  assert.match(optimizer,/Save settings/);
  assert.doesNotMatch(optimizer+comparison+page,/Use alternative as portfolio|Review allocation &amp; risk|>Strategy Lab</);
  assert.match(page,/optgroup label="Saved portfolios"/);
  assert.match(comparison,/Restore proposal/);
  assert.match(about,/Save as new portfolio/);
});
