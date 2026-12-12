import {test} from 'node:test'
import assert from 'node:assert/strict'
import {comparison,demoHistory} from '../src/business/comparison.js'
import {activity,loadDemo,updateAlerts} from '../src/business/client.js'

function snapshot(id) {
  return {
    assessment_id:id,organization_id:'org',assessed_at:'2025-06-21T12:01:00Z',
    rules_version:'2',profile_revision:1,prediction_reference:'sha256:test',
    business_context:{industry:'aviation',locations:[],operating_regions:[],assets:[],industry_inputs:{}},
    prediction:{target:'at_least_one_M_or_stronger_peak',source:'/api/now',horizon_h:24,probability:0,
      issued:'2025-06-21T12:00:00Z',sources:{xrays:{source:'Test feed',observed:'2025-06-21T11:59:00Z',status:'current'}}},
    physical_exposure:{method:'test',sample_interval_minutes:10,horizon_margin_deg:1,sites:[],missing_information:[]},
    business_assessment:{relevance:{basis:'hf_daylight',level:'insufficient_information'},findings:[],monitoring:[],missing_information:[]},
    scientific_context:{status:'unavailable'},
  }
}
const row=(view,key)=>view.rows.find(r=>r.label===key)

test('compatible snapshots preserve exact probabilities, timestamps and available evidence',()=>{
  const a=snapshot('a'),b=snapshot('b')
  b.prediction.probability=0.1823456789012345
  b.prediction_reference='sha256:second'
  const view=comparison(a,b)
  assert.deepEqual(row(view,'Flare probability').values,[0,b.prediction.probability])
  assert.equal(row(view,'Flare probability').state,'Changed')
  assert.equal(row(view,'Prediction reference').state,'Changed')
  assert.equal(row(view,'Forecast issued').values[0],a.prediction.issued)
  assert.match(row(view,'Evidence at capture').values[0],/Test feed · current · 2025-06-21T11:59:00Z/)
  assert.equal(row(view,'Ground lighting at issue').state,'Missing')
  assert.equal(row(view,'Model run').state,'Missing')
})

test('comparisons reject mixed organizations, demo vs real, and repeated IDs',()=>{
  const a=snapshot('a'),b=snapshot('b')
  for (const invalid of [a,null,{...b,organization_id:'different'},{...b,simulated:true}])
    assert.ok(comparison(a,invalid).error)
})

for (const change of [{target:'X'},{source:'simulation'},{horizon_h:12},{target:null}]) {
  test('incompatible forecast '+JSON.stringify(change)+' prevents comparisons',()=>{
    const a=snapshot('a'),b=snapshot('b')
    Object.assign(b.prediction,change)
    const view=comparison(a,b)
    assert.equal(row(view,'Flare probability').state,'Incomparable')
    assert.equal(row(view,'Industry findings').state,'Incomparable')
    assert.ok(view.warnings.some(w=>w.includes('Probabilities cannot be compared')))
  })
}

test('profile changes, rule revisions and site differences are identified independently',()=>{
  const a=snapshot('a'),b=snapshot('b')
  b.business_context.locations=[{latitude:0,longitude:0}]
  b.business_context.industry='power_infrastructure'
  b.profile_revision=2
  b.rules_version='1'
  const view=comparison(a,b)
  assert.equal(row(view,'Monitoring relevance').state,'Incomparable')
  assert.equal(row(view,'Physical exposure').state,'Incomparable')
  assert.equal(row(view,'Flare probability').state,'Same')
  assert.ok(view.warnings.some(w=>w.includes('same prediction')))
})

test('simulated timeline reads only supplied examples and identifies fallback',async t=>{
  const a=snapshot('demo')
  const records=[{assessment:a,report:{generation_status:'deterministic_fallback'}}]
  const item=demoHistory({records})[0]
  assert.equal(item.report_status,'deterministic_fallback')
  assert.equal(item.prediction_reference,a.prediction_reference)
  t.mock.method(globalThis,'fetch',async()=>Response.json({simulated:true,records}))
  await assert.rejects(loadDemo('aviation'),/Invalid demonstration/)
})

test('alerts and history requests are scoped, private and reject another organization',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    calls.push([path,options.method,options.body])
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.cache,'no-store')
    return Response.json({organization_id:'org',items:[]})
  })
  await activity('org','assessments',12)
  await assert.rejects(activity('other','alerts',0),/organization/)
  await updateAlerts('org','saved',{read:true})
  assert.match(calls[0][0],/org\/assessments\?offset=12$/)
  assert.match(calls[2][0],/org\/alerts\/saved$/)
  assert.deepEqual(calls[2].slice(1),['PUT','{"read":true}'])
})
