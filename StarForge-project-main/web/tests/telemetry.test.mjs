import test from 'node:test'
import assert from 'node:assert/strict'
import { status, trace } from '../src/solar/telemetryData.js'
import { describeBulletin, feedState } from '../src/solar/bulletinData.js'

test('bulletins keep explicit NOAA scales separate from other radio and particle notices', () => {
  for (const scale of ['R2','S3','G1']) {
    const item=describeBulletin({title:'ALERT: Test',message:'\r\nNOAA Scale: '+scale})
    assert.equal(item.group,scale[0])
    assert.equal(item.scale,scale)
  }
  for (const title of ['ALERT: Type II Radio Emission','CONTINUED ALERT: Electron 2MeV Integral Flux exceeded 1,000pfu']) {
    assert.equal(describeBulletin({title,message:'Potential Impacts: radio blackouts'}).group,'other')
  }
})

test('K-index notices distinguish warnings from observations without assigning storm levels', () => {
  const alert=describeBulletin({title:'ALERT: Geomagnetic K-index of 4',message:''})
  const warning=describeBulletin({title:'WARNING: Geomagnetic K-index of 4 expected',message:''})
  assert.equal(alert.group,'G')
  assert.equal(alert.scale,undefined)
  assert.equal(alert.category,'Geomagnetic activity')
  assert.match(alert.what,/reported/)
  assert.match(warning.what,/expected/)
})

test('bulletin freshness follows feed expiry and failed refreshes, independently of issue times', () => {
  const meta={status:'current',expires_at:new Date(Date.now()+60000).toISOString()}
  assert.equal(feedState(meta),'Current')
  assert.equal(feedState(meta,'offline'),'Stale')
  assert.equal(feedState({...meta,expires_at:'2000-01-01T00:00:00Z'}),'Stale')
  assert.equal(feedState({status:'current'}),'Unavailable')
  assert.equal(feedState(null),'Unavailable')
})

test('a missed refresh or expired observation loses its current label', () => {
  const source = {status:'current', expires_at:'2024-05-14T12:30:00Z'}
  const before = Date.parse('2024-05-14T12:22:00Z')
  assert.equal(status(source,null,before),'current')
  assert.equal(status(source,'offline',before),'delayed')
  assert.equal(status(source,null,before+600000),'delayed')
  assert.equal(status({status:'archived'},'offline',before),'archive')
  assert.equal(status(null),'unavailable')
  assert.equal(status({}),'unavailable')
})

test('GOES trace uses real time spacing, leaves gaps and excludes missing samples', () => {
  const t = ['11:00','11:01','11:02','11:05','11:06'].map(time=>'2024-05-14T'+time+':00Z')
  const plot = trace({t,xrsb:[1e-8,2e-7,null,1e-6,1e-7]})
  assert.equal(plot.line.match(/M/g).length,2)
  assert.equal(plot.peak.time,Date.parse(t[3]))
  assert.equal(plot.last.value,1e-7)
  assert.equal(plot.end-plot.start,86400000)
  assert.equal(plot.last.x,400)
  assert.equal(trace({t,xrsb:[null,0,NaN,Infinity,-1]}),null)
  assert.equal(trace(null),null)
})

test('GOES trace handles constant flux and a single usable sample', () => {
  const t = ['2024-05-14T11:59:00Z','2024-05-14T12:00:00Z']
  for (const xrsb of [[1e-7,1e-7],[null,1e-7]]) {
    const plot = trace({t,xrsb})
    assert.ok(plot.high > plot.low)
    assert.doesNotMatch(plot.line,/NaN|Infinity/)
  }
})
