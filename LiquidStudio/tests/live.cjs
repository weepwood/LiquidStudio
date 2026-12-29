// Portable smoke, isolation and participation checks. Node 20+, no packages.
'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const module3D=new WebAssembly.Module(fs.readFileSync(path.join(__dirname,'../ui/flip.wasm')))
function instance(){
 const stub=()=>8
 const runtime=new WebAssembly.Instance(module3D,{wasi_snapshot_preview1:{fd_close:stub,fd_write:stub,fd_seek:stub}}).exports
 runtime._initialize()
 const inputs=new Float32Array(160)
 inputs.set([1,1,.08,.4,.52,.51,1])
 inputs.set([-1.32,.32,.42,.85,-.73,.49,1.6,.94,.32,-.54,-1.21,.21,-.57,1.28,.23],16)
 const send=()=>new Float32Array(runtime.memory.buffer,runtime.inputs(),160).set(inputs)
 const init=(scene,m)=>{
  inputs[12]=0;inputs[13]=m;inputs[2]=[.08,.89,.17,.39][m]
  send();runtime.init(scene)
 }
 function step(n){
  inputs[12]+=n/36
  send()
  const size=runtime.step(n)
  inputs[31]=0
  const data=new Float32Array(runtime.memory.buffer,runtime.snapshot(),size)
  assert.ok(data.every(Number.isFinite))
  assert.equal(data[6],0,'volume changed during resampling')
  assert.equal(data.length,16+4*65*65+8*41+5*(data[1]+data[2]))
  return data
 }
 return {init,inputs,step}
}
const a=instance(),b=instance()
for(let i=0;i<9;i++)for(let m=0;m<4;m++){
 a.init(i,m)
 if(i===7)a.inputs.set([1,0,0,.16,0,0,0],31)
 const d=a.step(26)
 assert.ok(d[1]>0&&d[1]<=14500)
 assert.ok(d[3]>0)
 assert.equal(d[7],12)
}
const end=16+4*65*65,points=end+8*41
a.init(2,0);b.init(2,0)
assert.deepEqual(a.step(22),b.step(22))
a.inputs[7]=1.18
a.inputs.set([1,-1.2,0,0,1.05,.18,0],31)
let lift=0
for(let k=0;k<23;k++){
 const x=a.step(1),y=b.step(1)
 if(k===1)assert.notDeepEqual(x.slice(16,end),y.slice(16,end))
 if(k===22){
  lift=x[end+80]-y[end+80]
  assert.ok(lift>.85,'emitter failed to reach the mid-jet section')
  assert.notDeepEqual(x.slice(points),y.slice(points))
  assert.ok(x[5]>0,'no entrained air')
 }
}
a.inputs[0]=0
const rest=a.step(60)
assert.ok(rest[end+83]===0,'the jet did not shut off')
console.log('PASS 36 presets, finite values, resampling volume, split, air, determinism, touch, nozzle and shutoff. Mid-jet shift',lift.toFixed(3))
