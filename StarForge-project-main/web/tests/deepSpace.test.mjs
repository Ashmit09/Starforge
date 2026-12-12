import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { samplePassage } from '../src/journey/deepSpace.js'
import { createMeteors, entryPath } from '../src/journey/meteors.js'
import { createStones, stoneGeometry } from '../src/journey/meteoroids.js'

for (const [width,height] of [[390,844],[667,375],[1440,900]]) {
  const aspect = width/height
  test(`Earth handoff and reversible passage at ${width} × ${height}`, () => {
    const shot = {}
    const sample = p => {
      samplePassage(p,aspect,5,.62,.48,shot)
      return { ...shot }
    }
    const start = sample(0)
    assert.deepEqual([start.cx,start.cy,start.range,start.pitch,start.yaw],[.62,.48,5,0,0])
    const samples = Array.from({length:501},(_,i)=>sample(i/500))
    assert.ok(samples[100].range > start.range)
    assert.ok(samples[350].range < start.range)
    assert.equal(samples[428].land,1)
    assert.equal(samples[500].land,0)
    for (let i=500;i>0;i--) {
      const pose = sample(i/500)
      assert.deepEqual(pose,samples[i])
      assert.ok(pose.range>1)
      assert.ok(Math.abs(pose.range-samples[i-1].range)<.22)
    }
  })

  test(`Meteor trails stay outside the surface at ${width} × ${height}`, () => {
    const a = new Vector3(), b = new Vector3(), point = new Vector3()
    for (const secondary of [false,true]) {
      for (let i=0;i<100;i++) {
        const shot = {}
        samplePassage(.588+.163*i/100,aspect,5,.62,.48,shot)
        entryPath(a,b,shot.range,aspect,secondary)
        assert.ok(a.length()>b.length())
        for (let j=0;j<=100;j++) {
          assert.ok(point.lerpVectors(a,b,j/100).length()>1)
        }
      }
    }
  })
}

test('a solid object meets the atmospheric path before it shines and only the remnant appears on land', () => {
  const meteors = createMeteors(true)
  const stones = createStones(true,null)
  const shot = { field:.808, screen:(point,x,y,z)=>point.set(x,y,z) }
  function seek(p) {
    samplePassage(p,1.6,5,.62,.48,shot)
    meteors.update(shot,5.25,1,1440,900)
    stones.update(shot,5.25,meteors.origin)
    return [stones.inSpace.visible,meteors.root.children.some(trail=>trail.visible),stones.surface.visible]
  }
  assert.deepEqual(seek(.2),[false,false,false])
  assert.deepEqual(seek(.44),[true,false,false])
  assert.deepEqual(seek(.588),[true,false,false])
  assert.ok(stones.inSpace.children.at(-1).position.distanceTo(meteors.origin)<1e-8)
  assert.deepEqual(seek(.66),[false,true,false])
  const entry = meteors.anchor.clone()
  seek(.7)
  assert.ok(entry.distanceTo(meteors.anchor)>.01)
  assert.deepEqual(seek(.856),[false,false,true])
  assert.deepEqual(seek(1),[false,false,false])
  seek(.66)
  assert.deepEqual(meteors.anchor,entry)
  stones.dispose()
})

test('irregular stone meshes are repeatable and use fewer vertices on mobile', () => {
  const mobile = stoneGeometry(21,11)
  const desktop = stoneGeometry(37,11)
  assert.ok(mobile.attributes.position.count<desktop.attributes.position.count)
  assert.deepEqual(mobile.attributes.position.array,stoneGeometry(21,11).attributes.position.array)
  for (const geometry of [mobile,desktop]) {
    const point = new Vector3()
    let min = Infinity, max = 0
    for (let i=0;i<geometry.attributes.position.count;i++) {
      const r = point.fromBufferAttribute(geometry.attributes.position,i).length()
      min = Math.min(min,r)
      max = Math.max(max,r)
    }
    assert.ok(min>.35 && max<1.65 && max-min>.2)
  }
})
