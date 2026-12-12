import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bulletin,bulletinTime,outlook,scaleSteps} from '../src/intelligence/forecastData.js'
import {series} from '../src/intelligence/series.js'
import {prepare} from '../src/replay/archive.js'

const issued='2026-02-01T23:57:00Z'
const clock=Date.parse(issued)
const iso=m=>new Date(clock+m*60000).toISOString()
const data={issued,valid_until:iso(1440),horizon_h:24,probability:0,model_run:'fixture',
  sources:{xrays:{status:'current',observed:issued,expires_at:iso(15)}}}

test('loading, invalid, cached, zero probability and expired forecast stay distinct',()=>{
  const check=(now,at=clock)=>outlook(now,null,'live',at)
  assert.equal(check({}).state,'loading')
  assert.equal(check({error:'offline'}).state,'unavailable')
  assert.equal(check({data}).state,'current')
  assert.equal(check({data}).forecast.probability,0)
  for(const bad of [{probability:null},{probability:1.2},{valid_until:iso(5)},{horizon_h:1}]){
    assert.equal(check({data:{...data,...bad}}).forecast,null)
  }
  assert.equal(check({data,error:'timeout'}).state,'delayed')
  assert.equal(check({data:{...data,stale:true}}).state,'delayed')
  assert.equal(check({data:{...data,sources:null}}).state,'delayed')
  assert.equal(check({data},clock+960000).state,'delayed')
  assert.equal(check({data},clock+86400000).state,'expired')
})

test('SHAP is drawn only for the correct run and reconstructed score',()=>{
  const architecture={features:[{name:'xr_now'}],first_tree:[0],isotonic:[[0,0],[1,1]]}
  const model={architecture,mlflow_run_id:'fixture',kind:'ens_lr_mono'}
  const snapshot={...data,inference:{first_leaf:0,values:[-4],standardized:[0],raw:.5,lightgbm:.4,logistic:.6},
    explanation:{scale:'mean_member_log_odds',explained_at:issued,baseline:0,score:-.5,
      members:{lightgbm:{impacts:[-2]},logistic:{impacts:[1]}}}}
  const check=()=>outlook({data:snapshot},model,'live',clock).local
  assert.equal(check().down[0].impact,-.5)
  model.mlflow_run_id='wrong'
  assert.equal(check(),null)
  model.mlflow_run_id='fixture'
  snapshot.explanation.score=1
  assert.equal(check(),null)
})

test('NOAA warning validity uses UTC, independent of feed freshness, including extensions',()=>{
  const message='WARNING: Radio test\r\nValid From: 2026 Feb 01 2357 UTC\nValid To: 2026 Feb 02 0000 UTC'
  const item={message,issued:iso(-10),product:'test'}
  assert.equal(bulletin(item,clock-1).period,'Upcoming window')
  assert.equal(bulletin(item,clock).period,'Within stated window')
  assert.equal(bulletin(item,clock+180000).period,'Expired')
  const extension=bulletin({...item,message:message+'\nNow Valid Until: 2026 Feb 02 0100 UTC'},clock+180000)
  assert.equal(extension.until,iso(63))
  assert.equal(extension.period,'Within stated window')
  assert.equal(bulletinTime('Valid To: 2026 Feb 31 1200 UTC'),null)
  assert.equal(bulletinTime('Valid To: 2026 Feb 01 2360 UTC'),null)
})

test('observations, cancellations, unknown validity and missing scales never imply active warnings',()=>{
  const parse=message=>bulletin({message,product:'test'},clock)
  assert.equal(parse('ALERT: Radio emission\nActive Warning: YES').period,'Validity unconfirmed')
  assert.equal(parse('CANCELLED WARNING: Test').period,'Cancellation notice')
  assert.equal(parse('WARNING: Example\nValid To: 0000').until,null)
  assert.equal(scaleSteps(0),0)
  assert.equal(scaleSteps(5),5)
  for(const n of [null,undefined,6,-1,1.2,'2'])assert.equal(scaleSteps(n),null)
})

const flux={t:[-400,-4,-3,-1,0].map(iso),xrsb:[1e-4,1e-6,1e-6,1e-6,2e-6],xrsa:[null,1e-7,null,1e-7,1e-7],interval_minutes:1}
test('chart limits markers to the visible window and leaves measurement gaps open',()=>{
  const plotted=series(flux,6,null,[-401,-2,2].map(m=>({peak:iso(m),flux:1e-5})))
  assert.equal(plotted.peaks.length,1)
  assert.equal(plotted.samples.length,4)
  assert.equal(plotted.x(clock),100)
  assert.equal(plotted.long.split('M').length,3)
  assert.equal(plotted.short.split('M').length,3)
  assert.equal(series(null,24),null)
  assert.equal(series({...flux,xrsb:[]},24),null)
  assert.equal(series(flux,24).samples.length,5)
})

test('selected historical overlays retain their dates and cannot replace the live series',()=>{
  const read=id=>JSON.parse(readFileSync(new URL('../../artifacts/replay/'+id+'.json',import.meta.url)))
  for(const {id} of read('index').events){
    const e=prepare(read(id))
    const result=series(flux,24,e)
    assert.equal(result.end,clock)
    assert.equal(result.samples.at(-1).long,2e-6)
    assert.equal(result.archiveEnd,e.strongest.m-e.strongest.m%5)
    assert.ok(result.comparison.includes('1000.00'))
    assert.equal(series(null,24,e),null)
  }
})
