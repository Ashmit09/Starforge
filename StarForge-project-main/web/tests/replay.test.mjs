import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {advance,prepare,report,sample,sceneAt} from '../src/replay/archive.js'
import {sampleDisturbance} from '../src/journey/transit.js'
import {sampleFlight} from '../src/journey/aviationScene.js'

const read=id=>JSON.parse(readFileSync(new URL('../../artifacts/replay/'+id+'.json',import.meta.url)))
const expected=[
  [336,121,'2024-05-14T16:51:00Z','X8.6','X8.7'],
  [216,40,'2024-10-03T12:18:00Z','X8.9','X9.0'],
  [240,11,'2025-11-11T10:04:00Z','X5.1','X5.1'],
  [288,73,'2026-02-01T23:57:00Z','X8.1','X8.1']
]
for (const [i,{id}] of read('index').events.entries()) {
  test(id+' UTC boundaries, exact peaks, retrospective outcomes and coverage',()=>{
    const data=read(id),e=prepare(data)
    const [hours,count,peak,cls,operational]=expected[i]
    assert.equal(e.length,hours*60)
    assert.equal(e.iso(e.length-1),data.end+'T23:59:00Z')
    assert.equal(e.flux.size,hours*12)
    assert.equal(e.flares.length,count)
    assert.equal(e.strongest.peak,peak)
    assert.equal(e.strongest.cls,cls)
    assert.equal(report(peak).cls,operational)
    for(const f of e.flares) {
      assert.equal(sample(e,f.m-1).next,f)
      assert.equal(sample(e,f.m).latest,f)
      assert.equal(sample(e,f.m+1).previous,f)
      assert.equal(e.iso(f.m),f.peak)
    }
    for(let m=0;m<e.length;m+=60) {
      const s=sample(e,m+59)
      assert.equal(s.h.t,e.iso(m))
      assert.equal(s.bin,m+55)
      assert.equal(s.h.issued,undefined)
      assert.ok(s.h.p>=0 && s.h.p<=1)
      if(m+1440<e.length) assert.equal(s.h.y,Number(e.flares.some(f=>f.m>m && f.m<=m+1440)))
    }
  })
}
test('no interpolation or stale values across missing hours, flux and empty catalogs',()=>{
  const d=read('may-2024')
  d.flux.xrsb[13]=null
  d.hours.splice(1,1)
  delete d.flares
  const e=prepare(d),s=sample(e,69)
  assert.equal(s.value,undefined)
  assert.equal(s.activity,null)
  assert.equal(s.h,undefined)
  assert.equal(s.latest,undefined)
  assert.equal(e.hasCatalog,false)
  assert.equal(e.strongest,null)
  assert.ok(sample(e,70).value>0)
})
test('playback is reversible at every speed and stops at UTC limits',()=>{
  for(const rate of [.25,1,4,8]){
    const m=advance(30,2,rate,1500)
    assert.equal(m,30+rate*120)
    assert.equal(advance(m,2,-rate,1500),30)
    assert.equal(advance(10,10,-rate,1500),0)
    assert.equal(advance(1499,1,rate,1500),1500)
  }
})
test('scrubbing drives the original eruption, transit, orbit and aviation scenes',()=>{
  const e=prepare(read('may-2024')), m=e.strongest.m
  const sun=sceneAt(0,m,sample(e,m).activity),state={}
  sampleDisturbance(sun.target,state)
  assert.ok(state.eruptionIntensity>.5)
  sampleDisturbance(sceneAt(1,m,1).target,state)
  assert.ok(state.cmeOpacity>0)
  assert.ok(sceneAt(2,m,1).target>4.5)
  sampleFlight(sceneAt(3,m,1).target,1,state)
  assert.ok(state.hf>0)
  assert.equal(sceneAt(0,m-180,0).clock,sun.clock-1)
})
