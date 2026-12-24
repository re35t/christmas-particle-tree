import React,{useLayoutEffect,useRef} from 'react'

// Render distant ridges once per resize, separate from the moving particles.
export default function Horizon(){
 const ref=useRef()
 useLayoutEffect(()=>{
 function paint(){
 const canvas=ref.current
 const w=canvas.width=innerWidth*1.5,h=canvas.height=innerHeight*1.5
 const ctx=canvas.getContext('2d')
 let seed=1703
 const random=()=> (seed=seed*16807%2147483647)/2147483647
 for(let i=0;i<950;i++){
   const x=random()*w,y=random()*h*.73,r=.5+random()**9*2
   ctx.fillStyle='rgba(248,220,193,'+random()*.62+')'
   ctx.fillRect(x,y,r,r)
   if(r>2.35){ctx.fillRect(x+r/2,y-r*2,1,r*5);ctx.fillRect(x-r*2,y+r/2,r*5,1)}
 }
 const pine=(x,y,size)=>{
 ctx.beginPath();ctx.moveTo(x,y-size)
 for(const side of [1,-1]){
   ctx.moveTo(x,y-size)
   for(let i=1;i<16;i++){
    const span=side*size*(i+2)*(.006+.007*random())
    ctx.lineTo(x+span,y-size+i*size/16)
    ctx.lineTo(x+span*.46,y-size+(i-.6)*size/16)
   }
   ctx.lineTo(x,y+2)
 }
 ctx.fill()
 }
 for(let layer=0;layer<4;layer++){
 const gradient=ctx.createLinearGradient(0,.58*h,0,h*.94)
 gradient.addColorStop(0,['#645780','#443e66','#1a2042','#090e23'][layer])
 gradient.addColorStop(1,'#070a18')
 ctx.fillStyle=gradient
 let noise=0
 for(let x=0;x<w;x++){
  const u=x/w,edge=Math.pow(Math.abs(u*2-1),2)
  noise=noise*.966+random()*2-1
  const y=h*(.735+.046*layer-edge*(.14+.037*Math.sin(20*u+layer*3)+.024*Math.sin(56*u+layer)))+noise
  ctx.fillRect(x,y,1,h-y)
  if(layer>=2&&random()<.35) pine(x,y+3,h*(.008+edge*(layer===3?.16:.054))*(.26+random()**3))
 }
 }
 }
 paint();window.addEventListener('resize',paint)
 return ()=>window.removeEventListener('resize',paint)
 },[])
 return <canvas ref={ref} className="horizon" aria-hidden/>
}
