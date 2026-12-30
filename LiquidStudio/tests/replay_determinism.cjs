'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const source=['flow.js','bridge.js'].map(file=>fs.readFileSync(path.join(__dirname,'../ui',file),'utf8')).join('\n')
const {FlowField,livePreset}=Function(source+'\nreturn {FlowField,livePreset}')()

function trace(scene,material){
 const params=livePreset(scene,material),field=new FlowField(scene,material,params)
 const frames=[]
 for(let tick=0;tick<180;tick++){
  if(tick===22)field.touch(-.74,.28,1.1,true)
  if(tick===61)field.aim=[1.08,-.46]
  if(tick===96)field.fall(.17,.02,.13)
  field.step()
  if(tick%15===0)frames.push({
   tick:field.tick,
   h:Array.from(field.h),
   v:Array.from(field.v),
   foam:Array.from(field.foam),
   spray:field.spray.map(({x,y,z,vx,vy,vz,r,age,big})=>[x,y,z,vx,vy,vz,r,age,!!big])
  })
 }
 return frames
}

for(const [scene,material] of [[0,0],[2,1],[3,0],[6,2],[8,3]]){
 const a=trace(scene,material),b=trace(scene,material)
 assert.deepEqual(a,b,'replay diverged for scene '+(scene+1)+', material '+material)
}

const water=trace(2,0),oil=trace(2,3)
assert.notDeepEqual(water,oil,'material seed failed to separate particle streams')
console.log('PASS deterministic replay for five presets and material-specific streams')
