const fs=require('fs'),path=require('path'),assert=require('assert/strict')
// Requires Playwright and a WebGPU-capable browser. Optional arguments
// choose an output prefix, the directory of the HTML, then scene IDs (0-8).
const [name='sample',root=path.resolve(__dirname,'../..'),...which]=process.argv.slice(2)
const {chromium}=require('playwright')
const url=require('node:url').pathToFileURL(path.resolve(root,'水流质感实验室.html')).href
if(fs.existsSync(name+'-all.json'))throw Error('请选择未使用的输出前缀')
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,args:['--enable-gpu','--disable-background-timer-throttling']})
 const p=await b.newPage({viewport:{width:1130,height:740}})
 try{
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.goto(url)
 await p.waitForFunction(()=>live.rig?.steps>3,undefined,{timeout:24000})
 await p.evaluate(async()=>{
  // Keep rendering through the real GPU. Move the same wasm reactor onto
  // the test thread to make the sequence independent of worker latency.
  window.requestAnimationFrame=()=>0
  const engine=live.engine
  engine.worker.terminate();engine.busy=false
  const stub=()=>8
  const mod=await WebAssembly.instantiate(Uint8Array.from(atob(liveSolver),x=>x.charCodeAt(0)),{wasi_snapshot_preview1:{fd_close:stub,fd_write:stub,fd_seek:stub}})
  const core=mod.instance.exports
  core._initialize()
  let prev=-1
  engine.worker={postMessage(m){
   new Float32Array(core.memory.buffer,core.inputs(),160).set(m.param)
   const reset=m.epoch!==prev
   if(reset){prev=m.epoch;core.init(m.scene)}
   const size=core.step(m.steps)
   const d=new Float32Array(core.memory.buffer,core.snapshot(),size).slice()
   const parents=new Float32Array(core.memory.buffer,core.parents(),d[1]*8).slice()
   engine.receive({epoch:m.epoch,data:d,parents,cost:5,reset})
  }}
  engine.ready=true;engine.busy=false
  live.canvas.width=640;live.canvas.height=360
 })
 const results=[]
 for(const i of (which.length?which.map(Number):[2,3,8,0,1,4,5,6,7])){
  const r=await p.evaluate(async i=>{
   let seed=311+i
   Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296)
   live.field=null;select(i)
   const eng=live.engine,rig=live.rig,f=live.field
   const can=live.canvas;can.width=640;can.height=360
   const cvs=document.createElement('canvas'),w=cvs.width=192,h=cvs.height=108
   const ctx=cvs.getContext('2d',{willReadFrequently:true})
   const c=f.camera(16/9)
   const seq=[],frames=[]
   let last=null,last2=null,t=0
   function step(){
    f.step();eng.frame(1000+(t++)*1000/60,1)
   }
   for(let k=0;k<60;k++){
    step();rig.draw(f,c,false)
    if(k%5===0)await rig.dev.queue.onSubmittedWorkDone()
   }
   if(eng.ticks<35||!f.parents?.length||!f.flip)throw Error("inactive FLIP "+eng.ticks)
   const initial=rig.steps
   const N=120
   const extended=[2,3,8,7].includes(i)
   for(let j=0;j<N+(extended?235:0);j++){
    if(j===N)f.p.flow=0
    step()
    const a=f.section(1),b=f.section(.72)
    const stat={x:a[0],z:a[2],r:a[3],mid:b[0],midY:b[1],midZ:b[2],pool:0,v:0,max:0,clip:0}
    rig.draw(f,c,false)
    // The active free surface is GPU-resident. Never report the dormant
    // fallback wave field as a measurement of the WebGPU surface.
    if(f.hydro){
     const dev=rig.dev,surf=rig.hydro.surf
     const buf=dev.createBuffer({size:surf.size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
     const enc=dev.createCommandEncoder()
     enc.copyBufferToBuffer(surf,0,buf,0,surf.size)
     dev.queue.submit([enc.finish()]);await buf.mapAsync(GPUMapMode.READ)
     const h=new Float32Array(buf.getMappedRange())
     for(let k=0;k<h.length;k+=4){
      const z=h[k];if(!Number.isFinite(z))throw Error('bad height')
      stat.pool+=z;stat.v+=z*z;stat.max=Math.max(Math.abs(z),stat.max)
      stat.clip+=Math.abs(z)>.17999?1:0
     }
     stat.pool/=h.length/4;stat.v=Math.sqrt(stat.v/(h.length/4))
     buf.unmap();buf.destroy()
    }
    if(j>=N+42&&j<N+205){seq.push(stat);continue}
    if(j%5===0)await rig.dev.queue.onSubmittedWorkDone()
    if(j%20===3&&j<N)frames.push(can.toDataURL('image/jpeg',.94).split(',')[1])
    ctx.drawImage(can,0,0,w,h)
    const d=ctx.getImageData(0,0,w,h).data
    const px=new Float32Array(w*h)
    let jump=0,acc=0,edge=0,ring=0,back=0,high=0
    for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
     px[k]=.2126*d[k*4]+.7152*d[k*4+1]+.0722*d[k*4+2]
     if(!last2)continue
     const step=Math.abs(px[k]-last[k]),q=Math.abs(px[k]+last2[k]-2*last[k])
     jump+=step;acc+=q
     if(x<32||x>=w-32){edge+=q;back+=step}
     if(y>h*.54&&y<h*.92)ring+=q
     if(q>70)high++
    }
    Object.assign(stat,{change:jump/px.length,acc:acc/px.length,edge:edge/(64*h),ring:ring/(.38*w*h),high:high/px.length})
    last2=last;last=px;seq.push(stat)
   }
   if(rig.steps-initial<63||eng.ticks<100||!f.flip)throw Error("inactive GPU")
   return {seq,frames}
  },i)
  fs.writeFileSync(name+i+'.json',JSON.stringify(r.seq))
  r.frames.forEach((b,k)=>fs.writeFileSync(name+i+'-'+k+'.jpg',Buffer.from(b,'base64')))
  const a=r.seq.slice(3,120)
  const mean=k=>a.reduce((s,v)=>s+v[k],0)/a.length
  const rms=k=>Math.sqrt(a.slice(2).reduce((s,v,j)=>s+(v[k]-2*a[j+1][k]+a[j][k])**2,0)/(a.length-2))
  const o=[i,...['change','acc','edge','ring','high','pool','v','max','clip'].map(mean),...['x','z','r','mid','midY','midZ'].map(rms),r.seq.length>130?r.seq.at(-1).acc:0].map(v=>+v.toFixed(6))
  results.push(o);console.log(o.join(','))
 }
 fs.writeFileSync(name+'-all.json',JSON.stringify(results))
 assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
