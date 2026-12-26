import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisHash,analysisId,readAnalysis,readPanel,savePanel,validTarget} from '../lib/analysis-navigation.ts';

const applied={budget:100000,basis:'Residual',frequency:'Weekly',maxGross:1,
  maxBeta:.9,maxPosition:.1,maxVolatility:.15,delay:1,costBps:0,cashRate:'French RF',comparison:'Average'};
const draft={...applied,budget:90000,delay:5};
const panel={applied,draft,tab:'Performance',assumptions:true,trades:false,limits:true};
const context={panel,start:'2024-06-03',end:'2026-10-30',month:'2023-06',ticker:'MSFT',benchmark:'IWM'};

test('routes identify each analysis unambiguously, including methodology anchors',()=>{
  for(const id of ['overview','positions','risk','exposures','correlations','benchmarks','security','events',
    'optimizer','what-if','hedges','scenarios','tests','statistical','replay','risk-targeting','risk-budgeting','about']){
    assert.equal(analysisId(readAnalysis(analysisHash(id)).page),id);
  }
  assert.equal(analysisId(readAnalysis('#about-risk-targeting').page),'about');
  assert.equal(readAnalysis('#about-risk-targeting').anchor,'about-risk-targeting');
  for(const bad of ['#constructor','#__proto__','#unknown'])assert.equal(readAnalysis(bad).page.view,'Overview');
});

test('share links contain the applied public scenario, never edits or portfolio data',()=>{
  const noisy={...context,id:'saved-123',name:'PrivateName',holdings:[{ticker:'PRIVATE'}],
    panel:{...panel,applied:{...applied,filename:'holdings.csv'}}};
  const link=analysisHash('risk-targeting',noisy);
  const route=readAnalysis(link);
  assert.deepEqual(route.applied,applied);
  assert.equal(route.tab,'Performance');
  assert.equal(route.start,context.start);
  assert.equal(route.end,context.end);
  assert.equal(route.month,context.month);
  assert.doesNotMatch(link,/90000|saved-123|PrivateName|MSFT|PRIVATE|IWM|\.csv/);
  assert.equal(analysisHash('risk-targeting'),'#risk-targeting');
  assert.equal(analysisHash('about',noisy),'#about');
  assert.equal(readAnalysis(analysisHash('benchmarks',context)).benchmark,'IWM');
  assert.equal(readAnalysis(analysisHash('security',context)).ticker,'MSFT');
});

test('draft and applied settings are kept separate across refreshes and invalid values are discarded',()=>{
  assert.deepEqual(readPanel(savePanel(panel)),panel);
  assert.equal(readPanel('invalid'),undefined);
  assert.equal(readPanel(JSON.stringify({applied:'budget=1'})),undefined);
  assert.deepEqual(readPanel(savePanel({...panel,draft:{...draft,budget:NaN}})).draft,applied);
  const link=analysisHash('risk-targeting',context);
  for(const [key,value] of [['budget','Infinity'],['budget','-1'],['maxGross','1.1'],['delay','-1'],['comparison','bad'],
      ['frequency','Daily'],['maxBeta','0'],['maxPosition','1.1'],['costBps',''],['cashRate','rate']]){
    assert.equal(readAnalysis(link.replace(new RegExp(key+'=[^&]+'),key+'='+value)).applied,undefined,key);
  }
  assert.ok(validTarget(applied));
  assert.equal(readAnalysis('#security?stock=foo!&from=2025-02-31').ticker,null);
  assert.equal(readAnalysis('#security?from=2025-02-31').start,'');
  assert.equal(readAnalysis('#positions?from=2026-11-01&to=2025-10-01').start,'');
});
