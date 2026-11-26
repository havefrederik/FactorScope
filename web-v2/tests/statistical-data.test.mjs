import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseStatisticalBundle,analyseStatisticalPortfolio} from '../lib/statistical-model.ts';
import {createStatisticalApi} from '../lib/statistical-api.ts';
const folder=process.env.STATISTICAL_TEST_MODEL_DIR;
const accountFile=process.env.STATISTICAL_TEST_ACCOUNT;
test('private rebuilt models cover the actual Default Portfolio across both specifications',{skip:!folder||!accountFile},async()=>{
 const load=name=>parseStatisticalBundle(JSON.parse(readFileSync(`${folder}/${name}.json`,'utf8')));
 const manifest=load('model'),account=JSON.parse(readFileSync(accountFile,'utf8'));
 const rows=new Map(account.rows.map(([date,nav,holdings])=>[date,holdings.map(([i,weight])=>({ticker:account.tickers[i],value:weight*nav})).filter(h=>Math.abs(h.value)>1e-8)]));
 let covered=0;
 for(const date of manifest.historyDates){
  const bundle=load(date);assert.equal(bundle.sourceHash,manifest.sourceHash);
  for(const snapshot of bundle.snapshots){
   assert.ok(snapshot.conventional);assert.equal(snapshot.conventional.endDate,date);assert.equal(snapshot.conventional.observations,250);
   const positions=rows.get(date);if(!positions)continue;
   const result=analyseStatisticalPortfolio(snapshot,positions);assert.ok(Number.isFinite(result.volatility)&&result.volatility>0);
   assert.equal(result.stocks.length,positions.length);assert.ok(Math.abs(result.commonShare+result.specificShare-1)<1e-10);covered++;
  }
 }
 assert.ok(covered>=400,`Expected both specifications across the full history; got ${covered}`);
 const handle=createStatisticalApi(()=>({adminToken:undefined,bucket:{get:async key=>{const name=key==='statistical-model-ew63-v2'?'model':key.slice(-10);return {text:async()=>readFileSync(`${folder}/${name}.json`,'utf8')};},put:async()=>assert.fail('Never persist visitor holdings')}}));
 for(const variant of ['ONE_YEAR_EQUAL','REFERENCE']){
  const dates=manifest.historyDates.filter(d=>rows.has(d));let count=0;
  for(let i=0;i<dates.length;i+=12){
   const datedHoldings=dates.slice(i,i+12).map(asOf=>({asOf,holdings:rows.get(asOf)}));
   const response=await handle(new Request('https://example.test',{method:'POST',body:JSON.stringify({view:'history',variant,datedHoldings})}));
   assert.equal(response.status,200);const page=await response.json();assert.deepEqual(page.skipped,[]);count+=page.points.length;
  }
  assert.equal(count,dates.length);
  const fixed=await handle(new Request('https://example.test',{method:'POST',body:JSON.stringify({view:'history',variant,holdings:rows.get(manifest.dataThrough),cursor:0})}));
  const page=await fixed.json();assert.deepEqual(page.skipped,[]);assert.equal(page.points.length,24);
 }
});
