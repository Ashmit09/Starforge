import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assessmentFor,reportFor} from '../src/business/client.js'
import {locationsFor,profileDetails,profileGaps,assetsFor,safeSource} from '../src/business/dashboardData.js'
import {industries,draftOf,toProfile} from '../src/business/profile.js'

const context = toProfile(draftOf({display_name:'Test',industry:'aviation'}))
const assessment = {
  organization_id:'org',assessment_id:'saved',business_context:context,profile_revision:2,
  prediction_reference:'digest',prediction:{probability:0.1234567890123456,issued:'issue',valid_until:'end',
    flux_class:'C3.1',predicted_class:null,horizon_h:24,model_run:'run'},
  physical_exposure:{sites:[]},business_assessment:{relevance:{level:'insufficient_information'},monitoring:[]},
  limitations:[],
}
const report = {
  generation_status:'ai_generated',organization_id:'org',assessment_id:'saved',report_id:'report',
  industry:'aviation',report_generated_at:'time',prediction_reference:'digest',
  solar_activity:{forecast:assessment.prediction,summary:'Solar summary'},executive_summary:'Summary',
  industry_implications:{relevance:assessment.business_assessment.relevance},physical_exposure:{sites:[]},
  affected_assets:{inventory:[]},uncertainty_and_limitations:{},monitoring_actions:[],precautionary_considerations:[],
  evidence_and_sources:{profile_revision:2,summary_references:[],monitoring_references:[],precaution_references:[]},
}
const root='/api/business/v1/organizations/org/assessments'
const reports=root+'/saved/reports'

function serve(t,replies) {
  const calls=[]
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    calls.push([path,options.method || 'GET'])
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.cache,'no-store')
    if (options.method==='POST') {
      assert.equal(options.headers['Content-Type'],'application/json')
      assert.equal(options.body,'{}')
    }
    const reply = replies.shift()
    return reply instanceof Response ? reply : Response.json(reply)
  })
  return calls
}

for (const [industry,definition] of Object.entries(industries)) {
  test(industry+' uses its own profile fields and describes optional gaps',()=>{
    const p=toProfile(draftOf({display_name:'Unit test',industry}))
    assert.deepEqual(profileGaps(p),['regions','site coordinates','industry details','asset inventory'])
    const fields = definition.fields.map(([,label])=>label)
    assert.deepEqual(profileDetails(p).slice(1,fields.length+1).map(([label])=>label),fields)
    for (const [key,,kind] of definition.fields) p.industry_inputs[key]=kind==='dependency'?'no':'Provided'
    p.assets=[{name:'Asset'}]
    if (industry==='satellite_operations') {
      assert.ok(profileGaps(p).includes('orbit category'))
      p.assets[0].orbit_category='MEO'
    }
    p.operating_regions=['Test']
    p.locations=[{latitude:0,longitude:0}]
    assert.deepEqual(profileGaps(p),[])
  })
}

test('only supplied coordinate pairs resolve to site samples by location index',()=>{
  const profile={locations:[{label:'Missing'},{latitude:0,longitude:0},{latitude:-90,longitude:180},{latitude:45,longitude:181}]}
  const sites=locationsFor(profile,{sites:[2,1,0].map(i=>({location_index:i,sampling:{sunlit_samples:i}}))})
  assert.equal(sites[0].point,null)
  assert.equal(sites[0].sampling,null)
  assert.deepEqual(sites[1].point,{x:50,y:50})
  assert.deepEqual(sites[2].point,{x:100,y:100})
  assert.equal(sites[2].sampling.sunlit_samples,2)
  assert.equal(sites[3].point,null)
  assert.equal(locationsFor(profile,null)[1].sampling,undefined)
})

test('asset links are resolved by ID without guessing from labels or order',()=>{
  const assets=[{asset_id:'a',name:'Shared'},{asset_id:'b',name:'Shared'}]
  const findings=[{evidence:{asset_ids:['b']}},{evidence:{asset_ids:[]}}]
  const rows=assetsFor({assets},{asset_review:[assets[1]],findings})
  assert.equal(rows[0].review,undefined)
  assert.deepEqual(rows[0].findings,[])
  assert.deepEqual(rows[1].findings,[findings[0]])
})

test('evidence links must be HTTPS and cannot contain credentials',()=>{
  for (const value of [null,'/local','javascript:alert(1)','data:text/html,unsafe','http://local','https://name:secret@example.com']) {
    assert.equal(safeSource(value),undefined)
  }
  assert.equal(safeSource('https://www.noaa.gov/'),'https://www.noaa.gov/')
})

test('assessment reads, generation and history preserve the server prediction',async t=>{
  const calls=serve(t,[assessment,assessment,assessment])
  assert.deepEqual(await assessmentFor('org'),assessment)
  assert.deepEqual((await assessmentFor('org',{generate:true})).prediction,assessment.prediction)
  assert.deepEqual(await assessmentFor('org',{id:'saved'}),assessment)
  assert.deepEqual(calls,[[root+'/latest','GET'],[root,'POST'],[root+'/saved','GET']])
})

test('only an absent latest result is an empty state',async t=>{
  const absent=()=>Response.json({detail:'Assessment not found in this browser.'},{status:404})
  serve(t,[absent(),absent(),Response.json({detail:'Access denied'},{status:403}),
    Response.json({detail:{code:'stale_prediction',message:'Wait for a current forecast.'}},{status:503})])
  assert.equal(await assessmentFor('org'),null)
  await assert.rejects(assessmentFor('org',{id:'missing'}),{status:404})
  await assert.rejects(assessmentFor('org'),{status:403})
  await assert.rejects(assessmentFor('org',{generate:true}),/Wait for a current forecast/)
})

test('invalid or mismatched assessment snapshots cannot be presented',async t=>{
  serve(t,[{...assessment,organization_id:'other'},assessment,{...assessment,prediction:{probability:null}}])
  await assert.rejects(assessmentFor('org'),/matched/)
  await assert.rejects(assessmentFor('org',{id:'different'}),/matched/)
  await assert.rejects(assessmentFor('org'),/matched/)
})

test('status, AI, fallback and regeneration keep their actual generation states',async t=>{
  const status={assessment_id:'saved',generation_status:'generating'}
  const fallback={...report,generation_status:'deterministic_fallback'}
  const calls=serve(t,[status,report,report,fallback])
  assert.deepEqual(await reportFor(assessment,'status'),status)
  assert.deepEqual(await reportFor(assessment,'generate'),report)
  assert.deepEqual(await reportFor(assessment,'latest'),report)
  assert.deepEqual(await reportFor(assessment,'regenerate'),fallback)
  assert.deepEqual(calls,[[reports+'/status','GET'],[reports,'POST'],[reports+'/latest','GET'],[reports+'/regenerate','POST']])
})

test('never display an incomplete report, changed forecast or another organization’s report',async t=>{
  const variants=[{assessment_id:'other'},{organization_id:'other'},{prediction_reference:'other'},
    {generation_status:'generating'},{generation_status:'failed'},{evidence_and_sources:null},
    ...Object.keys(assessment.prediction).map(key=>({solar_activity:{...report.solar_activity,
      forecast:{...assessment.prediction,[key]:'changed'}}}))]
  serve(t,variants.map(patch=>({...report,...patch})))
  for (const _ of variants) await assert.rejects(reportFor(assessment,'latest'),/did not match/)
})

test('profile completion treats missing-value markers as evidence gaps',()=>{
  const p=toProfile(draftOf({display_name:'Unit test',industry:'power_infrastructure',
    operating_regions:['Unknown'],industry_inputs:{grid_dependencies:'Local services',
      transformer_information:'N/A',transmission_infrastructure:'Copper line'}}))
  assert.ok(profileGaps(p).includes('industry details'))
  assert.ok(profileGaps(p).includes('regions'))
})
