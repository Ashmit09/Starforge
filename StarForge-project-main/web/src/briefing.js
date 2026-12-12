// Shared by the React dashboard and the self-contained historical replay.
const swpc = 'https://www.spaceweather.gov'
const alerts = swpc + '/products/alerts-watches-and-warnings'
const link = (url, label) => '<a target="_blank" rel="noopener noreferrer" href="'+url+'">'+label+' ↗</a>'
const paths = {
  radio:'M12 12v9M9 21h6M8 8a5 5 0 0 0 0 8M16 8a5 5 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  nav:'M21 3 3 10l8 3 3 8Z',
  power:'M14 2 4 14h7l-1 8 10-12h-7Z',
  down:'m6 9 6 6 6-6',
  chart:'M2 17l6-7 5 4 8-10M15 4h6v6',
}
function icon(key) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+paths[key]+'"/></svg>'
}
const sectors = [
  ['radio','Long-range radio','Calls may fade or drop','X-rays can make the upper atmosphere absorb high-frequency (HF) radio signals on the daylight side of Earth. Crews at sea or on remote flights may lose contact.','Confirm an approved alternative to HF radio and agree on the next check-in with remote teams.', '/products/d-region-absorption-predictions-d-rap','NOAA radio map'],
  ['nav','Navigation','Some signals may weaken','A flare can disturb low-frequency navigation signals on the daylight side. The forecast cannot tell you whether a specific GPS receiver will lose accuracy.','Identify the signals your equipment uses. If accuracy drops, cross-check positions using your approved backup procedure.', '/impacts/space-weather-and-gps-systems','GPS guidance'],
  ['power','Power & facilities','Separate storm alert needed','Power grid stress is linked to geomagnetic storms. A flare forecast alone cannot predict a local power cut.','Keep routine schedules. Check NOAA geomagnetic storm notices and local utility advisories before changing plans.', '/noaa-scales-explanation','NOAA storm scales']
]
export function briefingMarkup({interactive=false}={}) {
  return `<div class="brief">
    <div class="bh"><h1>Operations briefing</h1><span class="stamp"></span></div>
    <section class="outlook">
      <div class="sunart" aria-hidden="${!interactive}">/*SUN*/</div>
      <div class="forecast">
        <div class="kicker">24-hour solar flare outlook</div>
        <div class="number"><strong class="prob"></strong><span class="likelihood"></span></div>
        <p>Chance of at least one M-class or stronger flare.</p>
        <p class="hint">${interactive?'This percentage forecasts solar flares. It does not estimate the chance of business disruption.':'Local disruption depends on flare strength, daylight and the systems you use.'}</p>
        ${interactive?'<div class="brief-observed"></div>':''}
        <details class="why"><summary>${icon('chart')} Why this forecast? ${icon('down')}</summary>
          <p>Satellites track X-rays from the Sun. The model combines these readings with recent flares and sunspot reports. These factors pushed its estimate up or down compared with an average hour.</p>
          <ul></ul>
          <p>The scale runs from A through B, C, M and X. M and X are the two strongest flare classes. The percentage covers both. It does not predict when a flare will peak.</p>
        </details>
      </div>
    </section>
    ${interactive?'<div class="brief-industries"></div>':''}
    <div class="briefgrid">
      <section class="box"><h2>${interactive?'Planning by dependency':'Potential business impact'}</h2>
        ${sectors.map(([key,name,impact,why,action,url,source])=>`<details class="sector" data-area="${key}" name="impact">
          <summary>${icon(key)}<span>${name}</span><small>${impact}</small>${icon('down')}</summary>
          <div><p>${why}</p><p><b>How to prepare</b> · ${action}</p>${link(swpc+url,source)}</div>
        </details>`).join('')}
      </section>
      <section class="box todo">
        <div class="bh"><h2>Action plan</h2><span class="progress" aria-live="polite">0 of 3</span></div>
        <select class="area" aria-label="Action plan for">
          <option value="general">General operations</option>
          ${sectors.map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
        </select>
        <p class="advice" aria-live="polite"></p>
        ${[0,1,2].map(()=>'<label><input type="checkbox"><span></span></label>').join('')}
        ${link(alerts,'Check NOAA alerts')}
      </section>
    </div>
  </div>`
}
function explainReading(text) {
  if (/^3-day X-ray background/.test(text)) return 'Typical solar X-ray levels over three days'
  if (/^X-ray background/.test(text)) return 'The background level of solar activity'
  if (/^X-ray flux right now/.test(text)) return 'Solar X-ray intensity at the time of the forecast'
  if (/^Peak X-ray flux/.test(text)) return text.replace('Peak X-ray flux','The strongest burst of X-rays').split(' was ')[0].replace('6 h','6 hours')
  if (/^Average X-ray level/.test(text)) return 'Average solar X-ray intensity over the past day'
  return text.replace(' h reached C-class flux',' hours reached at least C-class (below M)')
    .replace(' h reached M-class flux',' hours reached at least M-class intensity')
    .replace('X-ray variability over 6 h is high','X-ray levels changed sharply over six hours')
}

export function updateBriefing(root, {p, issued, drivers, mode, alert}) {
  const get = selector => root.querySelector(selector)
  const time = new Date(issued)
  const date = d => d.toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
  get('.stamp').textContent = 'Issued '+date(time)+' · '+time.toISOString().slice(11,16)+' UTC'
  get('.prob').textContent = +(p*100).toFixed(1)+'%'
  get('.likelihood').textContent = (p>=.6?'Very high':p>=.3?'High':p>=.1?'Moderate':'Low')+' likelihood'
  const list = get('.why ul')
  list.replaceChildren()
  for (const [direction,text] of drivers) {
    const row = document.createElement('li')
    row.textContent = (direction==='raises'?'↑ Higher · ':'↓ Lower · ')+explainReading(text)
    list.append(row)
  }
  const unavailable = mode==='expired'||mode==='cached'
  const prepare = alert || p>=.3
  const plans = {
    general: [prepare?'Review teams that depend on radio.':'Continue routine operations.',
      'Identify work that relies on radio or navigation.',
      'Confirm who will monitor service issues.',
      'Check official alerts before changing plans.'],
    radio: [prepare?'Confirm how remote crews will stay in touch.':'Review routine contact arrangements.',
      'Identify crews using HF radio in daylight.',
      'Confirm an approved backup contact method.',
      'Agree on the next check-in time.'],
    nav: ['Check which positioning signals your teams use.',
      'List tasks that require precise positioning.',
      'Review equipment and service advisories.',
      'Confirm how to cross-check a position.'],
    power: ['Check for a separate geomagnetic storm notice.',
      'Review NOAA geomagnetic storm alerts.',
      'Check local utility advisories.',
      'Confirm the facilities contact for outages.'],
    paused: ['Verify current conditions first.',
      'Check the latest NOAA bulletin.',
      'Verify the forecast issue time.',
      'Review active service advisories.']
  }
  const area = get('.area')
  const boxes = [...root.querySelectorAll('.todo input')]
  const day = date(time)
  if (root.dataset.day!==day) {
    root.dataset.day=day
    root.completed=new Set()
  }
  function renderPlan() {
    const key = unavailable ? 'paused' : area.value || 'general'
    const [advice,...tasks] = plans[key]
    get('.advice').textContent=advice
    const progress = () => { get('.progress').textContent = boxes.filter(b=>b.checked).length+' of '+tasks.length }
    boxes.forEach((box,i)=>{
      const id=key+'-'+tasks[i]
      box.checked=root.completed.has(id)
      box.nextElementSibling.textContent=tasks[i]
      box.onchange=()=>{
        if (box.checked) root.completed.add(id)
        else root.completed.delete(id)
        progress()
      }
    })
    progress()
  }
  area.hidden=unavailable
  const rows = [...root.querySelectorAll('.sector')]
  area.onchange=()=>{
    for (const row of rows) row.open=row.dataset.area===area.value
    renderPlan()
  }
  for (const sector of rows) {
    sector.ontoggle=()=>{
      if (!sector.open) return
      for (const other of rows) if (other!==sector && other.open) other.open=false
      if (!unavailable) {
        area.value=sector.dataset.area
        renderPlan()
      }
    }
  }
  renderPlan()
}
