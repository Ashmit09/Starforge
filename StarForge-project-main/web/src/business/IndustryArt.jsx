// Decorative line drawings shared by the industry picker and impact summary.
function Radio() {
  return <>
    <path d="M84 196 104 68 124 196M100 95h8l-12 24h16l-20 27h24l-28 27h32L84 196M120 173l-28-27 20-27-12-24M116 146l-20-27 12-24M88 173l28-27M88 173l36 23"/>
    <path d="M104 68V43M95 86h18m-23 46h28M85 161h38" strokeWidth="2.5"/>
    <circle cx="104" cy="43" r="4" fill="currentColor"/>
    {[16,30,44,58].map(r=><path key={r} opacity={1-r/85}
      d={`M${104-r*.7} ${43-r*.7}a${r} ${r} 0 0 0 0 ${r*1.4}M${104+r*.7} ${43-r*.7}a${r} ${r} 0 0 1 0 ${r*1.4}`}/>)}
  </>
}

function Aircraft() {
  return <g transform="translate(100 100) rotate(34)">
    {[-1,1].map(k=><g key={k} transform={`scale(${k} 1)`}>
      <path d="M0-94Q7-91 8-74L8-33 86 19 87 26 55 17 8 6 6 53 29 73 29 78 4 72 0 88"/>
      <path d="M8-26 80 22M8 0 53 14M8-69 7-34M8 6 3 31M5 58 23 74M0 45V87M0-80 6-77"/>
      <path d="M27-20v-8q4-4 9 0v14M27-26h9M27 11v5l8 2V13M51 1v10M63 8v8"/>
      <path strokeDasharray="2 3" strokeWidth="2" d="M4-63V-31M4 8V40"/>
    </g>)}
  </g>
}

function Orbiter() {
  return <g transform="translate(100 100) rotate(-30)">
    <path d="M-19-23h38v46h-38zM-19-15h38M-19 16h38M-19-9 19 10M-19 10 19-9M-26-47Q0-3 26-47ZM-26-47 0-69 26-47M0-69v21M-7 23v10H7V23M-7 33l-7 11h28L7 33"/>
    <circle cy="-69" r="3" fill="currentColor"/>
    {[-1,1].map(k=><g key={k} transform={`scale(${k} 1)`}>
      <path d="M19-2h12v4H19M31-23h65v46H31zM31 0h65"/>
      {[44,57,70,83].map(x=><path key={x} d={`M${x}-23v46`}/>)}
      <path d="M31-12h65M31 12h65" opacity=".55"/>
    </g>)}
    {[22,34,46].map(r=><path key={r} opacity=".6" d={`M-${r} ${r+34}q${r} ${r*.6} ${r*2} 0`}/>)}
  </g>
}

function Grid() {
  return <>
    <path d="M60 197 88 115 92 47 100 14 108 47 112 115 140 197M92 47l16 33H92l16-33M92 80l20 35H88l20-35M88 115l36 34H76l36-34M76 149l64 48M60 197l64-48"/>
    {[48,81,114].map((y,i)=><g key={y} transform={`translate(100 ${y})`}>
      <path d="M-51 0H51L10-12h-20zM-36-4l8 4 7-9L-10 0 0-12 10 0l11-9 7 9 8-4"/>
      {[-48,48].map(x=><g key={x} transform={`translate(${x} 0)`}>
        <path d="M0 0v15" strokeWidth="4" strokeDasharray="2 1"/>
        <path opacity=".6" d={`M0 15q${x} ${22-i*5} ${2*x} 8`}/>
      </g>)}
    </g>)}
  </>
}

const drawings = {telecommunications:Radio,aviation:Aircraft,satellite_operations:Orbiter,power_infrastructure:Grid}

export default function IndustryArt({industry}) {
  const Drawing=drawings[industry]
  return <svg className="bd-art" viewBox="0 0 200 200" stroke="currentColor" fill="none" aria-hidden="true">
    <g opacity=".34" strokeWidth=".8">
      <circle cx="100" cy="100" r="88"/>
      <circle cx="100" cy="100" r="81" strokeDasharray="2 5"/>
      <path d="M0 100H200M100 0V200M8 14h12m-6-6v12M180 14h12m-6-6v12M8 186h12m-6-6v12M180 186h12m-6-6v12"/>
    </g>
    <g strokeWidth="1.5" strokeLinejoin="round"><Drawing/></g>
  </svg>
}
