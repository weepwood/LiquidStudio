// Triangulated world geometry shared by all camera angles. Vertices carry
// position, normal, surface type and an additional per-vertex scalar.
class Geometry {
 constructor(){
  this.data=new Float32Array(176000*8)
  this.ids=new Uint32Array(176000*6)
  this.count=0;this.total=0
  this.display=new Float32Array(GRID*GRID)
 }
 put(x,y,z,nx,ny,nz,kind,val){
  const d=this.data,j=this.count++*8
  d[j]=x;d[j+1]=y;d[j+2]=z;d[j+3]=nx;d[j+4]=ny;d[j+5]=nz;d[j+6]=kind;d[j+7]=val
 }
 join(a,b,c,d){
  const i=this.total,id=this.ids
  id[i]=a;id[i+1]=b;id[i+2]=c;id[i+3]=c;id[i+4]=b;id[i+5]=d
  this.total+=6
 }
 pool(f){
  const n=GRID, height=this.display,w=.31+f.p.waves*.012
  if(f.hydro)height.fill(0);else height.set(f.h)
  if(f.pouring)for(let k=0;k<height.length;k++)height[k]+=f.head[k]/(f.i===6?w:1)
  const start=this.count, speed=f.rate
  const fast=f.i===1
  for(let row=0;row<n;row++){
   const z=row===0?-18:row===n-1?18:(row-MID)*CELL
   for(let sub=0,k=row*n;sub<n;sub++,k++){
    const x=sub===0?-18:sub===n-1?18:(sub-MID)*CELL
    let dx=(height[k-1]-height[k+1])*.5*w/CELL,dz=(height[k-n]-height[k+n])*.5*w/CELL
    let y=height[k]*w
    if(f.river&&!f.hydro){
     const amp=(fast?.015:.012)*speed*f.p.noise*.011*(.28+.012*f.p.waves)
     // Compute the normal of the same advected profile that the mesh uses.
     const az=z-f.phase*(fast?1.13:.56),ax=x+f.phase*(fast?.25:.123)
     const twist=ax*4-az*2.6+.41*sin(.84*f.phase)
     const p=az*7.6+ax*1.71+.61*sin(twist),q=az*11.1-ax*4.7+.35*sin(az*4.15+ax*2.7)
     const wobble=.35*cos(az*4.15+ax*2.7)
     y+=amp*(sin(p)+.46*cos(q))
     dx-=amp*(cos(p)*(1.71+2.44*cos(twist))-.46*sin(q)*(-4.7+2.7*wobble))
     dz-=amp*(cos(p)*(7.6-1.586*cos(twist))-.46*sin(q)*(11.1+4.15*wobble))
    }
    if(row===0||sub===0||row===n-1||sub===n-1)dx=dz=0
    this.put(x,y,z,dx,1,dz,0,f.hydro?0:f.foam[k])
    if(row&&sub)this.join(start+k-n-1,start+k-1,start+k-n,start+k)
   }
  }
 }
 ball(x,y,z,r,sy,kind,len=14,rows=9,index=0){
  const start=this.count
  for(let j=0;j<=rows;j++){
   const a=Math.PI*j/rows,Y=cos(a),R=sin(a)
   for(let k=0;k<len;k++){
    const angle=TAU*k/len,X=R*cos(angle),Z=R*sin(angle)
    const s=kind===2?1+.094*cos(X*4+Y*5+index)*sin(Z*5+index)+.039*cos(X*7+Z*9)+.022*sin(X*11+Y*22-Z*9.1):1
    const w=kind===2?1.18:1
    this.put(x+X*r*w*s,y+Y*r*sy*s,z+Z*r*s,X/w,Y/sy,Z,kind,index)
    if(j){const id=start+j*len,prev=(k+1)%len;this.join(id-len+k,id-len+prev,id+k,id+prev)}
   }
  }
 }
 jet(f,side){
  const n=f.i===3?144:52,m=f.band?154:99,start=this.count,t=f.clock
  const w=f.p.noise*.01*(1-.0072*f.p.mu),curtain=f.i===3
  let prevOpen=false
  for(let j=0;j<=m;j++){
   const s=j/m
   const [x,y,z,r,h,rot]=f.section(s,side)
   const phi=rot*.91
   const open=r>.0005
   const wave=f.band?4.8*(f.phase-1.22*s):8.3*(t-29*TICK*s)
   for(let k=0;k<n;k++){
    const a=k*TAU/n,ca=cos(a),sa=sin(a)
    const u=1+w*(.086*sin(3*a+wave)+.047*sin(5*a+1.66*wave)+.053*cos(wave*1.97-a*2)+.019*sin(a*5+wave*2.64))
    if(f.band){
     const stretch=1+.18*sin(wave+side*2)+.092*cos(wave*2.41+.84*side)+.058*sin(wave*4.6-1.6*side)
     const A=ca*r*u*stretch,B=sa*h*u/stretch
     this.put(x,y+A*cos(phi)-B*sin(phi),z+A*sin(phi)+B*cos(phi),0,1,0,1,s)
    }else if(curtain){
     const channel=ca+.022*sin(ca*7.2+wave*.27)+.017*sin(4.1*ca+wave*.49)
     const ripples=w*(.037*sin(8.3*channel+wave*.38+.7*cos(13.6*channel+wave*.19))
       +.012*cos(27*channel+.61*wave+.79*sin(ca*17.2+wave*.22))
       +.031*cos(4.7*channel+wave*.23)+.004*sin(48*channel+.74*wave))
     // A sheet collects liquid into thicker rims at its free edges.
     const lip=1+2.7*exp(-11*sa*sa)
     const flare=(.079+.026*sin(17*ca+wave*.72)+.017*sin(30*ca+1.13*wave))*exp(-32*(y-.09)**2)
     this.put(x+ca*r*(1+w*.014*sin(wave+ca*5)),y-.034-.21*exp(-8*y),z+sa*(h*u*lip+flare)+ripples,0,1,0,1,s)
    }else{
     const flare=(f.i===6?.057:.09)*exp(-34*(y-.065)**2)
     const A=r*u+flare*(1+.13*sin(a*5+wave)+.078*cos(a*8+.83*wave))
     this.put(x+ca*A,y-.044-.21*exp(-8*y),z+sa*A,0,1,0,1,s)
    }
    if(j&&open&&prevOpen){
     const base=start+j*n,next=(k+1)%n
     this.join(base-n+k,base-n+next,base+k,base+next)
    }
   }
   prevOpen=open
  }
  const d=this.data
  for(let j=0;j<=m;j++)for(let k=0;k<n;k++){
   const base=start+j*n,i=(base+k)*8
   const a=(base+(k+1)%n)*8,b=(base+(k+n-1)%n)*8,c=i+(j===m?0:n*8),e=i-(j?8*n:0)
   const ax=d[a]-d[b],ay=d[a+1]-d[b+1],az=d[a+2]-d[b+2]
   const bx=d[c]-d[e],by=d[c+1]-d[e+1],bz=d[c+2]-d[e+2]
   const xx=ay*bz-az*by,yy=az*bx-ax*bz,zz=ax*by-ay*bx
   const scale=1/max(.000001,sqrt(xx*xx+yy*yy+zz*zz))
   d[i+3]=xx*scale;d[i+4]=yy*scale;d[i+5]=zz*scale
  }
 }
 // Construct one continuous tube from the in-flight core to the deposited
 // tail. Parallel transport of the cross-section avoids seams at the bend.
 folds(f){
  const curve=[],n=36
  const visc=f.coil
  for(let k=0;k<=67;k++){
   const s=k*.828/67,[x,y,z,r]=f.section(s)
   curve.push([x,y-.142,z,r])
  }
  for(let j=0;j<f.turns.length;j++){
   const [x,z,r,cx,cz]=f.turns[j],age=j/164
   // Surface tension damps the small angular jitter of sparse sections.
   const a=4.1*(f.clock-.45-j/60)
   const k=.87+1.19*age
   const dx=(x-cx)*.55+.087*visc*cos(a),dz=(z-cz)*.55+.087*visc*sin(a)
   const y=.317*(1-age)**1.43-.062*age-(1-visc)*min(.53,j*.086)
   curve.push([cx+dx*k,y,cz+dz*k,
    r*(.94+.58*age+.38*(1-visc)*exp(-y*y/.017))*min(1,(1-age)*8)])
  }
  for(let iter=0;iter<3;iter++){
   const prev=curve.slice()
   for(let j=1;j<curve.length-1;j++){
    const c=prev[j].slice()
    const reach=j<58?1:6
    for(let k=0;k<4;k++){
     if(k===3&&!c[k])continue
     let w=0,sum=0
     for(let i=max(0,j-reach);i<=min(curve.length-1,j+reach);i++){
      const a=reach+1-abs(i-j)
      if(!prev[i][3])continue
      sum+=prev[i][k]*a;w+=a
     }
     if(w)c[k]=sum/w
    }
    curve[j]=c
   }
  }
  let prior=-1,ux=1,uy=0,uz=0
  for(let j=0;j<curve.length;j++){
   const a=curve[max(0,j-1)],b=curve[min(j+1,curve.length-1)],q=curve[j]
   if(q[3]<.002){prior=-1;continue}
   const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=max(.00001,Math.hypot(dx,dy,dz))
   const tx=dx/len,ty=dy/len,tz=dz/len
   const d=ux*tx+uy*ty+uz*tz
   ux-=d*tx;uy-=d*ty;uz-=d*tz
   const w=max(.000001,Math.hypot(ux,uy,uz));ux/=w;uy/=w;uz/=w
   const vx=ty*uz-tz*uy,vy=tz*ux-tx*uz,vz=tx*uy-ty*ux
   const base=this.count
   for(let k=0;k<n;k++){
    const ang=k*TAU/n,U=cos(ang),V=sin(ang),r=q[3]
    const X=U*ux+V*vx,Y=U*uy+V*vy,Z=U*uz+V*vz
    this.put(q[0]+X*r,q[1]+Y*r,q[2]+Z*r,X,Y,Z,5,j/curve.length)
    if(prior>=0&&len<.64){
     const next=(k+1)%n
     this.join(prior+k,prior+next,base+k,base+next)
    }
   }
   prior=base
  }
 }
 // A short-lived ejecta sheet rolls up at the edge, followed by the
 // central return jet. Impact time and position come from falling drops.
 crown(f,mark){
  const age=(f.clock-mark.t)/.53,mu=f.p.mu*.01
  const energy=clamp(mark.r/.152,.47,1.5)*(1-.77*mu)
  const rise=Math.pow(max(0,sin(Math.PI*min(1,age*1.68))),1.2)
  if(rise>.001){
   const n=144,start=this.count
   const border=a=>.52+.26*sin(11*a+mark.t+sin(4*a)*.71)+.164*cos(7*a-mark.t)+.074*sin(21*a)
   const base=(mark.r*.85+.505*sqrt(age))*(.82+.18*energy)
   for(let j=0;j<=24;j++){
    const u=min(1,(12-abs(j-12))/10)
    const roll=Math.PI*clamp((j-10)/4,0,1)
    for(let k=0;k<n;k++){
     const a=k*TAU/n,dx=cos(a),dz=sin(a)
     const ridge=border(a)
     const lip=.019*rise*energy*(.55+.79*ridge)
     const h=energy*rise*(.105+.201*ridge**3+.036*ridge)
     const foot=(.135+.025*ridge)*(1-u)**2.55
     const flare=(.077+.052*ridge)*u*u*rise
     const radius=base+flare+(.024*ridge+.012*sin(4*a+age*6))*rise+(foot+lip)*cos(roll)
     const y=-.059+u*(.056+h)+lip*sin(roll)
     // The outside and inside bend into the pool, meeting at a round edge.
     const radial=cos(roll)
     const ny=sin(roll)+(2.55*(.135+.025*ridge)*(1-u)**1.55-radial*2*(.077+.052*ridge)*u*rise)/(.056+h)
     const slope=(border(a+.012)-border(a-.012))*.7*u*rise
     this.put(mark.x+dx*radius,y,mark.z+dz*radius,dx*radial+slope*dz,ny,dz*radial-slope*dx,3,age)
     if(j){
      const base=start+j*n,next=(k+1)%n
      this.join(base-n+k,base-n+next,base+k,base+next)
     }
    }
   }
  }
  if(age>.33){
   const impulse=sin(Math.PI*(age-.33)/.67)**2,peak=impulse*energy*.40
   const n=36,base=this.count
   for(let j=0;j<=20;j++){
    const u=j/20
    const r=(.245*(1-u)**3+.043+.026*sin(2.5*u))*sqrt(impulse)
    for(let k=0;k<n;k++){
     const a=TAU*k/n
     this.put(mark.x+cos(a)*r,peak*u-.075*(1-u),mark.z+sin(a)*r,cos(a),1.84*(1-u)**2,sin(a),3,age)
     if(j){
      const m=base+j*n,next=(k+1)%n
      this.join(m-n+k,m-n+next,m+k,m+next)
     }
    }
   }
   this.ball(mark.x,peak,mark.z,.065*sqrt(impulse),1.13,3,24,14)
  }
 }
 update(f){
  this.count=this.total=0
  if(!f.band)this.pool(f)
  else{
   // A backing card is rendered inside the framebuffer for capture too.
   this.put(-1,-1,0,0,0,1,4,0);this.put(1,-1,0,0,0,1,4,0)
   this.put(-1,1,0,0,0,1,4,0);this.put(1,1,0,0,0,1,4,0)
   this.join(0,1,2,3)
  }
  for(let j=0;j<f.rocks.length;j++){
   const [x,z,r]=f.rocks[j]
   this.ball(x,-r*.23,z,r,.83,2,58,31,j)
  }
  this.filmOffset=this.total
  const coiled=f.i===6
  if(coiled)this.folds(f)
  if(!f.band)for(const c of f.crowns)this.crown(f,c)
  if(!f.river&&f.i!==7&&!coiled){
   this.jet(f,0)
   if(f.band)this.jet(f,1)
  }
  for(const a of f.spray){
   const sy=a.big?1+.052*sin(a.age*30):1+abs(a.vy)*.17
   this.ball(a.x,a.y,a.z,a.r,sy,3,a.big?40:9,a.big?24:6,a.age)
  }
 }
}
