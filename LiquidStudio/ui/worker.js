// One WebAssembly reactor per tab. Buffers are recycled by transfer, not shared
// memory, so this also runs directly from a local file without server headers.
let core,epoch=-1
onmessage=async({data:m})=>{
 try{
  if(m.binary){
   const unavailable=()=>8
   const stub={fd_close:unavailable,fd_write:unavailable,fd_seek:unavailable}
   const lib=await WebAssembly.instantiate(m.binary,{wasi_snapshot_preview1:stub})
   core=lib.instance.exports
   core._initialize()
   postMessage({ready:true})
   return
  }
  new Float32Array(core.memory.buffer,core.inputs(),160).set(m.param)
  const reset=m.epoch!==epoch
  if(reset){epoch=m.epoch;core.init(m.scene)}
  const before=performance.now()
  const n=core.step(m.steps)
  const cost=(performance.now()-before)/m.steps
  const count=new Float32Array(core.memory.buffer,core.snapshot(),2)[1]
  const span=m.refine?count*8:0
  const dest=m.spare&&m.spare.byteLength>=4*(n+span)?m.spare:new ArrayBuffer(m.refine?920*1024:384*1024)
  const parents=new Float32Array(dest,n*4,span)
  if(span)parents.set(new Float32Array(core.memory.buffer,core.parents(),span))
  const data=new Float32Array(dest,0,n)
  data.set(new Float32Array(core.memory.buffer,core.snapshot(),n))
  postMessage({epoch,data,cost,reset,parents},[dest])
 }catch(e){postMessage({error:String(e)})}
}
