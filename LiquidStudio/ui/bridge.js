// 16 header floats, 65² height/aeration/velocity texels, 41 cross-sections
// per stream and five floats per Lagrangian marker (including gas).
const MAP_END=16+65*65*4, POINTS=MAP_END+41*8
const liveSolver=/*WASM_SOURCE*/'',workerSource=/*SOLVER_WORKER*/''
class FlipDriver {
 constructor(studio){
  this.studio=studio;this.epoch=0
  this.param=new Float32Array(160);this.jobs=[];this.ticks=0
  this.elapsed=0;this.busy=false;this.frames=0;this.lastSample=0;this.fps=0
  this.pressureWindows=0;this.cost=0;this.fine=1;this.slow=0
  try{
   const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
   try{this.worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
   const binary=Uint8Array.fromBase64?Uint8Array.fromBase64(liveSolver):Uint8Array.from(atob(liveSolver),c=>c.charCodeAt(0))
   this.worker.onerror=e=>{e.preventDefault();this.fallback(e.message)}
   this.worker.onmessage=e=>this.receive(e.data)
   this.worker.postMessage({binary},[binary.buffer])
  }catch(e){this.fallback(e.message)}
 }
 fallback(reason){
  this.failed=true;this.worker?.terminate()
  if(this.studio.rig)this.studio.restoreGraphics()
  console.warn('三维求解器不可用，启用表面波预览',reason)
  if(this.field){this.field.flip=null;this.field.markers=null;this.field.parents=null}
  this.view(false);this.badge()
 }
 switchScene(f){
  this.epoch++;this.field=f;this.fps=0;this.jobs=[];this.elapsed=0
  this.first=true;this.ticks=0;this.cost=0;this.hz=0;this.lastSample=0
  f.driver=this;f.markers=null;f.parents=null;f.revision=0;f.flip=null
  if(f.i===7)for(const drop of f.spray)if(drop.big)this.interact(drop.x,drop.z,drop.r,0,0)
  this.badge();this.dispatch()
 }
 view(on){
  this.studio.particles=on&&!this.failed&&this.studio.gpu
  const btn=$('#particles')
  btn.setAttribute('aria-pressed',String(this.studio.particles))
  btn.querySelector('span').textContent=this.studio.particles?'返回液面':'查看粒子'
  $('#meter').hidden=!this.studio.particles
  $('#tip').classList.add('away')
  this.studio.dirty=true;if(this.field)this.studio.hint();this.badge()
 }
 badge(){
  if(scene===9)return beachBadge(this.studio)
  const f=this.field,b=$('#quality'),btn=$('#particles'),d=f?.markers
  $('#phases').hidden=!this.studio.particles||!this.studio.rig||!f?.parents?.length
  if(!f?.census)for(let j=1;j<4;j++)$('#phase'+j).textContent='–'
  const expose=$('#expose')
  expose.hidden=!this.studio.rig||this.studio.particles||this.failed
  if(!expose.hidden){
   expose.querySelector('span').textContent=playing?'定格精算':'恢复流动'
   expose.title=playing?'暂停模拟并累积光线采样（空格）':'继续模拟（空格）'
   on(expose,!playing)
  }
  btn.hidden=!d||!this.studio.gpu||this.failed
  b.classList.toggle('limited',!!this.failed||!this.studio.gpu)
  if(this.failed||!this.studio.gpu){
   b.textContent=this.studio.gpu?'表面波预览':'软件预览'
   b.title='当前为简化显示，完整效果需要 WebGL 2、WebAssembly 和 Worker。'
  }else if(!d)b.textContent='三维求解初始化'
  else{
   const label=this.fps&&playing?' · '+this.fps+' FPS':playing?'':' · 暂停'
   const rig=this.studio.rig
   const enhanced=rig&&f.parents?.length
   const state=enhanced&&!playing&&!this.studio.particles?' · '+(rig.count>=48?'48 spp':rig.count+' / 48'):label
   b.textContent=this.studio.loadingGPU?'WebGPU 准备中':(rig?'WebGPU':'WebGL')+state
   const number=enhanced?d[1]*rig.factor:d[1]
   const txt='液体 '+number.toLocaleString('en-US')+'　气泡 '+d[2]+'　'+(playing&&this.hz||'–')+' 步/秒'
   b.title='C++ · WebAssembly　'+txt+'　单步 '+this.cost.toFixed(1)+' ms　压力迭代 '+d[7]+' 次'
   if(enhanced)b.title+='　WebGPU 细化 '+rig.factor+'×　细网格压力迭代 '+rig.iterations+' 次'
   $('#meter').textContent=txt
  }
 }
 interact(x,z,drop,strength,radius){
  if(this.failed)return
  if(this.jobs.length>=20)this.jobs.shift()
  this.jobs.push([x,z,drop,strength,radius,0])
 }
 receive(m){
  if(m.error)return this.fallback(m.error)
  if(m.ready)this.ready=true
  else{
   this.busy=false
   if(m.epoch===this.epoch){
    const f=this.field,d=m.data
    this.spare=f.markers?.buffer
    f.markers=d;f.parents=m.parents;f.revision++
    if(!f.flip)f.flip=d.slice(0,POINTS)
    this.ticks=d[0]
    this.cost=this.cost ? .86*this.cost+.14*m.cost : m.cost
    if(this.cost>16)this.slow=min(20,this.slow+1)
    else if(this.cost<10)this.slow=max(0,this.slow-1)
    if(this.slow>=12)this.fine=0
    if(!this.slow)this.fine=1
    if(m.reset){this.lastSample=0;this.elapsed=0;this.badge()}
    if(!playing||m.reset||this.studio.particles)this.studio.dirty=true
   }else this.spare=m.data.buffer
  }
  this.dispatch()
 }
 dispatch(){
  if(this.failed||!this.ready||this.busy||!this.field)return
  const f=this.field,p=f.p,q=this.param
  const steps=this.first?(f.band?46:f.river?10:f.i===7?2:19):min(3,Math.floor(this.elapsed))
  if(!steps)return
  if(!this.first)this.elapsed-=steps
  this.busy=true;this.first=false
  q.set([p.flow*.01,p.wide*.01,p.mu*.01,p.noise*.01,p.waves*.01,p.mist*.01,this.fine,
   ...f.nozzle,f.target?.[0]||0,f.target?.[1]||0,f.target?1:0,f.clock,f.m,f.phase])
  f.rocks.forEach((r,i)=>q.set(r,16+i*3))
  q[31]=this.jobs.length
  this.jobs.forEach((r,i)=>q.set(r,32+i*6))
  this.jobs.length=0
  const spare=this.spare;this.spare=null
  this.worker.postMessage({epoch:this.epoch,scene:f.i,param:q,steps,spare,refine:!!(this.studio.rig||this.studio.loadingGPU)},spare?[spare]:[])
 }
 frame(now,advanced){
  if(this.failed)return
  if(advanced){
   // At most one outstanding command. Never build up a queue of old gestures.
   this.elapsed=min(3.9,this.elapsed+advanced*36/60)
   this.dispatch()
   const f=this.field,src=f.markers,dst=f.flip
   if(src&&dst){
    const a=1-Math.pow(f.river?.71:.78,advanced)
    for(let i=16;i<POINTS;i++)dst[i]+=a*(src[i]-dst[i])
   }
  }
  if(!this.lastSample||now-this.lastSample>1800||!playing){
   this.lastSample=now;this.frames=0;this.previous=this.ticks;return
  }
  if(this.studio.dirty)this.frames++
  if(now-this.lastSample>850){
   this.fps=Math.round(this.frames*1000/(now-this.lastSample))
   this.hz=Math.round((this.ticks-this.previous)*1000/(now-this.lastSample))
   this.previous=this.ticks;this.frames=0;this.lastSample=now
   this.badge()
   // On slower devices reduce pixels before changing any simulation timing.
   const k=this.studio.resolution
   this.pressureWindows=this.fps<44?min(0,this.pressureWindows)-1:
    this.fps>=56&&k<1?max(0,this.pressureWindows)+1:0
   if(this.pressureWindows<=-2||this.pressureWindows>=5){
    this.studio.resolution=clamp(k+(this.pressureWindows<0?-.12:.06),.62,1)
    this.pressureWindows=0
   }
  }
 }
}
// Only filter particle residuals. The delayed ballistic solution and pointer
// travel remain independent of solver throughput and the rendering cadence.
function updateSections(f){
 if(!f.flip||f.river||f.i===7)return
 const grid=f.flip,sheet=f.i===3,l=f.band?1:0
 for(let side=0;side<=l;side++)for(let j=0;j<=64;j++){
  const s=j/64,base=MAP_END+164*side,shape=f.envelope(s,side)
  const a=40*(l?s:1-shape[1]/2.75)
  let x=0,z=0,rr=0,w=0
  for(let k=max(0,Math.floor(a)-3);k<=min(40,a+4);k++){
   const idx=base+4*k
   const b=max(0,1-((k-a)/3.6)**2)**3*min(1,grid[idx+3]/4)
   x+=b*grid[idx];z+=b*grid[idx+1];rr+=b*grid[idx+2];w+=b
  }
  // Shrink the estimate near a poorly populated or partially drained slice.
  const taper=l?1:(.11+.89*sin(Math.PI*s)**1.4)
  const trust=shape[3]>.005?min(1,w/2.24)*taper:0
  const d=max(.01,w),idx=(side*65+j)*3
  const bound=l?.26:sheet?.074:.084
  const gain=trust*(l?.61:sheet?.30:.46)
  const rx=clamp(x/d-shape[l],-bound,bound)*gain
  const rz=clamp(z/d-shape[2],-bound,bound)*gain
  const ratio=clamp(rr/d/max(.015,shape[3])-1,-.32,.38)*trust*(sheet?.09:.31)
  for(let k=idx;k<idx+3;k++){
   const v=k===idx?rx:k===idx+1?rz:ratio
   f.fast[k]+=.31*(v-f.fast[k])
   f.slow[k]+=.25*(f.fast[k]-f.slow[k])
  }
 }
}
function reconstruct(f,s,side,shape){
 if(!f.flip||!shape[3]||f.river||f.i===7)return shape
 const t=64*clamp(s,0,1),j=min(63,Math.floor(t)),k=3*(side*65+j),q=t-j,d=f.slow
 shape[f.band?1:0]+=d[k]+q*(d[k+3]-d[k])
 shape[2]+=d[k+1]+q*(d[k+4]-d[k+1])
 const r=1+d[k+2]+q*(d[k+5]-d[k+2])
 shape[3]*=r;shape[4]*=r
 return shape
}
