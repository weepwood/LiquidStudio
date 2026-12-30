const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const source=['flow.js','coast/render.js','coast/beach.js'].map(n=>fs.readFileSync(path.join(__dirname,'../ui',n),'utf8')).join('\n')
const {coastBed,BeachField,livePreset,coastN,reefs}=Function(source+'\nreturn {coastBed,BeachField,livePreset,coastN,reefs}')()
const bed=coastBed()
assert.equal(bed.length,coastN*coastN*4)
for(const [x,,z] of reefs){
 const k=Math.floor((x+6)*coastN/12)+Math.floor((z+1.5)*coastN/12)*coastN
 assert.equal(bed[4*k],0,'permeable rock centre')
}
for(let m=0;m<4;m++){
 const p=livePreset(9,m),f=new BeachField(p,m)
 for(const [width,height] of [[1366,768],[420,236],[1040,720]]){
  for(const yaw of [-35,0,35]){
   p.yaw=yaw
   const c=f.camera(width/height)
   const [x,z]=c.plane(.5,.72)
   assert.ok(Math.abs(Math.atan2(x,z)-c.yaw)<1e-7)
   const u=f.parameters({width,height})
   assert.ok(u.every(Number.isFinite))
   assert.ok(Math.abs(u[14]**(p.duration*.6)-.5)<.00001,'half-life')
   assert.equal(f.disturb([x,z],[x,z],'stir',true),true)
   for(let i=0;i<200;i++)f.disturb(f.stroke,[x+i*.001,z],'stir',false)
   assert.ok(f.actions.length<=5)
   for(let i=0;i<12;i++)f.step()
   assert.ok(f.steps.every(a=>a.every(Number.isFinite)))
   assert.ok(f.steps[0][9]>0&&f.steps[11][9]===0)
   f.steps.length=0
  }
 }
 assert.equal(f.disturb([0,0],[0,200],'stir',true),false)
 f.fall(.5,1.2);f.step()
 assert.ok(f.steps[0][9]>0)
}
console.log('PASS beach camera, bathymetry, input queue, finite uniforms and light decay')
