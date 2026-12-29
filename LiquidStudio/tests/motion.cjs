const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const src=path.join(__dirname,'../ui')
const {FlowField,livePreset,Geometry}=Function(['flow.js','bridge.js','shapes.js'].map(f=>fs.readFileSync(path.join(src,f),'utf8')).join('\n')+'\nreturn {FlowField,livePreset,Geometry}')()
const g=new Geometry()
let seed=34
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
let clip=0
// Extreme settings intentionally combine a wide emitter and inviscid flow.
for(let i=0;i<9;i++){
 const m=Math.max(i-5,0),p=livePreset(i,m)
 Object.assign(p,{flow:175,noise:100,wide:170,mu:0,waves:100,mist:100})
 const f=new FlowField(i,m,p)
 let h=0,count=0,pressure=0
 for(let j=0;j<490;j++){
  if(j===45){f.aim=[1.27,.5];if(f.band)f.target=[1,.82]}
  if(j===88){f.target=null;f.aim=[-.93,-.7]}
  if(j===145)p.flow=0
  if(j===270)f.touch(-.71,.3,1,true)
  f.step()
  if(j%4){for(let k=0;k<f.h.length;k++)if(Math.abs(f.h[k])>=.259999)count++;continue}
  g.update(f)
  assert.ok(g.count<=g.data.length/8&&g.total<=g.ids.length)
  for(let k=0;k<g.count*8;k++)assert.ok(Number.isFinite(g.data[k]),'geometry')
  for(let k=0;k<f.h.length;k++){
    h=Math.max(h,Math.abs(f.h[k]))
    pressure=Math.max(pressure,Math.abs(f.head[k]))
    if(Math.abs(f.h[k])>=.259999)count++
  }
 }
 clip+=count
 let residual=f.h.reduce((s,z)=>Math.max(s,Math.abs(z)),0)
 console.log(i+1,'wave max',h.toFixed(4),'limit hits',count,'pressure max',pressure.toFixed(4),'residual',residual.toFixed(6),'spray',f.spray.length)
 assert.equal(f.spray.length,0)
 assert.ok(residual<.012)
}
console.log("clamps",clip);assert.equal(clip,0)
// Isolate the causal delays from solver timing and from the window refresh rate.
for(const i of [2,3,8]){
 const p=livePreset(i,0),f=new FlowField(i,0,p)
 const initial=f.section(1)[0]
 f.aim=[1.3,.63]
 for(let j=0;j<29;j++)f.step()
 assert.ok(Math.abs(f.section(1)[0]-initial)<1e-12)
 for(let j=0;j<55;j++)f.step()
 assert.ok(f.impact[0]-initial>1.25)
 p.flow=0
 f.step()
 assert.equal(f.section(0)[3],0)
 assert.ok(f.section(1)[3]>.03)
 for(let j=0;j<27;j++)f.step()
 assert.ok(f.section(1)[3]>.03)
 f.step()
 assert.ok(f.section(1)[3]>.03)
 f.step()
 assert.equal(f.section(1)[3],0)
 const fixed=f.impact.slice()
 f.aim=[-1.3,-.92]
 const saved=f.head.reduce((t,v)=>t+Math.abs(v),0)
 assert.ok(saved>1)
 for(let j=0;j<190;j++)f.step()
 assert.ok(f.head.reduce((t,v)=>t+Math.abs(v),0)<saved*.001)
 assert.deepEqual(f.impact,fixed)
 assert.ok(f.activity<.04)
 f.touch(0,0,0,true);f.step()
 assert.ok(f.activity<.23)
}
for(const i of [4,5]){
 const f=new FlowField(i,0,livePreset(i,0))
 f.target=[0,.77]
 for(let j=0;j<24;j++)f.step()
 assert.ok(f.nozzle[1]>.70)
 const p=f.section(.5)[1]
 f.target=null
 assert.equal(f.section(.5)[1],p)
 for(let j=0;j<96;j++)f.step()
 assert.ok(Math.abs(f.nozzle[1])<.01)
}
console.log('PASS 9 stress cases, nozzle transport, delayed cutoff, residual decay, reactivation and release')
