import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localExplanation, meaning, signed } from '../src/journey/shapData.js'
import { sampleAttribution, contributionWheel } from '../src/journey/shapScene.js'

function fixture() {
  const explanation={
    scale:'mean_member_log_odds', explained_at:'2024-05-14T12:00:00Z',
    baseline:0, score:.25,
    members:{lightgbm:{impacts:[-1,2,0]},logistic:{impacts:[-.5,0,0]}},
  }
  return {
    forecast:{explanation}, trace:{values:[3,-5,null]},
    architecture:{features:['fl_nc_24h','xr_now','ar_n'].map(name=>({name}))},
  }
}

test('signed member means retain their input values when ranked and reconstruct the score',()=>{
  const local=localExplanation(fixture())
  assert.deepEqual(local.rows.map(r=>[r.name,r.value,r.impact]),[
    ['xr_now',-5,1],['fl_nc_24h',3,-.75],['ar_n',null,0],
  ])
  assert.equal(local.plus+local.minus+local.baseline,local.score)
  assert.equal(local.total,1.75)
  assert.deepEqual(local.rows.map(r=>signed(r.impact)),['+1.000','−0.750','0.000'])
})

test('suppress missing, incomplete, mismatched and non-additive explanations',()=>{
  const input=fixture()
  const e=input.forecast.explanation
  for(const edit of [{members:{}},{members:{...e.members,lightgbm:{impacts:[0]}}},
    {score:.24},{scale:'probability'},{explained_at:null}]){
    assert.equal(localExplanation({...input,forecast:{explanation:{...e,...edit}}}),null)
  }
  assert.equal(localExplanation({...input,trace:null}),null)
  assert.equal(localExplanation({...input,forecast:{}}),null)
})

test('all trained feature IDs have scientific definitions',()=>{
  const {features}=JSON.parse(readFileSync(new URL('../../artifacts/meta.json',import.meta.url),'utf8'))
  for(const name of features) assert.doesNotMatch(meaning(name),/unavailable|undefined/,name)
})

test('the explanation follows scroll in both directions and uses two finite batches',()=>{
  const travel=.85
  for (const step of [0,1,2,3,4,5,4,3,2,1,0]) {
    const pose=sampleAttribution(9+travel*(step+.5)/6,travel)
    assert.equal(pose.step,step)
    assert.equal(pose.blend,step===5?0:1)
  }
  for (const mobile of [false,true]) {
    const wheel=contributionWheel(localExplanation(fixture()),3,'xr_now',mobile)
    assert.equal(wheel.root.children.length,2)
    for (const batch of wheel.root.children) {
      assert.ok(batch.geometry.attributes.position.array.every(Number.isFinite))
    }
    wheel.dispose()
  }
})
