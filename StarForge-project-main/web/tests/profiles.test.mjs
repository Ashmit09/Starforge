import { test } from 'node:test'
import assert from 'node:assert/strict'
import {loadProfiles, rememberOrganization, selectedOrganization} from '../src/business/client.js'
import {draftOf, detailsOf, industries, toProfile, validateStep} from '../src/business/profile.js'

for (const industry of Object.keys(industries)) {
  test(industry + ' can be saved with only required data', () => {
    const draft = draftOf({display_name:'  Test ', industry})
    for (let i=0;i<4;i++) assert.deepEqual(validateStep(draft, i),{})
    const data = toProfile(draft)
    assert.equal(data.display_name, 'Test')
    assert.deepEqual(data.assets, [])
    assert.deepEqual(data.locations, [])
    assert.equal(data.description,null)
    assert.deepEqual(Object.keys(data.industry_inputs),industries[industry].fields.map(([key])=>key))
    assert.deepEqual(toProfile(draftOf(data)), data)
  })
}

test('switching industry keeps the other draft out of the payload', () => {
  const draft = draftOf({industry:'aviation',display_name:'Test',industry_inputs:{flight_routes:'A to B'},
    assets:[{name:'Test facility',asset_id:'1234'}]})
  draft.industry = 'satellite_operations'
  assert.deepEqual(detailsOf(draft).assets,[{}])
  assert.equal(toProfile(draft).industry_inputs.flight_routes,undefined)
  draft.industry = 'aviation'
  assert.equal(toProfile(draft).industry_inputs.flight_routes,'A to B')
  assert.equal(toProfile(draft).assets[0].asset_id,'1234')
})

test('coordinates allow zero and endpoints, reject incomplete, malformed or out of range pairs', () => {
  const draft = draftOf({display_name:'Test',industry:'telecommunications'})
  for (const [latitude,longitude] of [['0','-180'],['-90','0'],['90','180'],['+.5','-1.5']]) {
    draft.locations=[{latitude,longitude}]
    assert.deepEqual(validateStep(draft,1),{})
    assert.deepEqual(toProfile(draft).locations,[{label:null,latitude:+latitude,longitude:+longitude}])
  }
  for (const [latitude,longitude] of [['','30'],['22',''],['0x12','15'],['NaN',0],[90.1,1],[1,-181]]) {
    draft.locations=[{latitude,longitude}]
    assert.ok(Object.keys(validateStep(draft,1)).length)
  }
})

test('invalid identity and unnamed assets cannot proceed', () => {
  const draft = draftOf()
  assert.deepEqual(Object.keys(validateStep(draft,0)),['display_name','industry'])
  assert.deepEqual(Object.keys(validateStep({...draft,display_name:'a'.repeat(121),industry:'constructor'},0)),
    ['display_name','industry'])
  draft.industry = 'satellite_operations'
  draft.byIndustry.satellite_operations={assets:[{orbit_category:'MEO'}],inputs:{}}
  assert.ok(validateStep(draft,2).asset0)
})

test('editing preserves small numeric coordinates returned by the API', () => {
  const locations=[{label:null,latitude:1e-7,longitude:-2e-8}]
  const draft=draftOf({display_name:'Test',industry:'aviation',locations})
  assert.deepEqual(validateStep(draft,1),{})
  assert.deepEqual(toProfile(draft).locations,locations)
})

test('reload remembers only the selected ID and checks the current list before requesting it', async t => {
  const storage = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage')
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    setItem:(key,value)=>storage.set(key,value), getItem:key=>storage.get(key)??null,
    removeItem:key=>storage.delete(key),
  }})
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'sessionStorage',original)
    else delete globalThis.sessionStorage
  })
  const root='/api/business/v1/organizations'
  const paths=[]
  const organizations=[{organization_id:'latest'},{organization_id:'selected'}]
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.cache,'no-store')
    paths.push(path)
    return Response.json(path===root ? {organizations} : {organization_id:path.split('/').at(-1)})
  })
  rememberOrganization('selected')
  assert.deepEqual([...storage.values()],['selected'])
  assert.equal((await loadProfiles(selectedOrganization())).record.organization_id,'selected')
  organizations.pop()
  assert.equal((await loadProfiles(selectedOrganization())).record.organization_id,'latest')
  organizations.pop()
  assert.equal((await loadProfiles(selectedOrganization())).record,null)
  assert.deepEqual(paths,[root,root+'/selected',root,root+'/latest',root])
  rememberOrganization(null)
  assert.equal(selectedOrganization(),null)
})
