import test from 'node:test'
import assert from 'node:assert/strict'
import {samples,vector} from '../src/business/daylight.js'

test('explorer matches the Python assessment solar geometry including leap day and polar sites',()=>{
  // 90 - solar_zenith from heliosentry/business/exposure.py
  for(const [latitude,longitude,date,expected] of [
    [19.08,72.88,'2026-12-12T16:23Z',-52.73626263676971],
    [-33.87,151.21,'2024-02-29T23:59Z',50.43983687403132],
    [90,0,'2026-06-21T12:00Z',23.452046074516133],
    [0,179.9,'2027-01-01T00:01Z',66.89911689334724],
  ]){
    const [first]=samples({latitude,longitude},Date.parse(date))
    assert.ok(Math.abs(first.altitude-expected)<1e-8)
    assert.equal(first.light,expected>0?'Sunlit':'Night')
  }
})

test('timeline spans both endpoints of the forecast window at ten-minute intervals',()=>{
  const start=Date.parse('2026-12-31T13:00Z')
  const rows=samples({latitude:0,longitude:0},start)
  assert.equal(rows.length,145)
  assert.equal(rows.at(-1).time,start+86400000)
  rows.forEach(({time,altitude,light},index)=>{
    assert.equal(time,start+index*600000)
    assert.equal(light,altitude>1?'Sunlit':altitude< -1?'Night':'Near horizon')
  })
  assert.ok(rows.some(r=>r.light==='Near horizon'))
})

test('world coordinates use north-positive latitude and east-positive longitude',()=>{
  assert.deepEqual(vector({latitude:0,longitude:0}),[0,0,1])
  assert.equal(vector({latitude:0,longitude:90})[0],1)
  assert.equal(vector({latitude:90,longitude:0})[1],1)
})
