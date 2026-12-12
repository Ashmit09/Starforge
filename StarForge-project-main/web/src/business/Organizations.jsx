import {useEffect, useRef, useState} from 'react'
import {ArrowLeft, ArrowRight, Check, CircleCheck, LockKeyhole, Pencil, Plus} from 'lucide-react'
import {utc} from '../api'
import {loadProfiles, rememberOrganization, saveProfile, selectedOrganization} from './client'
import {draftOf, industries, steps, toProfile, validateStep} from './profile'
import {IndustryIcon, StepFields} from './Fields'
import ProfileSummary from './ProfileSummary'
import Demo from './Demo'
import Dashboard, {Welcome} from './Dashboard'
import './profiles.css'

const hints = [
  'Choose the industry that best describes your operations.',
  'Where does your organization operate? All location details are optional.',
  'Select the systems you rely on and add any relevant assets. Skip anything you don’t know.',
  'Describe your priorities in your own words. All fields are optional.',
  'Check your information before saving. You can update it at any time from this browser.',
]
const last = steps.length - 1

function Privacy() {
  return <div className="bi-privacy">
    <LockKeyhole size={16} aria-hidden="true"/>
    <p>Anyone using this browser profile can view saved details. Access ends if the cookie is cleared or expires after one year.</p>
  </div>
}

function Rail({children}) {
  return <aside className="bi-rail">
    <div className="bi-rail-content">{children}</div>
    <div className="bi-horizon" aria-hidden="true">
      <svg viewBox="0 0 360 190" fill="none">
        <path d="M-20 164 Q100 -20 390 103M-10 62 Q160 165 390 24" stroke="#85c7ef" strokeOpacity=".37"/>
        <circle cx="273" cy="78.4" r="9" fill="#ff954e" opacity=".17"/>
        <circle cx="273" cy="78.4" r="3" fill="#ffb071"/>
      </svg>
    </div>
  </aside>
}

function Editor({record, cancel, saved, reload}) {
  const [draft, setDraft] = useState(()=>draftOf(record?.profile))
  const [step, setStep] = useState(0)
  const [reached, setReached] = useState(0)
  const [errors, setErrors] = useState({})
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState(null)
  const heading = useRef(null)

  function change(patch) {
    const next = {...draft,...patch}
    setDraft(next)
    if (Object.keys(errors).length) setErrors(validateStep(next, step))
    setFailure(null)
  }

  function visit(target) {
    setFailure(null)
    setErrors({})
    if (target > step) {
      for (let i=step; i<target; i++) {
        const issues = validateStep(draft, i)
        if (Object.keys(issues).length) {
          setStep(i)
          setErrors(issues)
          requestAnimationFrame(()=>document.querySelector('.bi-form [aria-invalid="true"]')?.focus())
          return
        }
      }
    }
    setReached(prev=>Math.max(prev,target))
    setStep(target)
    heading.current?.focus({preventScroll:true})
    window.scrollTo(0,0)
  }

  async function submit(event) {
    event.preventDefault()
    if (pending) return
    if (step !== last) return visit(reached === last ? last : step+1)
    setPending(true)
    setFailure(null)
    try {
      const result = await saveProfile(toProfile(draft), record)
      saved(result)
    } catch (error) {
      setFailure(error)
      setPending(false)
    }
  }

  const titles = ['Organization details',steps[1],industries[draft.industry]?.title,steps[3],'Review your profile']
  return <div className="bi-shell">
    <Rail>
      <p className="bi-kicker">{record ? 'Edit profile' : 'New organization'}</p>
      <ol className="bi-progress" aria-label="Profile setup">
        {steps.map((name,i)=><li key={name}>
          <button type="button" disabled={(!record && i>reached) || pending} onClick={()=>visit(i)}
            aria-current={step===i?'step':undefined} className={i<step?'bi-done':''}>
            <span>{i<step ? <Check size={16} aria-hidden="true"/> : i+1}</span>
            <b>{name}</b>
          </button>
        </li>)}
      </ol>
    </Rail>
    <form className="bi-form" noValidate onSubmit={submit} aria-busy={pending}>
      <div className="bi-titlebar">
        <span className="bi-kicker">Step 0{step+1} / 05</span>
        {cancel && <button type="button" className="bi-subtle" disabled={pending} onClick={cancel}>Cancel</button>}
      </div>
      <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1>
      <p className="bi-intro">{hints[step]}</p>
      <fieldset disabled={pending} className="bi-body">
        {step === last ? <ProfileSummary profile={toProfile(draft)} edit={visit}/> :
          <StepFields step={step} draft={draft} change={change} errors={errors} original={record?.profile.industry}/>}
      </fieldset>
      {failure && <div role="alert" className="bi-failure">
        {failure.message}
        {failure.status===409 && <button type="button" className="bi-link" onClick={reload}>Discard draft and reload profiles</button>}
      </div>}
      <div className="bi-actions">
        {step===0 ? <Privacy/> :
          <button className="bi-back" type="button" disabled={pending} onClick={()=>visit(step-1)}><ArrowLeft size={17}/>Back</button>}
        <button className="bi-primary" disabled={pending} type="submit">
          {pending ? 'Saving…' : step===last ? (record ? 'Save changes' : 'Save profile') :
            reached===last ? 'Return to review' : step===last-1 ? 'Review profile' : 'Continue'}
          {step!==last && <ArrowRight size={18}/>}
        </button>
      </div>
    </form>
  </div>
}

function Profile({record, organizations, select, create, edit, back}) {
  const {profile, updated_at, revision} = record
  return <div className="bi-shell">
    <Rail>
      <p className="bi-kicker">Organizations</p>
      <div className="bi-profile-mark"><IndustryIcon industry={profile.industry} size={30}/></div>
      {organizations.length>1 ?
        <select className="bi-switch" aria-label="Select organization" value={record.organization_id} onChange={e=>select(e.target.value)}>
          {organizations.map(item=><option key={item.organization_id} value={item.organization_id}>{item.display_name}</option>)}
        </select> : <h2 className="bi-name">{profile.display_name}</h2>}
      <p className="bi-hint">{industries[profile.industry].title}</p>
      <button type="button" className="bi-link bi-create" onClick={create}><Plus size={17}/>New organization</button>
    </Rail>
    <div className="bi-form">
      <button className="bi-link" style={{alignSelf:'flex-start',marginBottom:24}} onClick={back}><ArrowLeft size={16}/>Back to dashboard</button>
      <div className="bi-titlebar">
        <h1>Organization profile</h1>
        <button type="button" className="bi-primary" onClick={edit}><Pencil size={15}/>Edit profile</button>
      </div>
      <p className="bi-intro">Updated {utc(updated_at)} · Revision {revision}</p>
      <ProfileSummary profile={profile}/>
      <Privacy/>
    </div>
  </div>
}

export default function Organizations({now, mode:feed}) {
  const [selection, setSelection] = useState(()=>({id:selectedOrganization()}))
  const [data, setData] = useState(null)
  const [scenario,setScenario]=useState(null)
  const [mode, setMode] = useState(null)
  const [failure, setFailure] = useState(null)
  const [confirmation, setConfirmation] = useState('')

  useEffect(()=>{
    const request = new AbortController()
    loadProfiles(selection.id, AbortSignal.any([request.signal, AbortSignal.timeout(15000)])).then(payload=>{
      if (request.signal.aborted) return
      rememberOrganization(payload.record?.organization_id)
      setData(payload)
      setMode(payload.record ? 'view' : 'welcome')
    }).catch(error=>{if (!request.signal.aborted) setFailure(error.message)})
    return ()=>request.abort()
  },[selection])

  function select(id) {
    setData(null)
    setConfirmation('')
    setFailure(null)
    setSelection({id})
  }
  function open(next) {
    setMode(next)
    setConfirmation('')
    window.scrollTo(0,0)
  }
  function saved(record) {
    const {organization_id, revision, updated_at, profile} = record
    rememberOrganization(organization_id)
    const item = {organization_id,revision,updated_at,display_name:profile.display_name,industry:profile.industry}
    setData({record,organizations:[item,...data.organizations.filter(o=>o.organization_id!==organization_id)]})
    open('view')
    setConfirmation(mode==='new' ? 'Organization profile saved' : 'Changes saved')
  }

  if (failure) return <div className="bi-message" role="alert">
    <h1>Organization profiles</h1><p>{failure}</p>
    <button type="button" className="bi-primary" onClick={()=>select(selection.id)}>Try again</button>
  </div>
  if (!data) return <p role="status" className="bi-message">Loading organization profiles…</p>
  if (mode==='demo') return <Demo initial={scenario} exit={()=>open(data.record?'view':'welcome')}/>
  const actions = {select, explore:industry=>{setScenario(industry??null);open('demo')}, edit:()=>open('edit'), create:()=>open('new')}
  if (mode==='welcome') return <Welcome explore={actions.explore} now={now} feed={feed} create={actions.create}/>
  if (mode==='profile') return <Profile {...data} {...actions} back={()=>open('view')}/>
  if (mode==='view') return <>
    {confirmation && <div className="bi-saved" role="status"><CircleCheck size={18}/>{confirmation}</div>}
    <Dashboard key={data.record.organization_id} {...data} {...actions} now={now} feed={feed} view={()=>open('profile')}/>
  </>
  return <Editor record={mode==='edit' ? data.record : null} saved={saved}
    cancel={()=>open(data.record ? 'view' : 'welcome')} reload={()=>select(data.record?.organization_id)}/>
}
