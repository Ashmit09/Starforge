import {Check, Plane, Plus, RadioTower, Satellite, Trash2, Zap} from 'lucide-react'
import {detailsOf, industries, operations, orbits, reliance} from './profile'

const industryIcons = {
  telecommunications:RadioTower, aviation:Plane, satellite_operations:Satellite, power_infrastructure:Zap,
}

export function IndustryIcon({industry, ...props}) {
  const Icon = industryIcons[industry]
  return <Icon {...props}/>
}

function Field({label, value, onChange, error, options, rows, optional, ...props}) {
  const input = {
    value:value ?? '', onChange:event=>onChange(event.target.value),
    'aria-invalid':Boolean(error), ...props,
  }
  return <label className="bi-field">
    <span>{label}{optional && <small>Optional</small>}</span>
    {options ? <select {...input}>
      <option value="">Unspecified</option>
      {Object.entries(options).map(([key, title])=><option key={key} value={key}>{title}</option>)}
    </select> : rows ? <textarea rows={rows} maxLength={1000} {...input}/> : <input maxLength={120} {...input}/>}
    {error && <span className="bi-error" role="alert">{error}</span>}
  </label>
}

function Organization({draft, change, errors, original}) {
  return <>
    <Field label="Organization name" required autoComplete="organization" placeholder="Enter your organization name"
      value={draft.display_name} onChange={display_name=>change({display_name})} error={errors.display_name}/>
    <fieldset className="bi-industries">
      <legend>Industry</legend>
      <div className="bi-options">
        {Object.entries(industries).map(([id,{title}])=>{
          const Icon = industryIcons[id]
          const active = draft.industry === id
          return <label key={id} className="bi-choice">
            <input type="radio" name="industry" required value={id} checked={active}
              aria-invalid={Boolean(errors.industry)} aria-describedby={errors.industry ? 'industry-error' : undefined}
              onChange={()=>change({industry:id})}/>
            <Icon aria-hidden="true" strokeWidth={1.6} size={23}/>
            <span>{title}</span>
            <i aria-hidden="true">{active && <Check size={12} strokeWidth={3}/>}</i>
          </label>
        })}
      </div>
      {errors.industry && <div id="industry-error" className="bi-error" role="alert">{errors.industry}</div>}
      {original && original !== draft.industry && <p className="bi-hint">Saving a different industry replaces the previous industry details and assets. Switch back before saving to restore them.</p>}
    </fieldset>
    <Field label="Description" optional value={draft.description} rows={2}
      placeholder="Briefly describe what your organization does" onChange={description=>change({description})}/>
  </>
}

function Repeater({items, onChange, children, label, add}) {
  return <section className="bi-repeat">
    <h2>{label}</h2>
    {items.map((item,index)=>{
      const set = (key,value)=>onChange(items.map((row,i)=>i===index ? {...row,[key]:value} : row))
      return <div className="bi-item" key={item.asset_id || index}>
        <div className="bi-item-body">{children(item, index, set)}</div>
        <button className="bi-remove" type="button" aria-label={'Remove '+label.toLowerCase()+' entry '+(index+1)}
          onClick={()=>onChange(items.filter((_,i)=>index!==i))}><Trash2 size={17}/></button>
      </div>
    })}
    {items.length < 50 && <button type="button" className="bi-link" onClick={()=>onChange([...items,{}])}>
      <Plus size={17}/> {add}
    </button>}
  </section>
}

function Regions({draft, change, errors}) {
  return <>
    <Field label={industries[draft.industry].region} rows={3} maxLength={7260} placeholder="One country, territory or region per line"
      value={draft.regions} onChange={regions=>change({regions})} error={errors.regions}/>
    <Repeater label="Operational locations" add="Add location" items={draft.locations} onChange={locations=>change({locations})}>
      {(row,i,set)=><div className="bi-location">
        <Field label="Location" placeholder="Site or area name" value={row.label} onChange={v=>set('label',v)}/>
        <Field label="Latitude" inputMode="decimal" maxLength={22} placeholder="−90 to 90" value={row.latitude}
          error={errors['latitude'+i]} onChange={v=>set('latitude',v)}/>
        <Field label="Longitude" inputMode="decimal" maxLength={22} placeholder="−180 to 180" value={row.longitude}
          error={errors['longitude'+i]} onChange={v=>set('longitude',v)}/>
      </div>}
    </Repeater>
    <p className="bi-hint">A broad area is enough. Only add both coordinates in decimal degrees if appropriate.</p>
  </>
}

function IndustryDetails({draft, change, errors}) {
  const {industry} = draft
  const {fields, asset} = industries[industry]
  const group = detailsOf(draft)
  const update = patch=>change({byIndustry:{...draft.byIndustry,[industry]:{...group,...patch}}})
  const satellite = industry === 'satellite_operations'
  return <>
    <div className="bi-specific">
      {fields.map(([key,label,hint])=><Field key={key} label={label} value={group.inputs[key]}
        {...(hint === 'dependency' ? {options:reliance} : {rows:2,placeholder:hint})}
        onChange={value=>update({inputs:{...group.inputs,[key]:value}})}/>)}
    </div>
    <Repeater label={satellite ? 'Satellites' : 'Assets'} add={'Add '+asset.toLowerCase()}
      items={group.assets} onChange={assets=>update({assets})}>
      {(row,i,set)=><>
        <Field label={asset+' name or identifier'} value={row.name} onChange={v=>set('name',v)} error={errors['asset'+i]}/>
        {satellite && <>
          <Field label="Orbit category" options={orbits} value={row.orbit_category} onChange={v=>set('orbit_category',v)}/>
          <Field label="Orbital parameters" rows={2} placeholder="Include units and the reference date if known"
            value={row.orbital_parameters} onChange={v=>set('orbital_parameters',v)}/>
          <Field label="Radiation sensitivity" rows={2} value={row.radiation_sensitivity} onChange={v=>set('radiation_sensitivity',v)}/>
        </>}
        <Field label="Asset notes" rows={2} value={row.notes} onChange={v=>set('notes',v)}/>
      </>}
    </Repeater>
  </>
}

export function StepFields(props) {
  const {step,draft,change} = props
  if (step === 0) return <Organization {...props}/>
  if (step === 1) return <Regions {...props}/>
  if (step === 2) return <IndustryDetails {...props}/>
  return <div className="bi-operations">
    {operations.map(([key,label,hint])=><Field key={key} label={label} rows={3} placeholder={hint}
      value={draft[key]} onChange={value=>change({[key]:value})}/>)}
  </div>
}
