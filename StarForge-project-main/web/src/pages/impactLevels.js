// Reference thresholds only. The displayed observations come from /api/scales.
export const scaleGuide = 'https://www.spaceweather.gov/noaa-scales-explanation'
export const levels = ['Below threshold','Minor','Moderate','Strong','Severe','Extreme']

// Each entry pairs NOAA's intensity threshold with a plain-language example.
export const reference = {
  R: {
    measure:'Peak solar X-ray intensity',
    monitor:'Check NOAA’s GOES X-ray readings and which parts of the radio path are in daylight.',
    levels:[
      ['Below M1','The X-ray level is below the first radio blackout threshold. A weak signal can have other causes.'],
      ['M1','Some long-distance radio calls may fade or briefly cut out. Low-frequency navigation signals can weaken for short periods.'],
      ['M5','Some sunlit routes may lose radio contact for tens of minutes. Low-frequency navigation can become less reliable.'],
      ['X1','High-frequency radio contact can drop across a wide sunlit region for about an hour. Low-frequency navigation can also suffer.'],
      ['X10','Radio links could fail across most of the sunlit side for one to two hours. Some satellite positioning errors are possible.'],
      ['X20','High-frequency radio contact could be lost across the entire sunlit side for hours. Navigation errors could persist for hours too.'],
    ],
  },
  S: {
    measure:'Solar proton flux (≥10 MeV)',
    monitor:'NOAA counts energetic protons in proton flux units (pfu). Assessing exposure also requires location, shielding and time.',
    levels:[
      ['Below 10 pfu','The proton count is below the first solar radiation storm threshold. It does not measure anyone’s radiation dose.'],
      ['10 pfu','Radio links across the poles may weaken slightly. NOAA lists no expected biological effects at this level.'],
      ['100 pfu','Polar radio links can weaken and satellites may experience occasional electronic errors. High-altitude polar flights may need a radiation review.'],
      ['1,000 pfu','Particles can interfere with satellite cameras and electronics. Polar navigation and radio links may become less reliable.'],
      ['10,000 pfu','Polar radio blackouts and navigation errors are likely. Satellites can have trouble tracking stars to stay oriented.'],
      ['100,000 pfu','Spacewalks carry a high radiation hazard. Polar radio links could fail and particle strikes could impair satellite control.'],
    ],
  },
  G: {
    measure:'Planetary magnetic activity',
    monitor:'NOAA’s Kp index summarizes magnetic changes worldwide over three hours. Local magnetometers and operator reports add regional detail.',
    levels:[
      ['Kp below 5','Global magnetic activity is below storm level. Local magnetic conditions can still vary.'],
      ['Kp 5','Small grid fluctuations are possible. Satellites may need minor adjustments and auroras may be visible at high latitudes.'],
      ['Kp 6','High-latitude grids may see voltage alarms. Changes in atmospheric drag can make satellite orbits harder to predict.'],
      ['Kp 7','Grid operators may need to adjust voltage. Satellite navigation can become intermittent and low-orbit spacecraft may encounter more drag.'],
      ['Kp 8, including 9−','Voltage regulation can become difficult across wide areas. Satellite navigation may be less accurate for hours.'],
      ['Kp 9','Some grids could face major voltage problems or outages. Radio and satellite navigation disruptions could last for days.'],
    ],
  },
}
