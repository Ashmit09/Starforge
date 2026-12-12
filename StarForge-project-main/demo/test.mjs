import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

// Exercise the actual embedded script with lightweight DOM stand-ins.
const html=readFileSync(new URL('../web/public/HelioSentry.html',import.meta.url),'utf8')
class Element {
  constructor(){this.dataset={};this.nextElementSibling={}}
  querySelector(key){return this[key]??=new Element()}
  querySelectorAll(key){if(key==='.sector')return [];return this.inputs??=[new Element(),new Element(),new Element()]}
  append(){}
  add(){}
  setAttribute(){}
  replaceChildren(){}
}
const nodes=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]))
let tick
const document={getElementById:id=>nodes[id],createElement:()=>new Element()}
const events=vm.runInNewContext(html.split('<script>')[1].split('</script>')[0]+'\ndata',
  {document,Option:Element,setInterval:fn=>{tick=fn;return 1},clearInterval:()=>{tick=null}})
assert.equal(events.length,4)
assert.equal(nodes.risk.textContent,'65.2%')
const brief=nodes.briefing
assert.equal(brief['.prob'].textContent,'65.2%')
brief.inputs[0].checked=true
brief.inputs[0].onchange()
assert.equal(brief['.progress'].textContent,'1 of 3')
const area=brief['.area']
for (const [key,word] of [['radio','HF radio'],['nav','positioning'],['power','geomagnetic']]){
  area.value=key
  area.onchange()
  assert.match(brief.inputs[0].nextElementSibling.textContent,new RegExp(word))
  assert.equal(brief['.progress'].textContent,'0 of 3')
}
area.value='general'
area.onchange()
assert.equal(brief['.progress'].textContent,'1 of 3')
nodes.replay.onclick()
assert.equal(nodes.lab.hidden,false)
assert.equal(brief.hidden,true)
nodes.overview.onclick()
assert.equal(brief.hidden,false)
nodes.reveal.onclick()
assert.match(nodes.result.textContent,/M1.7 peaked 7 h 16 min/)
const counts=()=>Array.from(nodes.counts.innerHTML.matchAll(/<b>(\d+)/g),m=>+m[1])
for(const [index,e] of events.entries()){
  nodes.event.value=index
  nodes.event.onchange()
  const base=counts()
  assert.equal(base[1],parseInt(e.stats[3].value))
  nodes.false.onclick()
  nodes.reveal.onclick()
  assert.match(nodes.result.textContent,/^No M/)
  for(const cut of [0,35,60,100]){
    nodes.cut.value=cut
    nodes.cut.oninput()
    const [hit,fp,miss,quiet]=counts()
    assert.equal(hit+fp,e.hours.filter(h=>h.p>=cut/100).length)
    assert.equal(hit+miss,e.hours.filter(h=>h.y).length)
    assert.equal(hit+fp+miss+quiet,e.hours.length)
  }
  nodes.reset.onclick()
  assert.deepEqual(counts(),base)
  nodes.hour.value=0
  nodes.hour.oninput()
  nodes.play.onclick()
  for(const h of e.hours){
    assert.equal(brief['.prob'].textContent,+(100*h.p).toFixed(1)+'%')
    assert.equal(nodes.risk.textContent,(100*h.p).toFixed(1)+'%')
    nodes.reveal.onclick()
    assert.equal(nodes.result.textContent.startsWith('No M'),!h.y)
    if(h!==e.hours.at(-1)){nodes.play.onclick();tick()}
  }
  assert.equal(tick,null)
  console.log(e.id,e.hours.length,'hours passed',base)
}
