import {
  Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  TextureLoader, Vector3, WebGLRenderer, RepeatWrapping,
} from 'three'
import {vector} from './daylight'

// Orthographic ray/sphere intersection. Light and selected point use the
// same geographic coordinate system as the timeline, independent of the camera.
const fragmentShader = `
  varying vec2 screen;
  uniform sampler2D earth;
  uniform vec3 sun, site;
  uniform vec2 viewAngles;
  uniform float zoom;
  const float PI = 3.14159265;
  void main(){
    vec2 p=screen/(.814*zoom);
    float r=length(p);
    float a=viewAngles.x, b=viewAngles.y;
    vec3 east=vec3(cos(a),0.,-sin(a));
    vec3 forward=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b));
    vec3 north=cross(forward,east);
    float z=sqrt(max(0.,1.-dot(p,p)));
    vec3 n=normalize(east*p.x+north*p.y+forward*z);
    float d=dot(n,sun);
    float day=smoothstep(-.08,.16,d);
    vec3 sky=mix(vec3(.05,.35,.94),vec3(.28,.80,1.),day);
    if(r>1.){
      float edge=exp(-(r-1.)*27.);
      gl_FragColor=vec4(sky+edge*edge*.32,edge*.95);
      return;
    }
    vec2 uv=vec2(atan(n.x,n.z),asin(clamp(n.y,-1.,1.)))/vec2(2.*PI,PI)+.5;
    vec3 tex=texture2D(earth,uv).rgb;
    float land=smoothstep(-.12,.04,tex.g-tex.b);
    float lum=dot(tex,vec3(.28,.57,.15));
    vec3 ocean=vec3(.005,.035,.098)+tex*vec3(.17,.38,.71);
    vec3 terrain=vec3(.08,.18,.27)+lum*vec3(.72,.9,1.1)+tex*.24;
    vec3 surface=mix(ocean,terrain,land);
    vec3 color=surface*mix(vec3(.24,.38,.58),vec3(.89,.92,.86),day);
    color+=vec3(.012,.027,.05);
    color+=vec3(.98,.36,.07)*exp(-abs(d)*16.)*(.26+land*.47);
    vec2 grid=uv*vec2(24.,12.);
    vec2 f=abs(fract(grid-.5)-.5)/max(fwidth(grid),vec2(.0001));
    color+=vec3(.28,.53,.76)*(1.-smoothstep(.0,.8,min(f.x,f.y)))*.29;
    color+=sky*(.6*pow(1.-z,3.)+.58*pow(1.-z,10.));
    float dist=length(n-site)*zoom;
    float glow=exp(-dist*25.);
    color+=vec3(1.,.37,.05)*glow*1.4;
    gl_FragColor=vec4(color,1.);
  }`

export function createGlobe(canvas,updatePin,fail) {
  const context=canvas.getContext('webgl2',{alpha:true,antialias:false})
  if(!context)throw new Error('WebGL unavailable')
  const renderer=new WebGLRenderer({canvas,context,alpha:true})
  const scene=new Scene(), camera=new OrthographicCamera(-1,1,1,-1,0,2)
  const uniforms={
    earth:{value:null},viewAngles:{value:[0,0]},zoom:{value:1},
    sun:{value:new Vector3()},site:{value:new Vector3()},
  }
  const geometry=new PlaneGeometry(2,2)
  const material=new ShaderMaterial({uniforms,fragmentShader,transparent:true,
    vertexShader:'varying vec2 screen; void main(){screen=position.xy;gl_Position=vec4(screen,0.,1.);}'})
  scene.add(new Mesh(geometry,material))
  let disposed=false,ready=false,frame=0,lon=0,lat=0,goalLon=0,goalLat=0,initialized=false
  let travel=0
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  function draw(){
    frame=0
    if(disposed || !ready)return
    const moving=Math.abs(goalLon-lon)+Math.abs(goalLat-lat)>.001 && !reduced.matches
    lon=moving?lon+(goalLon-lon)*.14:goalLon
    lat=moving?lat+(goalLat-lat)*.14:goalLat
    uniforms.viewAngles.value=[lon,lat]
    const {x,y,z}=uniforms.site.value
    const east=x*Math.cos(lon)-z*Math.sin(lon)
    const front=x*Math.sin(lon)+z*Math.cos(lon)
    const north=y*Math.cos(lat)-front*Math.sin(lat)
    const k=40.7*uniforms.zoom.value
    updatePin(50+k*east,50-k*north,y*Math.sin(lat)+front*Math.cos(lat)>0)
    renderer.render(scene,camera)
    if(moving)schedule()
  }
  function schedule(){if(!frame && !disposed)frame=requestAnimationFrame(draw)}
  const texture=new TextureLoader().load('/earth-texture.webp',()=>{
    if(disposed)return
    ready=true
    schedule()
  },undefined,()=>{if(!disposed)fail()})
  texture.wrapS=RepeatWrapping
  uniforms.earth.value=texture
  const resize=new ResizeObserver(()=>{
    const size=Math.min(1280,Math.ceil(canvas.clientWidth*Math.min(devicePixelRatio,2)))
    if(size){renderer.setSize(size,size,false);schedule()}
  })
  resize.observe(canvas)
  canvas.addEventListener('webglcontextlost',fail)
  return {
    update(site,sun,zoom,focus){
      uniforms.sun.value.fromArray(sun)
      uniforms.site.value.fromArray(vector(site))
      uniforms.zoom.value=zoom
      if(focus || !initialized){
        const angle=site.longitude*Math.PI/180
        goalLon=lon+Math.atan2(Math.sin(angle-lon),Math.cos(angle-lon))
        goalLat=Math.max(-Math.PI/2,site.latitude*Math.PI/180-.12)
        if(!initialized){lon=goalLon;lat=goalLat;initialized=true}
      }
      schedule()
    },
    orbit(progress){
      if(progress===travel)return
      goalLon+=(progress-travel)*Math.PI*1.65
      travel=progress
      schedule()
    },
    drag(x,y){
      lon-=x*3/uniforms.zoom.value
      lat=Math.min(Math.PI/2,Math.max(-Math.PI/2,lat+y*3/uniforms.zoom.value))
      goalLon=lon;goalLat=lat
      schedule()
    },
    dispose(){
      disposed=true
      cancelAnimationFrame(frame)
      resize.disconnect()
      canvas.removeEventListener('webglcontextlost',fail)
      texture.dispose();geometry.dispose();material.dispose();renderer.dispose()
    },
  }
}
