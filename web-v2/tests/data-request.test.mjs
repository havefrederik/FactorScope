import test from 'node:test';
import assert from 'node:assert/strict';
import {DataRequestError, requestData} from '../lib/data-request.ts';

const options={retryDelayMs:1,timeoutMs:1000};
const prices={series:{AMZN:{points:[{date:'2026-09-30',close:220}]}},missingHoldings:[]};
const init={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tickers:['AMZN'],years:10})};

for(const status of [200,502,503,504])test(`an HTML response (${status}) is retried and the original price query is preserved`,async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    calls.push({url,request});
    return calls.length===1?new Response('<!DOCTYPE html><title>Temporary error</title>',{status,headers:{'Content-Type':'text/html'}}):Response.json(prices);
  });
  assert.deepEqual(await requestData('/api/market-data','Price history',init,options),prices);
  assert.equal(calls.length,2);
  for(const call of calls){assert.equal(call.url,'/api/market-data');assert.equal(call.request.body,init.body);assert.equal(call.request.method,'POST');}
});

test('persistent HTML responses stop after two attempts with a usable message',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response('<!DOCTYPE html><p>Server details</p>',{status:502}));
  await assert.rejects(requestData('/api/academic-factors','Published factor data',{},options),e=>{
    assert.ok(e instanceof DataRequestError);
    assert.equal(e.message,'Published factor data could not be loaded. Please retry.');
    assert.equal(e.status,502);return true;
  });
  assert.equal(fetch.mock.callCount(),2);
});

for(const body of ['{"series":','null','[]'])test(`unusable JSON (${body}) cannot become portfolio data`,async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(body,{headers:{'Content-Type':'application/json'}}));
  await assert.rejects(requestData('/api/market-data','Price history',init,options),/Price history could not be loaded/);
  assert.equal(fetch.mock.callCount(),2);
});

test('a transient network failure retries once',async t=>{
  let count=0;
  t.mock.method(globalThis,'fetch',async()=>{if(++count===1)throw new TypeError('Failed to fetch');return Response.json(prices);});
  assert.deepEqual(await requestData('/api/market-data','Price history',init,options),prices);
  assert.equal(count,2);
});

test('a rejected ticker request retains its explanation and is not retried',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({error:'Invalid ticker format: A/B'},{status:400}));
  await assert.rejects(requestData('/api/market-data','Price history',init,options),e=>e.status===400&&e.message==='Invalid ticker format: A/B');
  assert.equal(fetch.mock.callCount(),1);
});

test('a rate limit is retried without losing the service error if it persists',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({error:'Price service is busy. Please retry.'},{status:429}));
  await assert.rejects(requestData('/api/market-data','Price history',init,options),e=>e.status===429&&e.message==='Price service is busy. Please retry.');
  assert.equal(fetch.mock.callCount(),2);
});

test('switching portfolios cancels a pending request and prevents its retry',async t=>{
  const controller=new AbortController();
  let started;
  const ready=new Promise(resolve=>{started=resolve;});
  const fetch=t.mock.method(globalThis,'fetch',async(_url,{signal})=>new Promise((_resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});started();
  }));
  const request=requestData('/api/market-data','Price history',{...init,signal:controller.signal},options);
  await ready;controller.abort();
  await assert.rejects(request,e=>e.name==='AbortError');
  assert.equal(fetch.mock.callCount(),1);
});

test('cancellation during the retry delay makes no further request',async t=>{
  const controller=new AbortController();
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response('<html>Unavailable</html>',{status:503}));
  const request=requestData('/api/market-data','Price history',{...init,signal:controller.signal},{...options,retryDelayMs:1000});
  setTimeout(()=>controller.abort(),10);
  await assert.rejects(request,e=>e.name==='AbortError');
  assert.equal(fetch.mock.callCount(),1);
});

test('an aborted query is never sent',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(prices));
  await assert.rejects(requestData('/api/market-data','Price history',{...init,signal:AbortSignal.abort()},options),e=>e.name==='AbortError');
  assert.equal(fetch.mock.callCount(),0);
});

test('an unresponsive service has a bounded timeout and retry count',async t=>{
  const keepAlive=setTimeout(()=>{},1000);
  const fetch=t.mock.method(globalThis,'fetch',async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})));
  try{
    await assert.rejects(requestData('/api/market-data','Price history',init,{retryDelayMs:1,timeoutMs:10}),/Price history could not be loaded/);
    assert.equal(fetch.mock.callCount(),2);
  }finally{clearTimeout(keepAlive);}
});
