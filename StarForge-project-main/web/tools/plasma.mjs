// Deterministic 3-D domain-warped noise for the illustrative photosphere.
// Run node web/tools/plasma.mjs to regenerate the texture and CPU poster.
import { deflateSync } from 'node:zlib'
import {writeFileSync} from 'node:fs'
let seed=8172
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const grid=Float32Array.from({length:1<<18},()=>random()-.5)
function noise(x,y,z){
 const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z)
 let a=x-X,b=y-Y,c=z-Z
 a*=a*(3-2*a); b*=b*(3-2*b); c*=c*(3-2*c)
 const i=X+Y*359+Z*9721,m=grid.length-1
 return (1-c)*((1-b)*((1-a)*grid[i&m]+a*grid[i+1&m])+b*((1-a)*grid[i+359&m]+a*grid[i+360&m]))+
 c*((1-b)*((1-a)*grid[i+9721&m]+a*grid[i+9722&m])+b*((1-a)*grid[i+10080&m]+a*grid[i+10081&m]))
}
function fb(x,y,z,n){
 let h=0,k=1
 for(let i=0;i<n;i++){h+=noise(x,y,z)*k;k*=.62;const t=x;x=y*2.08+4;y=-z*2.08;z=t*2.08+7}
 return h
}
function plasma(x,y,z){
 let a=fb(x*4,y*4,z*4,6),b=fb(z*5,x*5,y*5,6)
 let p=10*x+a*1.7,q=10*y+b*1.7,r=10*z+.8*(b-a)
 let u=fb(p,q,r,6),v=fb(r,p,q,6)
 let w=fb(p*3+u*2,q*3+v*2,r*3+u,5)
 const ridge=Math.pow(1-Math.min(1,Math.abs(w)),6)
 let heat=.40+.33*a+.32*u+.22*w+.23*ridge+.14*fb(x*140,y*140,z*140,3)
 heat+=Math.max(0,Math.abs(b)-.34)*(.65+ridge)
 return heat
}
function uint(v){let b=Buffer.alloc(4);b.writeUInt32BE(v>>>0);return b}
function chunk(key,data){
 const raw=Buffer.concat([Buffer.from(key),data]);let crc=-1
 for(const x of raw){crc^=x;for(let j=0;j<8;j++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1}
 return Buffer.concat([uint(data.length),raw,uint(~crc)])
}
function png(name,w,h,channels,sample){
 const raw=Buffer.alloc((channels*w+1)*h)
 let offset=0
 for(let y=0;y<h;y++){
  offset++
  for(let x=0;x<w;x++){
   const color=sample((x+.5)/w,(y+.5)/h)
   for(let i=0;i<channels;i++)raw[offset++]=Math.round(Math.max(0,Math.min(1,color[i]))*255)
  }
 }
 writeFileSync(new URL('../public/'+name+'.png',import.meta.url),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(w),uint(h),Buffer.from([8,channels===1?0:6,0,0,0])])),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))
}
png('plasma',2048,1024,1,(u,v)=>{
 const t=(u-.5)*Math.PI*2,f=(.5-v)*Math.PI
 return [plasma(Math.sin(t)*Math.cos(f),Math.sin(f),Math.cos(t)*Math.cos(f))*.72+.06]
})
png('sol',960,960,4,(u,v)=>{
 const x=2*u-1,y=1-2*v,z=Math.sqrt(Math.max(0,1-x*x-y*y))
 if(!z)return [0,0,0,0]
 const h=Math.max(0,plasma(x,y,z)*(.86+.23*x+.24*y)+.27*Math.pow(1-z,3)+.4*Math.pow(1-z,18))
 return [h*1.6+.14,.48*h*h+.20*h,.24*h**4+.02*h,1]
})
