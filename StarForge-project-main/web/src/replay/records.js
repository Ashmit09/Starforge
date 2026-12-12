import {useEffect,useState} from 'react'
import {getJSON} from '../api.js'
import {prepare} from './archive.js'

const cache=new Map()
export function loadRecord(id) {
  if (!cache.has(id)) {
    const request=getJSON('/api/replay/'+encodeURIComponent(id),AbortSignal.timeout(30000))
      .then(data=>{
        if (data.id!==id) throw Error('Mismatched record')
        return prepare(data)
      }).catch(()=>{cache.delete(id); return null})
    cache.set(id,request)
  }
  return cache.get(id)
}


// The journey can display the replay selector and the comparison at once.
let indexRequest
export function useReplayIndex() {
  const [data,setData]=useState()
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    let active=true
    indexRequest ??= getJSON('/api/replay',AbortSignal.timeout(30000))
      .then(list=>{
        if (!Array.isArray(list?.events)) throw Error('Archive index unavailable')
        return list
      }).catch(()=>{indexRequest=undefined; return null})
    indexRequest.then(list=>{if(active)setData(list)})
    return ()=>{active=false}
  },[attempt])
  return {data,error:data===null,reload:()=>{setData(undefined);retry(n=>n+1)}}
}
