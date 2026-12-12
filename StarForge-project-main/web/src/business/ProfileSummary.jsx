import {Fragment} from 'react'
import {Pencil} from 'lucide-react'
import {industries, operations, orbits, reliance, steps} from './profile'

function SummarySection({step, rows, edit}) {
  const supplied = rows.filter(([,value])=>value != null && value !== '')
  return <section className="bi-summary">
    <div className="bi-summary-head">
      <h2>{steps[step]}</h2>
      {edit && <button type="button" className="bi-link" aria-label={'Edit '+steps[step].toLowerCase()}
        onClick={()=>edit(step)}><Pencil size={14}/>Edit</button>}
    </div>
    {supplied.length ? <dl>
      {supplied.map(([label,value],index)=><Fragment key={index}>
        <dt>{label}</dt><dd>{value}</dd>
      </Fragment>)}
    </dl> : <p className="bi-hint">No details provided</p>}
  </section>
}

export default function ProfileSummary({profile:p, edit}) {
  const industry = industries[p.industry]
  return <div>
    <SummarySection step={0} edit={edit} rows={[
      ['Name',p.display_name],['Industry',industry.title],['Description',p.description],
    ]}/>
    <SummarySection step={1} edit={edit} rows={[
      [industry.region,p.operating_regions.join(' · ')],
      ...p.locations.map(({label,latitude,longitude},i)=>['Location '+(i+1),
        [label,latitude == null ? '' : latitude+'°, '+longitude+'°'].filter(Boolean).join(' · ')]),
    ]}/>
    <SummarySection step={2} edit={edit} rows={[
      ...industry.fields.map(([key,label,hint])=>[label,hint==='dependency' ? reliance[p.industry_inputs[key]] : p.industry_inputs[key]]),
      ...p.assets.flatMap((a,i)=>[
        [industry.asset+' '+(i+1),a.name], ['Orbit category',orbits[a.orbit_category]],
        ['Orbital parameters',a.orbital_parameters],['Radiation sensitivity',a.radiation_sensitivity],['Asset notes',a.notes],
      ]),
    ]}/>
    <SummarySection step={3} edit={edit} rows={operations.map(([key,label])=>[label,p[key]])}/>
  </div>
}
