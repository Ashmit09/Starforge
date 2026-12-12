// Run only against a disposable copy of the built application. This writes
// test organizations through the UI and never intercepts or mocks a response.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const {chromium} = createRequire(import.meta.url)('playwright-core')
const [origin,expected] = process.argv.slice(2)
assert.match(origin,/^http:\/\/127\.0\.0\.1:813[89]$/, 'Use an isolated QA container on port 8138 or 8139')
assert.ok(['ai_generated','deterministic_fallback'].includes(expected))
const industries = [
  ['telecommunications',1440,'Network operating regions','Network asset',
    {'Satellite communications':'yes','GNSS timing':'yes','HF radio':'yes'}],
  ['aviation',390,'Flight operating regions','Aircraft or facility',
    {'Flight routes':'Polar test corridor','Aircraft or operational categories':'Passenger',
      'HF communications':'yes','GNSS navigation':'yes'}],
  ['satellite_operations',768,'Operating regions','Satellite',
    {'Communication dependencies':'Ground station relay','Orbit category':'LEO',
      'Orbital parameters':'Illustrative 500 km orbit','Radiation sensitivity':'Unknown'}],
  ['power_infrastructure',320,'Grid operating regions','Grid asset',
    {'Transmission infrastructure':'Test lines','Transformer information':'Test bank','Grid dependencies':'Regional ties'}],
]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
const context=await browser.newContext({reducedMotion:'reduce'})
const page=await context.newPage()
page.setDefaultTimeout(12000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('response',res=>{
  if(res.status()>=400 && !(res.status()===404 && res.url().endsWith('/assessments/latest'))) errors.push(res.status()+' '+res.url())
})
const click=name=>page.getByRole('button',{name,exact:true}).first().click()
const submit=()=>page.locator('.bi-form button[type=submit]').click()
const field=name=>page.locator('.bi-field').filter({has:page.locator('span').filter({hasText:new RegExp('^'+name)})}).locator('input,select,textarea').first()
const visible=text=>page.getByText(text,{exact:false}).first().waitFor()
const capture=async (suffix,action)=>{
  const [res]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith(suffix),
    {timeout:150000}),action()])
  assert.ok(res.ok(),suffix+' returned '+res.status())
  return res.json()
}
const read=async path=>{
  const res=await context.request.get(origin+path)
  assert.equal(res.status(),200)
  return res.json()
}
const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
const root='/api/business/v1/organizations'
try {
  await page.goto(origin+'/#home')
  await page.locator('.opening-links a[href="#business"]').click()
  await visible('Create organization')
  for (const [industry,width,region,asset,inputs] of industries) {
    await page.setViewportSize({width,height:900})
    await click(industry==='telecommunications'?'Create organization':'New organization')
    const name='QA '+industry
    await field('Organization name').fill(name)
    await page.locator('input[value="'+industry+'"]').check()
    await submit()
    await field(region).fill('Test region')
    await field('Location').fill('Test region')
    await field('Latitude').fill('0')
    await field('Longitude').fill('0')
    await submit()
    await fits()
    if(industry!=='satellite_operations')await click('Add '+asset.toLowerCase())
    await field(asset+' name').fill('QA equipment')
    for(const [label,value] of Object.entries(inputs)) {
      const input=field(label)
      if(await input.evaluate(e=>e.tagName)==='SELECT')await input.selectOption(value)
      else await input.fill(value)
    }
    await submit()
    await field('Critical infrastructure').fill('Test facilities')
    await submit()
    await visible('Review your profile')
    const org=await capture(root,submit)
    assert.equal(org.profile.industry,industry)
    await page.reload()
    await visible('No assessment yet')
    assert.equal(await page.locator('.bd-head h1').textContent(),name)
    await click('Alerts')
    const preferences=page.locator('.bd-settings input')
    await preferences.first().waitFor()
    for(const option of await preferences.all())await option.check()
    await click('Save preferences')
    await visible('Alert preferences saved')
    await click('Overview')
    const path=root+'/'+org.organization_id+'/assessments'
    const before=await read('/api/now')
    const a=await capture(path,()=>click('Generate assessment'))
    const after=await read('/api/now')
    const keys=['probability','flux_class','issued','valid_until','horizon_h','model_run']
    assert.ok([before,after].some(f=>keys.every(k=>f[k]===a.prediction[k])))
    assert.deepEqual(a.business_context,org.profile)
    await visible('Latest saved assessment')
    await fits()
    await click('Exposure')
    assert.equal(await page.locator('.bd-pin').count(),1)
    await click('Assets')
    await visible('QA equipment')
    await click('Assessment')
    await page.locator('.bd-finding').first().waitFor()
    assert.equal(await page.locator('.bd-finding').count(),a.business_assessment.findings.length)
    await click('Open AI report')
    const endpoint=path+'/'+a.assessment_id+'/reports'
    const report=await capture(endpoint,()=>click('Generate report'))
    assert.equal(report.generation_status,expected)
    assert.equal(report.organization_id,org.organization_id)
    assert.equal(report.prediction_reference,a.prediction_reference)
    assert.deepEqual(report.solar_activity.forecast,a.prediction)
    assert.deepEqual(report.industry_implications.findings,a.business_assessment.findings)
    assert.deepEqual(report.physical_exposure,a.physical_exposure)
    assert.deepEqual(await read(path+'/'+a.assessment_id),a)
    await visible('Regenerate report')
    assert.equal(await page.locator('.bd-reader article>section').count(),9)
    await fits()
    await click('Alerts')
    await visible('Mark read')
    assert.equal(await page.locator('.bd-event').count(),1)
    await click('Mark read')
    await visible('Mark unread')
    await click('Overview')
    await capture(path,()=>click('Refresh assessment'))
    await visible('Latest saved assessment')
    await click('History')
    await visible('No saved report')
    const checks=page.locator('.bd-event input')
    assert.equal(await checks.count(),2)
    await checks.first().check()
    await checks.last().check()
    await click('Compare selected (2/2)')
    await visible('Flare probability')
    await fits()
    await click('Back to history')
    await page.locator('.bd-event').last().getByRole('button',{name:/fallback report|AI-generated report/}).click()
    await visible('Regenerate report')
    assert.equal(await page.locator('.bd-executive').textContent(),report.executive_summary)
    console.log('PASS',industry,width,expected,report.error_code || report.model,'NOAA scales',a.scientific_context.status)
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
