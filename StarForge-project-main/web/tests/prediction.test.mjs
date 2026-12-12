import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engineData, treeLayout, featureUnit } from '../src/journey/engineData.js'
import { sampleEngine } from '../src/journey/engineScene.js'
import { aperture, calibration, ensemble, featureStack, observatory, currents } from '../src/journey/engineGeometry.js'
import { pct } from '../src/api.js'

// Isolated test fixture for UI contracts, never supplied to the app.
function fixture() {
  const architecture = {
    features:['xr_now','fl_nm_27d','ar_age_h'].map(name=>({name})),
    first_tree:[[0,2],1], isotonic:[[0,0],[.3,.24],[1,1]],
  }
  const data = {
    model_run:'test', issued:'2024-05-14T12:00:00Z',valid_until:'2024-05-15T12:00:00Z',
    probability:.24,horizon_h:24,
    inference:{values:[-6,1,null],standardized:[-.52,.85,0],lightgbm:.4,logistic:.2,raw:.3,first_leaf:2},
  }
  return {now:{data},model:{kind:'ens_lr_mono',mlflow_run_id:'test',architecture}}
}

test('probability comes from the calibrated endpoint field, independent of the ensemble mean',()=>{
  const {now,model}=fixture()
  const {forecast,trace}=engineData(now,model)
  assert.equal(pct(forecast.probability,1),'24.0%')
  assert.equal(pct(trace.raw,2),'30.00%')
  assert.equal(trace.values[2],null)
  assert.equal(trace.standardized[2],0)
  assert.equal(featureUnit('xr_now'),'log₁₀(W/m²)')
  assert.equal(featureUnit('ar_age_h'),'h')
  now.data.probability=0
  assert.equal(engineData(now,model).forecast.probability,0)
})

test('stale data keeps its flag and a failed request cannot show a retained value',()=>{
  const {now,model}=fixture()
  assert.equal(engineData({data:null},null).loading,true)
  now.data.stale=true
  assert.equal(engineData(now,model).forecast.stale,true)
  now.error='offline'
  assert.equal(engineData(now,model).forecast,null)
  assert.equal(engineData(now,model).trace,null)
})

test('invalid times, horizons, and invalid probabilities are unavailable',()=>{
  for(const change of [{issued:null},{horizon_h:48},{probability:null},{probability:Infinity},{probability:1.01}]){
    const {now,model}=fixture()
    Object.assign(now.data,change)
    assert.equal(engineData(now,model).forecast,null)
  }
})

test('a mismatched artifact, missing detail or inconsistent mean suppresses only inspection',()=>{
  const {now,model}=fixture()
  for (const card of [null,{...model,mlflow_run_id:'old'},{...model,architecture:null}]) {
    const view=engineData(now,card)
    assert.equal(view.trace,null)
    assert.ok(view.forecast)
  }
  now.data.inference.raw=.4
  assert.equal(engineData(now,model).trace,null)
})

test('only the ancestors of the selected LightGBM leaf light up',()=>{
  const nodes=treeLayout([[0,2],1],2)
  assert.equal(nodes.length,5)
  assert.equal(nodes.filter(n=>n.active).length,3)
  assert.deepEqual(nodes.filter(n=>n.active && !n.children.length).map(n=>n.x),[1])
  assert.equal(nodes.at(-1).active,true)
})

test('scene blends are continuous and fully reversible through the exit hold',()=>{
  const travel=5.8/6.8
  const states=Array.from({length:1201},(_,i)=>sampleEngine(7.8+i*.001,travel,{}))
  assert.equal(states[0].entry,0)
  assert.equal(states[200].entry,1)
  assert.equal(states.at(-1).forecast,1)
  assert.deepEqual([...new Set(states.map(s=>s.stage))],[0,1,2,3,4])
  const frame={}
  for(let i=1200;i>=1;i--){
    assert.deepEqual(sampleEngine(7.8+i*.001,travel,frame),states[i])
    for(const k of ['features','models','calibrate','forecast']){
      assert.ok(Math.abs(states[i][k]-states[i-1][k])<.02)
    }
  }
})

test('all engine layers batch geometry and release GPU resources',()=>{
  const {now,model}=fixture()
  const view={...engineData(now,model),index:2}
  for(const layer of [aperture(true,.24),calibration(view),ensemble(view),featureStack(view),observatory(true),currents(true)]){
    layer.update(1,.5,1)
    const count=layer.root.children.length
    let disposed=0
    assert.ok(count>0 && count<=2)
    for(const child of layer.root.children){
      for(const attribute of Object.values(child.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite))
      for(const resource of [child.material,child.geometry])resource.addEventListener('dispose',()=>disposed++)
    }
    layer.update(0,0,1)
    assert.equal(layer.root.visible,false)
    layer.dispose()
    assert.equal(disposed,2*count)
  }
})
