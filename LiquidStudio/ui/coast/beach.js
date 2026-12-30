// Eight volumes are shared by the bathymetry, obstacle mask, reflected
// light and main visibility tests. x, y, z, height, major, minor, yaw.
const reefs=[
 [.611,-.024,1.94,.208,.311,.192,-.79],
 [-1.51,-.055,4.01,.461,.408,.374,-.27],
 [.89,-.089,5.72,.663,.788,.555,.41],
 [1.59,-.093,5.81,.357,.461,.371,-.75],
 [2.62,-.074,6.15,.491,.741,.458,.36],
 [3.48,-.071,5.88,.373,.513,.428,-.48],
 [4.72,-.048,6.36,.252,.438,.38,-.08],
 [-4.81,-.023,5.49,.28,.677,.39,.35]
]
const rainforestLooks=['晨雾','苔潭','暴雨','静池']
const rainforestRocks=[
 [-4.72,-.06,2.8,.86,1.06,.42,.20],[-3.82,-.03,5.2,.72,.92,.38,-.36],
 [4.65,-.05,2.7,.92,1.12,.46,-.22],[3.85,-.02,5.0,.68,.88,.37,.33],
 [-2.15,-.08,7.18,.58,.74,.34,.12],[2.06,-.08,7.15,.62,.78,.34,-.18],
 [-.82,-.11,8.1,.38,.66,.28,.44],[.92,-.1,8.0,.42,.67,.3,-.31]
]
const beachPreset=m=>({
 flow:[76,22,114,57][m],duration:[71,52,94,126][m],density:[105,64,127,150][m],
 power:[104,118,104,109][m],sense:[106,94,114,140][m],grain:[96,129,92,140][m],
 force:90,brush:100,drop:100,yaw:[0,12,-6,13][m],pitch:[12,10,15,33][m],scale:100,
 tint:[24,11,31,39][m],moon:[100,74,116,57][m],lamp:[100,78,136,82][m],
 gloss:100,focus:95,bloom:[95,103,118,78][m]
})

const rainforestPreset=m=>({
 flow:[92,70,122,38][m],duration:[84,108,66,148][m],density:[86,112,142,64][m],
 power:[92,108,126,72][m],sense:[108,96,132,84][m],grain:[78,105,126,62][m],
 force:88,brush:106,drop:100,yaw:[0,4,-6,9][m],pitch:[26,22,29,34][m],scale:[104,110,98,116][m],
 tint:[61,73,82,55][m],moon:[126,112,96,136][m],lamp:[108,132,144,82][m],
 gloss:[74,88,104,64][m],focus:[112,128,138,94][m],bloom:[64,79,96,53][m]
})
function beachDials(tab){
 const rain=scene===10
 const pct=v=>v+'%',deg=v=>v+'°',x=v=>(v/100).toFixed(2)+'×'
 return [
  [['flow',rain?'瀑布流量':'涌浪强度',0,150,v=>v?pct(v):'平静'],['density',rain?'水潭浮游生物':'浮游生物密度',0,175,pct],
   ['sense',rain?'水面响应':'扰动灵敏度',10,200,pct],['power',rain?'体积光强度':'发光强度',0,185,pct],
   ['duration',rain?'雾气衰减':'余辉半衰期',15,280,v=>(v/100).toFixed(2)+' 秒'],['grain',rain?'水汽颗粒':'闪光颗粒',0,180,pct]],
  [['force',rain?'拨水力度':'拨动力度',10,150,pct],['brush','作用半径',35,230,x],['drop',rain?'落滴大小':'落滴大小',40,180,x],
   ['yaw','水平角度',-53,53,deg],['pitch','俯视角度',5,65,deg],['scale','镜头缩放',75,190,x]],
  [['moon',rain?'林下亮度':'暮色亮度',35,155,pct],['lamp',rain?'天窗光束':'远岸灯光',0,175,pct],['gloss','水面反射',0,165,pct],
   ['focus',rain?'水下透光':'浅滩透光',15,180,pct],['tint',rain?'苔藓偏绿':'蓝光偏青',0,100,pct],['bloom',rain?'雾化光晕':'镜头光晕',0,185,pct]]
 ][tab]
}
function coastBed(rainforest=false){
 const map=new Uint8Array(coastN*coastN*4)
 for(let j=0,k=0;j<coastN;j++)for(let i=0;i<coastN;i++,k+=4){
  const x=(i+.5)*12/coastN-6,z=(j+.5)*12/coastN-1.5
  let dist=10
  const blocks=rainforest?rainforestRocks:reefs
  for(const [cx,,cz,,a,b,rot] of blocks){
   const u=(x-cx)*cos(rot)+(z-cz)*sin(rot),v=(z-cz)*cos(rot)-(x-cx)*sin(rot)
   dist=min(dist,(sqrt(sqrt((u/a)**4+(v/b)**4))-.925)*b)
  }
  const shoal=rainforest?1:exp(-((z-1.96+.18*sin(x*2.6))**2)*4.5-(x-.1)**2*.99)
  const base=rainforest?.46+.025*z+.04*sin(x*2.1+z*1.8):.34+.111*z
  const depth=clamp(base+.046*sin(x*4.4+z*3)-.26*(rainforest?0:shoal),.21,1)*clamp((dist+.025)*20,0,1)
  map[k]=255*depth;map[k+1]=255*exp(-max(dist,0)*(rainforest?3.8:7))
  map[k+2]=127+63*sin(x*5.7+z*1.32)+63*sin(z*4.7-x*2.54);map[k+3]=255*shoal
 }
 return map
}
class BeachField {
 constructor(p,m,i=9){
  this.i=i;this.rainforest=i===10;this.p=p;this.m=m;this.aim=[0,0];this.tick=0;this.time=0
  this.actions=[];this.steps=[];this.target=null;this.stroke=null
  this.uniform=new Float32Array(coastBytes/4)
  this.reefData=[]
  for(const [x,y,z,h,a,b,rot] of (this.rainforest?rainforestRocks:reefs))this.reefData.push(x,y,z,h,a,b,cos(rot),sin(rot))
  this.uniform.set(this.reefData,32)
  this.solo=false;this.intro=true
  this.pool=Array.from({length:12},()=>new Float32Array(coastBytes/4))
 }
 camera(aspect){
  const yaw=this.p.yaw*Math.PI/180,pitch=this.p.pitch*Math.PI/180,fov=82/this.p.scale,height=.845
  const plane=(u,v)=>{
   const a=(u-.5)*aspect*fov,h=(.5-v)*fov
   const t=height/max(.0001,sin(pitch)-h*cos(pitch)),b=cos(pitch)+h*sin(pitch)
   return [(cos(yaw)*a+sin(yaw)*b)*t,(cos(yaw)*b-sin(yaw)*a)*t]
  }
  return {yaw,pitch,fov,height,aspect,plane}
 }
 disturb(from,to,tool,first){
  const p=this.p,[x,z]=to
  if(!Number.isFinite(x+z)||abs(x)>5.48||z>9.53||z<-.86){
   this.stroke=null
   return false
  }
  const start=first||!this.stroke?to:from,dx=x-start[0],dz=z-start[1]
  const span=Math.hypot(dx,dz),angle=Math.atan2(dz,dx)
  const push=min(.34,span*.84)*p.force*.01
  const r=.121*p.brush*.01
  if(tool==='drop')this.actions.push([x,z,x,z,.078*p.drop*.01,.93,0,0])
  else if(tool==='source'){
   this.actions.push([x-.45,z-.08,x+.45,z+.08,r*1.75,.57,0,-.22*p.force*.01])
  }else if(first||span>.004){
   const prev=this.actions.at(-1)
   const joined=!first&&prev&&Math.hypot(x-prev[0],z-prev[1])<.14
   if(joined)this.actions.pop()
   this.actions.push([joined?prev[0]:start[0],joined?prev[1]:start[1],x,z,r,(.69+min(.49,span*2.6))*p.force*.01,push*cos(angle),push*sin(angle)])
  }
  if(this.actions.length>5)this.actions.splice(0,2,[...this.actions[0].slice(0,2),...this.actions[1].slice(2)])
  this.stroke=to;return true
 }
 fall(x,z){this.disturb([x,z],[x,z],'drop',true)}
 parameters(canvas){
  const p=this.p,u=this.uniform,c=this.camera(canvas.width/canvas.height)
  u.set([1/coastN,this.time,1/canvas.width,1/canvas.height])
  u.set([p.flow*.01,p.sense*.01,Math.pow(.5,1/(.6*p.duration)),p.power*.01],12)
  u.set([c.yaw,c.pitch,c.fov,c.aspect,p.density*.01,p.moon*.01,p.lamp*.01,p.focus*.01],16)
  u.set([1,p.tint*.01,c.height,0,p.grain*.01,p.bloom*.01,p.gloss*.01,Number(this.solo)+(this.rainforest?2:0)],24)
  return u
 }
 step(){
  if(this.steps.length>=12)return
  this.tick++;this.time=this.tick/60
  const u=this.pool[this.steps.length]
  u.set(this.uniform);u[1]=this.time
  const event=this.actions.shift()
  u.set(event||[0,0,0,0,.1,0,0,0],4)
  this.steps.push(u)
 }
}
