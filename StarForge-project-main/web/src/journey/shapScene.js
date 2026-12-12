import { drawing } from './engineGeometry.js'
import { clamp, ramp } from './transit.js'
import { stops } from './shapData.js'

const warm=[1,.49,.16], cool=[.29,.76,1], paper=[.94,.92,.84]
const tau=Math.PI*2
const point=(r,a,z=0)=>[r*Math.sin(a),r*Math.cos(a),z]

// Each sector spans its share of the sum of absolute local contributions.
// Opposite signs sweep in opposite directions from twelve o'clock.
export function contributionWheel(local,active,selected,mobile) {
  const d=drawing()
  d.circle(.59,0,paper,.36)
  d.circle(.635,0,paper,.16)
  d.circle(.95,0,paper,.21)
  for(let i=0;i<180;i++){
    const a=i*tau/180
    d.line(point(.96,a),point(i%5===0 ? 1.012 : .977,a),paper,i%5===0?.68:.24)
  }
  if(local?.total){
    for (const sign of [1,-1]) {
      const tint=sign>0?warm:cool
      let a=0
      for(const r of sign>0?local.up:local.down){
        const span=tau*r.impact/local.total
        const isSelected=active===3 && r.name===selected
        const dim=active===1 && sign<0 || active===2 && sign>0 || active===3 && !isSelected
        const gain=dim?.13:isSelected?1.4:.86
        const count=Math.ceil(Math.abs(span)*(mobile?65:110))
        const radius=.72+.17*Math.abs(r.impact)/local.max
        const z=.07*sign+.13*Number(isSelected)
        for(let i=0;i<count;i++){
          const angle=a+span*(i+.5)/count
          const tip=point(radius,angle,z)
          d.line(point(.655,angle),tip,tint,.42*gain)
          d.point(tip,tint,10,gain*.64,i/count)
          if(i%4===0) d.point(tip,tint,52,.15*gain,i/count)
        }
        const angle=a+span*.5
        const tip=point(radius,angle,z)
        d.point(tip,paper,isSelected?31:11,gain)
        if (!dim) {
          const path=t=>point(radius+(1-t)*(.47+.19*Math.cos(angle*3)),angle+sign*(1-t)**2*.56,z+.18*Math.sin(t*Math.PI))
          d.path(35,path,tint,.25*gain,true)
          for(let j=0;j<25;j++)d.point(path(j/25),tint,6,gain*.27,j/25)
        }
        a+=span
      }
    }
  }
  return d.build()
}

export function sampleAttribution(timeline,travel) {
  const progress=clamp((timeline-9)/travel)
  const step=Math.min(stops.length-1,Math.floor(progress*stops.length))
  const blend=ramp(timeline,8.86,9)*(1-ramp(progress,.795,.88))
  return {progress,step,blend}
}

export function createShapScene(root,story,mobile) {
  const view=story.firstElementChild
  const sections=[...view.querySelectorAll('[data-shap]')]
  const buttons=[...view.querySelectorAll('nav button')]
  let travel,step=-1,last,focus,wheel
  function measure(){travel=Math.max(.01,1-view.offsetHeight/story.offsetHeight)}
  const observer=new ResizeObserver(measure)
  observer.observe(story)
  measure()
  return {
    update(timeline,state,data,clock,scale,seconds){
      const pose=sampleAttribution(timeline,travel)
      state.shapProgress=pose.progress
      state.shapStage=pose.step
      if (wheel) wheel.root.visible=false
      if(timeline<=8.86)return 1
      const explore=pose.step===3
      const local=explore && data?.global ? null : data?.local
      const selected=explore ? data?.selected?.name : null
      if(step!==pose.step || last!==local || focus!==selected){
        step=pose.step
        last=local
        focus=selected
        sections.forEach((el,i)=>{
          el.inert=step!==i
          el.setAttribute('aria-hidden',String(step!==i))
          if(step===i)buttons[i].setAttribute('aria-current','step')
          else buttons[i].removeAttribute('aria-current')
        })
        wheel?.dispose()
        wheel=contributionWheel(local,step,selected,mobile)
        root.add(wheel.root)
      }
      wheel.root.rotation.set(.14*Math.sin(6*pose.progress)+.056*Math.cos(seconds*.38),.18*Math.sin(10*pose.progress),-.23*(1-pose.blend))
      wheel.root.scale.setScalar(.71+.29*pose.blend)
      wheel.update(pose.blend,clock+pose.progress*2,scale)
      story.style.setProperty('--arrival',String(1-pose.blend))
      return 1-pose.blend
    },
    reset(){
      sections.forEach((el,i)=>{
        el.inert=false
        el.removeAttribute('aria-hidden')
        buttons[i].removeAttribute('aria-current')
      })
      step=-1
    },
    dispose(){observer.disconnect();wheel?.dispose()},
  }
}
