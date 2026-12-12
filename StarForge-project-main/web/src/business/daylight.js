// Match heliosentry/business/exposure.py. All angles are geographic degrees.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
const rad = Math.PI/180
export const stepMs = 600000
export const steps = 144

export function solarPosition(time) {
  const year = new Date(time).getUTCFullYear()
  const start = Date.UTC(year,0,1)
  const days = (time-start)/86400000
  const g = 2*Math.PI*(days-.5)/((Date.UTC(year+1,0,1)-start)/86400000)
  const {cos,sin} = Math
  const eq = 229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
  const dec = .006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g)
  return {latitude:dec/rad,longitude:180-360*(days%1)-eq/4}
}

export function vector({latitude,longitude}) {
  const lat=latitude*rad, lon=longitude*rad
  return [Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon)]
}

export function samples(site,start) {
  const [x,y,z]=vector(site)
  return Array.from({length:steps+1},(_,i)=>{
    const time=start+i*stepMs
    const sun=vector(solarPosition(time))
    const altitude=Math.asin(Math.max(-1,Math.min(1,x*sun[0]+y*sun[1]+z*sun[2])))/rad
    return {time,sun,altitude,light:Math.abs(altitude)<=1?'Near horizon':altitude>0?'Sunlit':'Night'}
  })
}
