"use client";
import { useMemo, useState, type ReactNode } from "react";
import { buildPortfolioDecomposition, type MarketPayload, type SecurityDecomposition } from "@/lib/analytics";
import type { PortfolioValuation } from "@/lib/diversification-portfolio";
import type { ExamplePortfolioResult } from "@/lib/example-portfolio";
import { buildPortfolioGroups, type PortfolioGrouping } from "@/lib/portfolio-groups";
import SectorHoldingsDetail from "./sector-holdings-detail";
import GroupReturnsChart, { groupStyle } from "./group-returns-chart";
import PortfolioHoldings from "./portfolio-holdings";

const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);
const pct=(n:number)=>`${(100*n).toFixed(2)}%`;
export default function ExamplePortfolio({valuation,riskSummary,payload,example,sectors,stockNames,firstMonth,setFirstMonth,cost,setCost,selectedDate,setSelectedDate,onSelectTicker,renderDecomposition,portfolioName="US Equity Portfolio",isAI=false,fixedCosts=false}:{valuation?:PortfolioValuation|null;riskSummary?:ReactNode;portfolioName?:string;isAI?:boolean;fixedCosts?:boolean;payload:MarketPayload;example:ExamplePortfolioResult;sectors:Record<string,string>;stockNames:Record<string,string>;firstMonth:string;setFirstMonth:(value:string)=>void;cost:number;setCost:(value:number)=>void;selectedDate:string;setSelectedDate:(value:string)=>void;onSelectTicker:(ticker:string)=>void;renderDecomposition:(decomposition:SecurityDecomposition)=>ReactNode}){
  const end=example.analytics.endDate;
  const showValuation=valuation && valuation.start===end && selectedDate===end;
  const decomposition=useMemo(()=>example?buildPortfolioDecomposition(payload,example.analytics):null,[payload,example]);
  const [chartView,setChartView]=useState<"Attribution"|"Returns by group">("Attribution");
  const [grouping,setGrouping]=useState<PortfolioGrouping>("Stocks");
  const grouped=useMemo(()=>buildPortfolioGroups(payload,example,sectors,grouping),[payload,example,sectors,grouping]);
  const [selectedGroup,setSelectedGroup]=useState<string|null>(null);
  const selectedSector=grouping==="Sectors"?grouped.groups.find(group=>group.name===selectedGroup):undefined;
  const index=Math.max(0,selectedDate?example.days.findLastIndex(day=>day.date<=selectedDate):example.days.length-1);
  const day=example.days[index],rebalance=example.rebalances[day.rebalance];
  function selectGroup(name:string|null){setSelectedGroup(name);setChartView("Returns by group");}
  const positions=[...example.tickers.map((ticker,i)=>({ticker,sector:sectors[ticker]??"Unclassified",value:day.values[i]})).filter(row=>row.value!==0||(rebalance?.targets[example.tickers.indexOf(row.ticker)]??0)!==0),{ticker:"CASH",sector:"Cash",value:day.cash}];
  const allocation=rebalance?{date:rebalance.date,weights:Object.fromEntries(example.tickers.map((ticker,i)=>[ticker,rebalance.targets[i]]))}:undefined;
  return <div className="published-dow example-portfolio">
    <h1 className="sr-only">Portfolio overview</h1>
    <div className="portfolio-overview-grid">
      <div className="portfolio-chart-stack">
        <section className="panel example-chart overview-main-chart">
          <div className="portfolio-chart-header">
            <div className="portfolio-chart-tabs" role="tablist" aria-label="Portfolio charts">
            {(["Attribution","Returns by group"] as const).map(tab=><button key={tab} role="tab" aria-selected={chartView===tab} tabIndex={chartView===tab?0:-1} className={chartView===tab?"active":""} onClick={()=>{setChartView(tab);if(tab==="Returns by group"&&chartView!=="Returns by group"){setGrouping("Sectors");setSelectedGroup(null);}}}>{tab}</button>)}
            </div>
            <details className="example-settings chart-period"><summary aria-label="Choose portfolio period">Period <span>{example.analytics.startDate} — {example.analytics.endDate}</span></summary><div className="example-settings-body"><div className="example-controls"><label>First month<input aria-label="Portfolio first month" type="month" value={firstMonth} max={end.slice(0,7)} onChange={e=>e.target.value&&setFirstMonth(e.target.value)}/></label></div></div></details>
          </div>
          <div className={chartView==="Attribution"?"portfolio-chart-content overview-decomposition":"portfolio-chart-content"} role="tabpanel" aria-label={chartView}>
            {chartView==="Attribution"&&(decomposition?renderDecomposition(decomposition):<p className="archive-table-note">Factor history is incomplete for this period. Choose a more recent starting month.</p>)}
            {chartView==="Returns by group" && <>
              <div className="group-chart-controls">
                <div className="holdings-grouping" role="group" aria-label="Group chart and holdings">
                  {(["Stocks","Sectors",...(example.days.some(d=>d.values.some(v=>v<0))?["Long / short"]:[])] as PortfolioGrouping[]).map(mode=><button key={mode} className={grouping===mode?"active":""} aria-pressed={grouping===mode} onClick={()=>{setGrouping(mode);setSelectedGroup(null);}}>{mode}</button>)}
                </div>
                {!selectedSector&&<h2 className="group-contribution-title">Contribution to portfolio return</h2>}
              </div>
              {selectedSector
                ? <SectorHoldingsDetail key={selectedSector.name} group={selectedSector} dates={grouped.dates} example={example} names={stockNames}
                    selectedDate={day.date} onSelectDate={setSelectedDate} onBack={()=>selectGroup(null)}/>
                : <GroupReturnsChart dates={grouped.dates} groups={grouped.groups} measure="contribution" selectedGroup={selectedGroup}
                    onSelectGroup={selectGroup} selectedDate={day.date} onSelectDate={setSelectedDate}
                    caption={grouping==="Sectors"?"Select a sector to see the return on its holdings and when each stock was held.":"Select a group to highlight its contribution. Click a date to inspect positions."}/>}
            </>}
          </div>
        </section>
      </div>
      <PortfolioHoldings positions={positions} total={day.nav} history={{dates:example.days.map(day=>day.date),selectedDate:day.date,onSelectDate:setSelectedDate}} allocation={allocation} grouping={grouping} onGroupingChange={mode=>{setGrouping(mode);setSelectedGroup(null);setChartView("Returns by group");}} groupingOptions={(["Stocks","Sectors",...(example.days.some(d=>d.values.some(v=>v<0))?["Long / short"]:[])] as PortfolioGrouping[])} selectedGroup={selectedGroup} onSelectGroup={selectGroup} groupColors={Object.fromEntries(grouped.groups.map((group,i)=>[group.name,groupStyle(group.name).color]))} onSelectTicker={onSelectTicker} footer={isAI||fixedCosts?undefined:<details className="example-cost-settings"><summary>Transaction costs <span>{cost} bps</span></summary><div><label>Execution cost (bps)<input aria-label="Example execution cost" type="number" min="0" max="100" value={cost} onChange={e=>setCost(Math.min(100,Math.max(0,Number(e.target.value))))}/></label><p>Estimated total: <strong>{money(example.totalCosts)}</strong>. Portfolio performance is shown after these costs; sector return paths are gross.</p></div></details>}/>
      <aside className="portfolio-side-stack" aria-label="Portfolio performance and risk summary">
        <section className="panel overview-summary" aria-label="Portfolio performance summary">
          {fixedCosts&&<div className="strategy-close">
            <span>Strategy history <time dateTime={end}>{end}</time></span>
            <strong>{money(example.days.at(-1)!.nav)}</strong>
          </div>}
          <div className="archive-metrics example-metrics">
            <article title={isAI?"Cumulative portfolio return; costs excluded":"Cumulative portfolio return after estimated execution costs"}><span>Total return</span><strong>{pct(example.analytics.totalReturn)}</strong></article>
            <article title="Compound annual growth rate over the displayed period"><span>Annualized return</span><strong>{example.annualReturn===null?"—":pct(example.annualReturn)}</strong></article>
            <article title="Historical Sharpe over published French RF; see About for methodology"><span>Historical Sharpe</span><strong>{example.sharpe?.toFixed(2)??"—"}</strong>{fixedCosts&&<small className="sample-selection">Simulated · selected from 24</small>}</article>
            <article title="Historical market beta against the S&P 500"><span>Historical market beta</span><strong>{example.analytics.beta.toFixed(2)}</strong></article>
          </div>
          {showValuation&&<section className="valuation-summary" aria-label="Latest valuation">
            <div className="strategy-close">
              <span>Latest valuation <time dateTime={valuation.date}>{valuation.date}</time></span>
              <strong>{money(valuation.nav)}</strong>
            </div>
            <div className="valuation-detail">
              <span>No rebalancing since {valuation.start}</span>
              <strong>{valuation.change>0?"+":""}{pct(valuation.change)}</strong>
            </div>
            {valuation.cash>0.005&&<div className="valuation-detail"><span>Cash included</span><span>{money(valuation.cash)}</span></div>}
            {valuation.limited&&<p>Some holdings lack prices after this date.</p>}
          </section>}
        </section>
        {riskSummary}
      </aside>
    </div>
  </div>;
}
