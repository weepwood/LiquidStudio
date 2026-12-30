// World coordinates are in scene units. Advance the free surface at a fixed
// timestep independently of requestAnimationFrame and the display resolution.
const TAU=2*Math.PI, clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const GRID=193, MID=(GRID-1)/2, CELL=.05, TICK=1/60
const {sin,cos,sqrt,exp,abs,max,min}=Math
function livePreset(i,m){
 if(i===9)return beachPreset(m)
 if(i===10)return rainforestPreset(m)
 return {flow:100,wide:100,mu:[8,89,17,39][m],noise:[24,88,36,62,34,45,10,18,31][i],
  waves:[56,85,52,52,42,54,18,72,45][i],mist:[51,6,23,19][m],force:65,brush:100,
  drop:100,yaw:0,pitch:i<2?56:(i===4||i===5)?13:i===6?19:i===7?39:i===2?28:31,scale:100,
  light:0,power:100,density:100,gloss:100,saturation:100,focus:0}
}
class FlowField {
 constructor(i,m,params){
  this.i=i;this.m=m;this.p=params
  // Keep procedural secondary motion reproducible per scene and material.
  // A global Math.random stream made revisiting a preset change its look and
  // made pointer replays impossible to compare frame by frame.
  this.randomState=(Math.imul(i+1,0x9e3779b9)^Math.imul(m+1,0x85ebca6b)^0x243f6a88)>>>0
  this.river=i<2;this.band=i===4||i===5
  this.h=new Float32Array(GRID*GRID)
  this.v=new Float32Array(GRID*GRID)
  this.foam=new Float32Array(GRID*GRID)
  this.block=new Uint8Array(GRID*GRID)
  this.activity=this.p.flow?1:0;this.coil=clamp((this.p.mu-42)/41,0,1)
  this.phase=0;this.rate=this.p.flow*.01;this.width=this.p.wide*.01
  this.fast=new Float32Array(390);this.slow=new Float32Array(390)
  this.pouring=!this.river&&!this.band&&i!==7
  this.load=new Float32Array(GRID*GRID);this.head=new Float32Array(GRID*GRID)
  this.headVelocity=new Float32Array(GRID*GRID)
  this.impact=[0,0,0,0,0];this.energy=0;this.front=.7
  this.stroke=null;this.rest=0;this.crowns=[];this.turns=[];this.spray=[];this.clock=0;this.tick=0;this.nozzle=[0,0];this.aim=[0,0]
  this.rocks=this.river?[[-1.32,.32,.42],[.85,-.73,.49],[1.6,.94,.32],[-.54,-1.21,.21],[-.57,1.28,.23]]:[]
  this.markRocks()
  this.nextDrop=2;this.target=null;this.dragRock=0
  this.resetHistory()
  for(let j=0;j<85;j++)this.step()
  if(i===7){this.nextDrop=this.clock+1.54;if(params.flow)this.fall(0,0,.184*params.wide*.01)}
 }
 random(){
  this.randomState=(Math.imul(this.randomState,1664525)+1013904223)>>>0
  return this.randomState/4294967296
 }
 clear(){
  this.head.fill(0);this.headVelocity.fill(0);this.load.fill(0);this.v.fill(0);this.foam.fill(0);this.h.fill(0);this.spray.length=0;this.crowns.length=0;this.turns.length=0
  this.stroke=null;this.target=null
 }
 markRocks(){
  if(!this.river)return
  this.block.fill(0)
  for(const [x,z,r] of this.rocks){
   const cx=x/CELL+MID,cz=z/CELL+MID,range=Math.ceil(1.3*r/CELL)
   for(let y=-range;y<=range;y++)for(let k=-range;k<=range;k++)
    if(.74*k*k+y*y<.89*r*r/(CELL*CELL))this.block[Math.round(cx+k)+GRID*Math.round(cz+y)]=1
  }
 }
 camera(aspect){
  const a=this.p.yaw*Math.PI/180,b=this.p.pitch*Math.PI/180
  const right=[cos(a),0,-sin(a)], up=[-sin(a)*sin(b),cos(b),-cos(a)*sin(b)]
  const axis=[sin(a)*cos(b),sin(b),cos(a)*cos(b)]
  const half=[2.59,1.96,1.84,1.61,1.94,1.84,1.16,1.22,1.42][this.i]*100/this.p.scale
  const center=this.river?0:this.band?1.11:this.i===7?.18:this.i===6?.32:this.i===3?.385:.365
  const project=(x,y,z)=>[.5+(x*right[0]+z*right[2])/(half*2),.5-(x*up[0]+(y-center)*up[1]+z*up[2])*aspect/(half*2)]
  const plane=(u,v,h=0)=>{
   const x=(u-.5)*2*half,zz=((h-center)*cos(b)-( .5-v)*2*half/aspect)/max(.11,sin(b))
   return [clamp(x*cos(a)+zz*sin(a),-4.36,4.36),clamp(-x*sin(a)+zz*cos(a),-4.36,4.36)]
  }
  return {right,up,axis,center,half,aspect,project,plane}
 }
 // The emitter's history is sampled at the flight time of each cross section.
 // Closing the valve leaves a finite tail in flight.
 resetHistory(){
  this.history=Array.from({length:96},()=>[...this.nozzle,this.p.flow*.01,this.p.wide*.01])
  this.cursor=0
 }
 section(t,side=0){
  return reconstruct(this,t,side,this.envelope(t,side))
 }
 envelope(t,side=0){
  const i=this.i,u=clamp(t,0,1), n=u*(this.band?73:29), k=Math.floor(n), f=n-k
  const a=this.history[(this.cursor-k+96)%96], b=this.history[(this.cursor-k+95)%96]
  const x=a[0]+f*(b[0]-a[0]),z=a[1]+f*(b[1]-a[1]), rate=a[2]+f*(b[2]-a[2]),size=a[3]+f*(b[3]-a[3])
  const now=this.clock-n*TICK, visc=this.p.mu*.01, rough=this.p.noise*.01
  const width=sqrt(rate)*size
  if(this.band){
   const phase=side?Math.PI:0, lag=this.phase-u*1.22
   const rx=-4.5+9*u, influence=exp(-1.8*(rx-this.nozzle[0])**2/(this.p.brush*.01)**2)
   const y=1.13+(.15+.22*this.p.waves*.01)*sin(2.85*lag+phase)+.061*sin(6.1*lag+phase)+this.nozzle[1]*influence
   return [rx,y,(side?-.15:.15)+.064*cos(lag*2.7+phase),width*(side?.244:.313),width*(side?.111:.146),phase*.72+2.48*lag,rough]
  }
  // u is time of flight, not height. A*v stays constant along a free jet;
  // for a sheet the two principal radii share the area contraction.
  const y=2.75*(1-.60*u-.4*u*u),area=.60/(.60+.8*u)
  const sheet=i===3,opening=1+.055*u-.088*u*u
  const r=sheet?.776*width*opening:(i===6?.155:i===8?.14:.205)*width*sqrt(area)
  const twist=rough*.017*sin(Math.PI*u)*(1-.66*visc)
  const coil=i===6?.167*this.coil*clamp((u-.62)/.24,0,1)**2:0
  return [x+(i===8?-.91*(1-u)+.37*u*rate:0)+coil*cos(now*4.1)+twist*sin(6.8*now),
   y,z+coil*sin(now*4.1)+twist*cos(8.1*now),r,sheet?.073*width*area/opening:r,now*.38,rough,rate,size]
 }
 // Fixed-world, damped shallow relief driven by normal incident momentum.
 // The local load may move. Displaced water stays in the cells it reached.
 landing(){
  const sheet=this.i===3,oil=this.i===8,fold=this.i===6
  const mu=this.p.mu*.01,t=this.clock,hit=this.impact,grid=this.flip,n=GRID
  const jet=this.section(fold?.855:1),[x,,z,r,h,,,rate,size]=jet
  const past=this.history[(this.cursor+96-(fold?25:29))%96]
  const cx=fold?past[0]:x,cz=fold?past[1]:z
  const momentum=min(1.74,rate*size**(sheet?1:2))
  const flux=sqrt(momentum)
  // With the valve shut the last impact remains in the water, even if
  // the dry emitter is repositioned or the angled exit velocity vanishes.
  if(r>.0005){
   hit[0]+=(cx-hit[0])*.24;hit[2]+=(cz-hit[2])*.24
   hit[3]+=.19*(r-hit[3]);hit[4]+=.19*(h-hit[4])
  }
  this.energy+=(flux-this.energy)*(fold?.053:.12)
  if(rate>.001)this.front+=.072*((oil?.48:.84)*(.40+.60*flux)*(1-.28*mu)-this.front)
  if(this.hydro&&!fold)return jet
  const drive=flux*(1-.72*mu),Q=this.load,H=this.head,V=this.headVelocity
  Q.fill(0)
  if(flux>.001){
   const span=sheet?r+.78:fold?1.7:this.front+.89,depth=sheet?.75:span
   for(let j=max(1,Math.floor(MID+(cz-depth)/CELL));j<min(n-1,MID+(cz+depth)/CELL);j++){
    const dz=(j-MID)*CELL-cz
    for(let k=max(1,Math.floor(MID+(cx-span)/CELL));k<min(n-1,MID+(cx+span)/CELL);k++){
     const dx=(k-MID)*CELL-cx,id=j*n+k
     if(fold){
      Q[id]=(.044+.118*mu)*flux*exp(-3*(.84*dx*dx+dz*dz))
      continue
     }
     const xx=sheet?max(0,abs(dx)-r):dx
     const d=sqrt(xx*xx+dz*dz+.00001),angle=sheet?dx*2.5:Math.atan2(dz,dx)
     const bend=.58*sin(4*angle-2*t)+.29*sin(7*angle+2.5*t)+.13*cos(13*angle-4.6*t)
     let current=0
     if(grid){
      // Read the resolved horizontal current at the pressure cell.
      const u=clamp(32+(k-MID)*.5,0,63.99),v=clamp(32+(j-MID)*.5,0,63.99)
      const a=u%1,b=v%1,ix=16+4*(Math.floor(v)*65+Math.floor(u))
      const vx=(1-b)*((1-a)*grid[ix+2]+a*grid[ix+6])+b*((1-a)*grid[ix+262]+a*grid[ix+266])
      const vz=(1-b)*((1-a)*grid[ix+3]+a*grid[ix+7])+b*((1-a)*grid[ix+263]+a*grid[ix+267])
      current=clamp((vx*dx+vz*dz)/d,-.34,.34)
     }
     const drift=oil?.26*dx:0
     const dist=d-drift,err=.027*bend+.058*current
     const core=sheet?h*2.3:r*1.19
     const contact=exp(-((dist-core-.42*err)**2)/.0095)
     const a=(dist-(sheet?.225:this.front)-err)/((sheet?.09:oil?.13:.163)+.014*bend)
     const jump=exp(-a*a)
     Q[id]=drive*((.094+.021*bend+.046*current)*contact+
      (.073+.021*bend+.071*current)*jump-.031*exp(-d*d/.019))
    }
   }
  }
  const drag=fold?.84:.73,stiff=fold?.009:.061
  for(let j=1;j<n-1;j++)for(let k=j*n+1;k<(j+1)*n-1;k++){
   const lap=H[k-1]+H[k+1]+H[k-n]+H[k+n]-4*H[k]
   V[k]=drag*V[k]+stiff*(Q[k]-H[k])+.051*lap
  }
  for(let k=n;k<H.length-n;k++)H[k]+=V[k]
  return jet
 }
 // Compact, signed impulse. The negative centre and positive lip generate
 // expanding wave fronts even after the pointer has been released.
 splash(x,z,r,strength,bubbles=0){
  if(this.hydro)return
  const a=x/CELL+MID,b=z/CELL+MID,rad=max(1.4,r/CELL),d=2.7*rad
  for(let y=max(2,Math.floor(b-d));y<=min(GRID-3,b+d);y++)
   for(let j=max(2,Math.floor(a-d));j<=min(GRID-3,a+d);j++){
    const n=y*GRID+j,r2=((y-b)**2+(j-a)**2)/(rad*rad)
    if(r2>7||this.block[n])continue
    const w=exp(-r2)
    this.v[n]+=strength*(r2-1)*w
    this.foam[n]=min(1,this.foam[n]+bubbles*w*(.42+.58*this.random()))
   }
 }
 height(x,z){
  const j=clamp(Math.round(MID+x/CELL),0,GRID-1),k=clamp(Math.round(MID+z/CELL),0,GRID-1)
  return this.h[k*GRID+j]+this.head[k*GRID+j]
 }
 sprayAt(x,z,n,energy,above=0){
  if(this.jetSolve)return
  const viscosity=this.p.mu*.01
  for(let j=0;j<n&&this.spray.length<500;j++){
   let a=this.random()*TAU,r=.08+this.random()*.17,v=(.15+1.3*this.random())*energy
   this.spray.push({x:x+r*cos(a),y:max(.032,this.height(x,z)+.04)+above,z:z+r*sin(a),
    vx:v*cos(a),vy:(.45+this.random()*1.93)*(1-.53*viscosity)*energy,vz:v*sin(a),
    r:(.007+this.random()**3*.026)*min(1.5,energy),age:0})
  }
 }
 fall(x,z,r){
  this.rest=0;this.driver?.interact(x,z,r,0,0)
  if(this.spray.length<540&&this.spray.filter(a=>a.big).length<12)this.spray.push({x,y:1.82,z,vx:0,vy:-.32,vz:0,r,age:0,big:true})
 }
 touch(x,z,fast=0,first=false,gain=1){
  const {force,brush,mu,mist}=this.p
  const power=force*.01*(1-.0052*mu)*gain,radius=brush*.00132
  this.rest=0;this.driver?.interact(x,z,0,power*(first?1.46:.38+.21*fast),radius)
  this.splash(x,z,radius,power*(first?.142:.028+.033*min(fast,2)),mist*.0028)
  if(mist&&(first||fast>.55))this.sprayAt(x,z,first?Math.floor(19*power):2,power*1.55)
 }
 moveRocks(x,z){
  const r=this.rocks[this.dragRock]
  r[0]=clamp(x,-2,2);r[1]=clamp(z,-1.35,1.35);this.markRocks()
  this.splash(r[0],r[1],r[2]*1.3,.027,.008)
 }
 advanceSpray(){
  const pool=this.spray,mu=this.p.mu*.01
  for(let j=pool.length-1;j>=0;j--){
   const a=pool[j];a.age+=TICK
   a.y+=(a.vy-4.2*TICK)*TICK;a.vy-=8.4*TICK;a.x+=a.vx*TICK;a.z+=a.vz*TICK
   if(a.big&&this.band&&a.y<1.16){
    this.aim=[a.x,-.66]
    this.sprayAt(a.x,0,12,.66,1.15)
    pool.splice(j,1)
   }else if(a.vy<0&&(a.y-a.r*.36<this.height(a.x,a.z)||a.y<-.35)){
    if(a.big){
     if(this.crowns.length<6)this.crowns.push({x:a.x,z:a.z,r:a.r,t:this.clock})
     if(!this.hydro)this.splash(a.x,a.z,a.r*1.14,.075*clamp(a.r/.15,.48,1.27)*(1-.64*mu),this.p.mist*.006)
     this.sprayAt(a.x,a.z,Math.ceil(this.p.mist*.42*(1-mu*.71)),.94*clamp(a.r/.15,.54,1.21))
    }else if(a.r>.014)this.splash(a.x,a.z,.062,a.r*.27,.012)
    pool.splice(j,1)
   }
  }
 }
 source(){
  const {i,p}=this,rate=this.river?this.rate:p.flow*.01,mu=p.mu*.01,q=p.noise*.01
  const t=this.clock
  if(this.river){
   if(!this.hydro&&this.rate>.002)for(const [x,z,r] of this.rocks){
    const a=this.phase*(i===1?4.7:2.9)+r*43
    this.splash(x+sin(a)*r*.95,z+r*.93,r*.49,min(1.4,rate)*(i===1?.0055:.0021)*(sin(a*2.15)+.17),rate*.0015*p.mist)
    const eddy=(i===1?.0044:.0011)*rate*(1-mu*.73)
    for(const side of [-1,1]){
     this.splash(x+side*r*.95-.14*r,z+.52*r,.46*r,eddy*(.4+.6*sin(a*1.48+side*2.1)),p.mist*(i===1?.0017:.00051)*rate)
    }
    if(i===1&&this.random()<rate*.18*p.mist*.02)this.sprayAt(x,z+r,1,.57)
   }
  }else if(this.band){
   if(this.target){
    const [x,y]=this.target
    this.aim[0]=x;this.aim[1]=y
   }else this.aim[1]*=.944
  }else if(i===7){
   if(rate&&t>=this.nextDrop){
    this.fall(...this.nozzle,(.148+.023*sin(3.7*t))*p.wide*.01)
    this.nextDrop=t+1.5/rate
   }
  }else{
   const [x,,z,r,h,,,flow,size]=this.landing()
   if(!this.hydro&&flow>.001){
    const sheet=i===3,N=sheet?Math.ceil(9*r):0
    const v=min(1.54,sqrt(flow)*size)*(1-.82*mu)
    const strength=.0037*v*(.96+.26*sin(7.6*t)+.15*sin(13.71*t))
    for(let k=-N;k<=N;k++){
     const dx=N?k*r/N:0
     const at=z+(sheet?.009*cos(dx*9+t*4):0)
     this.splash(x+dx,at,sheet?.096:max(.092,r),strength*(1+.28*q*cos(10*dx+5*t)),p.mist*.00053*v)
    }
    for(let j=0;j<4;j++){
     const a=j*1.57+.81*sin(1.61*t+j*3.57),b=r*1.5+.061
     this.splash(x+(sheet?r*sin(a):cos(a)*b),z+sin(a)*(sheet?.099:b),.091,
      .0085*sin(t*(9.2+j)+j*1.9)*q*v,p.mist*.00065*v)
    }
    if(p.mist&&this.random()<(.09+p.mist*.008)*v)
     this.sprayAt(x+(this.random()-.5)*(sheet?1.89*r:.19),z,1+Math.floor(p.mist*.036),.62+.63*q)
   }
  }
  // Integrate gestures once per fixed physics step, independently of mouse
  // event rate. Distribute one impulse along the stroke, with a bounded cost.
  if(this.target&&!this.band){
   const [x,z]=this.target,[a,b]=this.stroke||this.target
   const dist=Math.hypot(x-a,z-b)
   const n=clamp(Math.ceil(dist/.105),1,12)
   if(dist>.0001||this.tick%4===0){
    const gain=(dist>.0001?1:.59)/sqrt(n)
    for(let k=1;k<=n;k++)this.touch(a+(x-a)*k/n,b+(z-b)*k/n,min(1.6,dist*6),false,gain)
   }
   this.stroke=[x,z]
  }
 }
 step(){
  this.clock+=TICK;this.tick++
  this.coil+=.12*(clamp((this.p.mu-42)/41,0,1)-this.coil)
  this.rate+=(this.p.flow*.01-this.rate)*.11
  this.width+=(this.p.wide*.01-this.width)*.155
  this.phase+=TICK*(this.band?sqrt(this.rate):this.rate*(1-.53*this.p.mu*.01))
  this.rest=this.p.flow||this.target||this.spray.length?0:this.rest+TICK
  const active=exp(-1.95*max(0,this.rest-.45))
  this.activity+=min(.14*(active-this.activity),active-this.activity)
  for(let j=0;j<2;j++)this.nozzle[j]+=(this.aim[j]-this.nozzle[j])*(this.band?.23:.134)
  const row=this.history[this.cursor=(this.cursor+1)%96]
  row[0]=this.nozzle[0];row[1]=this.nozzle[1];row[2]=this.p.flow*.01;row[3]=this.width
  updateSections(this)
  this.source();this.advanceSpray()
  while(this.crowns.length&&this.clock-this.crowns[0].t>.53)this.crowns.shift()
  if(this.i===6){
   const [x,,z,r]=this.section(.855)
   const center=this.history[(this.cursor+71)%96]
   this.turns.unshift([x,z,r,center[0],center[1]])
   if(this.turns.length>164)this.turns.pop()
  }
  if(this.hydro)return
  const h=this.h,v=this.v,F=this.foam,n=GRID,mu=this.p.mu*.01,w=this.p.waves*.01
  const c2=(this.river?.139:.208)*(1-.53*mu), damp=.993-.077*mu*mu-.018*(1-w)
  const settling=clamp((this.rest-.50)*1.7,0,1)
  const flow=this.river?(this.i===1?.365:.185)*this.rate*(1-.6*mu):0
  // Explicit finite differences with a damped boundary and upwind advection.
  for(let y=n-2;y>0;y--)for(let x=1,k=y*n+1;x<n-1;x++,k++){
   if(this.block[k]){v[k]=h[k]=F[k]=0;continue}
   const lap=h[k-1]+h[k+1]+h[k+n]+h[k-n]-4*h[k]
   const rim=min(x,y,n-x-1,n-y-1)
   // Dissipate breaking waves before the safety cap. The restoring force
   // grows smoothly with amplitude, leaving small waves free to travel.
   const excess=max(0,abs(h[k])-.068)
   const d=(rim<12?.78+.018*rim:damp)-.026*settling
   const push=v[k]+lap*c2+flow*(v[k-n]-v[k])*.82
   const drag=1+max(0,abs(push)-.022)*3.5+excess*1.26
   v[k]=clamp(d*push/drag-(.00072+.008*settling+6.8*excess*excess)*h[k],-.081,.081)
  }
  for(let y=n-2;y>0;y--)for(let x=1,k=y*n+1;x<n-1;x++,k++){
   if(this.block[k])continue
   const d=flow?flow*(h[k-n]-h[k]):0
   h[k]=clamp((h[k]+v[k]+d)*(1-.01*settling),-.26,.26)
   F[k]=.966*(F[k]+flow*(F[k-n]-F[k]))
  }
 }
}
