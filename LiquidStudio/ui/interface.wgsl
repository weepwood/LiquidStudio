// Finite-depth free-surface response to resolved 3-D FLIP momentum.
// Distances are in scene units, velocities in scene units per second.
// Eight horizontal layers from a rigid bed to the free surface, dx = 0.05.
const N=16384u;
const TOP=114688u;
const dt=1./36.;
struct Node {vel:vec4f,projected:vec4f}
struct Load {force:vec4f,jet:vec4f}
struct Deposit {gas:atomic<u32>,impulse:atomic<u32>,foam:atomic<u32>,hits:atomic<u32>}
struct Tracer {p:vec4f,v:vec4f,phase:vec4f}
@group(0) @binding(1) var<storage,read> nodes:array<Node>;
@group(0) @binding(2) var<storage,read> gas:array<f32>;
@group(0) @binding(3) var<storage,read_write> film:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> load:array<Load>;
@group(0) @binding(5) var<storage,read_write> a:array<f32>;
@group(0) @binding(6) var<storage,read_write> b:array<f32>;
@group(0) @binding(7) var<storage,read_write> tracers:array<Tracer>;
@group(0) @binding(8) var<storage,read_write> deposits:array<Deposit>;
@group(0) @binding(9) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(11) var<storage,read_write> jetIn:array<vec2f>;
@group(0) @binding(12) var<storage,read_write> jetOut:array<vec2f>;
@group(0) @binding(10) var<storage,read_write> current:array<vec4f>;
fn ij(k:u32)->vec2u{return vec2u(k%128u,(k/128u)%128u);}
fn xz(k:u32)->vec2f{return (vec2f(ij(k))-64.)*.05;}
fn slot(p:vec2f)->u32{
 let c=vec2u(clamp(round(p*20.)+64.,vec2f(1.),vec2f(126.)));
 return c.x+128u*c.y;
}
fn border(k:u32)->bool{
 let q=ij(k);return any(q==vec2u(0))||any(q==vec2u(127));
}
fn limit2(v:vec2f,r:f32)->vec2f{return v*min(1.,r*inverseSqrt(dot(v,v)+1e-9));}
fn layer(x:vec2u,y:u32)->Node{return nodes[x.x+72u*(y+40u*x.y)];}
fn net(x:vec2u)->vec4f{
 // Vertical incident momentum density and displaced surface velocity.
 var down=0.;var avg=vec3f(0.);var mass=.0;
 for(var y=4u;y<=10u;y++){
  let node=layer(x,y);
  let w=min(1.,node.vel.w*2.26);
  let v=mix(node.vel.xyz,node.projected.xyz,.72);
  let head=max(0.,-v.y-.026);
  if(y>=6u){down=max(down,w*head*head*31.);}
  if(y<=7u){avg+=w*node.projected.xyz;mass+=w;}
 }
 return vec4f(avg*36./max(.9,mass),min(1.15,down));
}
fn wind(p:vec3f)->vec3f{
 // Trilinear sampling for bubbles throughout the water column.
 let g=clamp(worldGrid(p)-.5,vec3f(1.),vec3f(69.99,37.99,69.99));
 let f=fract(g);var v=vec3f(0.);var m=0.;
 for(var i=0u;i<8u;i++){
  let d=vec3u(i&1u,(i>>1u)&1u,i>>2u);
  let q=vec3u(g)+d;
  let w=1.-abs(vec3f(d)-f);
  let node=layer(q.xz,q.y);
  let weight=w.x*w.y*w.z*min(1.,3.1*node.vel.w);
  v+=node.projected.xyz*weight;m+=weight;
 }
 return 36.*v/max(.21,m);
}
@compute @workgroup_size(128)
fn vent(@builtin(global_invocation_id) id:vec3u){
 let j=id.x*5u;if(id.x>=u32(u.info.x)){return;}
 let p=vec3f(gas[j],gas[j+1],gas[j+2]);
 if(any(abs(p.xz)>vec2f(3.12))||p.y<-.34||p.y>.115){return;}
 let r=gas[j+4];let k=slot(p.xz);
 let air=r*r*exp(-8.*abs(p.y-film[k].x));
 atomicAdd(&deposits[k].gas,u32(8192.*air));
}
@compute @workgroup_size(128)
fn sampleLoad(@builtin(global_invocation_id) id:vec3u){
 let k=id.x;
 let pos=xz(k);
 let g=worldGrid(vec3f(pos.x,0.,pos.y)).xz-.5;
 let q=vec2u(g);let f=fract(g);
 let v=mix(mix(net(q),net(q+vec2u(1,0)),f.x),mix(net(q+vec2u(0,1)),net(q+vec2u(1)),f.x),f.y);
 let measured=f32(atomicLoad(&deposits[k].gas))/8192.;
 let prior=load[k];
 let smoothed=mix(prior.force,v,vec4f(.31,.31,.31,.26));
 load[k]=Load(smoothed,vec4f(v.w-smoothed.w,mix(prior.jet.y,measured,.29),v.xz));
}
fn grad(k:u32)->vec2f{
 return vec2f(load[k+1].force.w-load[k-1].force.w,load[k+128].force.w-load[k-128].force.w);
}
// Conservative upwind transport of horizontal impulse released at a
// plunging front. The resulting convergence loads the 3D potential solve.
// Forward remap a full vector onto its four receiving cells. The extra
// isotropic stencil spreads unresolved pressure instead of favouring axes.
fn weight(off:vec2f)->f32{
 let w=max(vec2f(0.),1.-abs(off));return w.x*w.y;
}
fn smoothGrad(i:u32)->vec2f{
 if(any(ij(i)<vec2u(2))||any(ij(i)>vec2u(125))){return grad(i);}
 return .4*grad(i)+.15*(grad(i+128)+grad(i-128)+grad(i-1)+grad(i+1));
}
@compute @workgroup_size(128)
fn runoff(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(border(i)){jetOut[i]=vec2f(0.);return;}
 var adv=vec2f(0.);var filterV=vec2f(0.);
 for(var z=-1;z<=1;z++){for(var x=-1;x<=1;x++){
  let v=jetIn[u32(i32(i)+x+128*z)];
  let d=vec2f(f32(x),f32(z));
  adv+=v*weight(d+.48*v);
  filterV+=v*select(.0625,select(.125,.25,x==0&&z==0),x==0||z==0);
 }}
 let ff=load[i].force;
 let source=-smoothGrad(i)*1.37+limit2(ff.xz,.74)*min(.53,ff.w);
 let viscosity=.95-.28*u.motion.x;
 let v=mix(adv,filterV,.29+.22*u.motion.x);
 jetOut[i]=limit2(v*viscosity+source*(1.-u.motion.x*.77),1.56);
}
fn divergenceAt(i:u32)->f32{
 return jetOut[i+1].x-jetOut[i-1].x+jetOut[i+128].y-jetOut[i-128].y;
}
@compute @workgroup_size(128)
fn forceSurface(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(border(i)){b[TOP+i]=0.;current[i]=vec4f(0.);return;}
 let f=film[i];let w=load[i].force;
 let lap=film[i+1].x+film[i-1].x+film[i+128].x+film[i-128].x-4.*f.x;
 let mu=u.motion.x;
 let gain=(1.-.74*mu)*(.38+1.07*u.motion.w);
 let dv=.5*(load[i+1].force.x-load[i-1].force.x+load[i+128].force.z-load[i-128].force.z);
 let strain=length(grad(i));
 let up=clamp(w.y,-.9,.87);
 var div=divergenceAt(i);
 if(all(ij(i)>vec2u(1))&&all(ij(i)<vec2u(126))){
  div=.36*div+.16*(divergenceAt(i+1)+divergenceAt(i-1)+divergenceAt(i+128)+divergenceAt(i-128));
 }
 let meet=max(0.,-div);
 let jet=load[i].jet;
 let shear=length(jet.zw-w.xz);
 let dynamic=clamp(.051*w.w+.129*jet.x-.046*up+.031*dv-.148*meet
   -.019*min(1.,shear)*min(1.,strain+meet),-.124,.151)*u.flux.w;
 // Linearised dynamic boundary condition, gravity plus capillarity and
 // the momentum flux normal to the measured fluid interface.
 let psi=f.y*(.971-.16*mu)+dt*(.205*lap-10.98*(f.x+gain*dynamic));
 b[TOP+i]=clamp(psi,-.21,.21);
 let outward=jetOut[i]*1.19;
 let transport=limit2(w.xz+outward,2.55);
 let crest=clamp(strain*1.08+max(.0,up-.049)*.73+.31*max(0.,abs(dv)-.081)+meet*.96,0.,1.6);
 current[i]=vec4f(transport,crest,w.w);
}
@compute @workgroup_size(128)
fn extend(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(i>=TOP){b[i]=a[i];return;}
 if(border(i)){b[i]=0.;return;}
 let bed=select(i-N,i,i<N);
 let val=(a[i-1]+a[i+1]+a[i-128]+a[i+128]+a[bed]+a[i+N])/6.;
 b[i]=mix(a[i],val,.84);
}
// Evolve secondary phases in world space. A tracer represents a small spray
// or bubble population. It has no independent mass in the primary solve.
@compute @workgroup_size(128)
fn transport(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;var q=tracers[i];
 let mu=u.motion.x;
 let seed=i*43217u+u32(u.hydro.x)*727291u;
 if(q.v.w<=0.){
  let k=(i+u32(u.hydro.x)*1327u)%N;
  if(border(k)||u.grade.z<.0001){return;}
  let v=current[k];let r=load[k];let surf=film[k].x;
  let gradP=grad(k);
  let power=clamp((v.z-.044)*(1.-.65*mu),0.,1.3);
  let trapped=min(1.,max(.0,r.jet.y-.009)*5.);
  let mixRate=(1.-.94*mu)*u.grade.z*smoothstep(.08,.72,u.flux.w);
  let spray=power*power*mixRate*(.086+.114*u.motion.y);
  let bubbles=(.14*power+.23*trapped+.024*v.w)*mixRate;
  let pick=hash(seed);
  if(pick>spray+bubbles){return;}
  let flying=pick<spray;
  let offset=vec2f(hash(seed+13),hash(seed+224))-.5;
  let pos=xz(k)+.05*offset;
  let radius=mix(.004,.023,pow(hash(seed+8),2.6))*select(.87,1.,flying);
  let push=limit2(-gradP*5.+v.xy,1.);
  let lateral=v.xy*.39+push*(.13+.53*hash(seed+17))+.36*offset;
  let energy=sqrt(max(0.,v.w)+.62*power);
  let rise=min(3.02,(.79+1.79*hash(seed+43))*energy*(1.-.55*mu));
  let start=select(-.032-hash(seed+81)*.13,.012,flying);
  let velocity=select(vec3f(v.x,-.225*energy,v.y),vec3f(lateral.x,rise,lateral.y),flying);
  q=Tracer(vec4f(pos.x,surf+start,pos.y,radius),vec4f(velocity,.49+hash(seed+7)*1.11),
   vec4f(select(2.,1.,flying),0.,0.,energy));
 }
 var p=q.p.xyz;var vel=q.v.xyz;
 var stage=q.phase.x;let old=stage;
 let k=slot(p.xz);let y=film[k].x;
 let rate=1.-.73*mu;
 if(stage==1.){
  // Air drag, gravity, impact and re-entrainment.
  let drag=.011/(.005+q.p.w);
  vel*=1./(1.+dt*drag*length(vel)*.29);
  p+=dt*vel-vec3f(0.,.5*10.98*dt*dt,0.);
  vel.y-=10.98*dt;
  let h=slot(p.xz);
  if(vel.y<0.&&p.y<=film[h].x+q.p.w*.24){
   let amount=min(1.5,-vel.y*q.p.w*q.p.w*q.p.w*42000.);
   atomicAdd(&deposits[h].impulse,u32(amount*65536.));
   atomicAdd(&deposits[h].hits,1u);
   stage=2.;p.y=film[h].x-.012;vel*=.32;
  }
 }else if(stage==2.){
  let carrier=wind(p);
  let buoy=(.31+q.p.w*14.)*rate;
  let drift=current[k].xy*exp(-6.*abs(y-p.y))*.6;
  vel=mix(vel,carrier+vec3f(drift.x,buoy,drift.y),.34+.36*mu);
  p+=dt*vel;
  if(p.y<-.344){p.y=-.344;vel.y=0.;}
  if(p.y>=film[slot(p.xz)].x-.004){stage=3.;}
 }else{
  let flow=current[k];
  let slope=vec2f(a[TOP+k+1]-a[TOP+k-1],a[TOP+k+128]-a[TOP+k-128])*10.;
  let advect=flow.xy+limit2(slope,1.25);
  vel=mix(vel,vec3f(advect.x,0.,advect.y),.31);
  p+=dt*vel;
  let h=slot(p.xz);
  p.y=film[h].x+.004;
  if(load[h].force.y<-.93&&flow.w>.28){stage=2.;p.y-=.03;}
 }
 if(stage!=old){q.phase.y=0.;}
 if(stage!=1.){
  let h=slot(p.xz);
  let w=exp(-7.2*abs(p.y-film[h].x));
  atomicAdd(&deposits[h].foam,u32(1024.*w*q.p.w/.013));
 }
 q.phase=vec4f(stage,q.phase.y+dt,q.phase.z+dt,q.phase.w);
 q.p=vec4f(p,q.p.w);q.v=vec4f(vel,q.v.w-dt*select(1.,1.54,stage==3.));
 if(any(abs(p.xz)>vec2f(3.104))||q.v.w<=0.){q=Tracer();}
 tracers[i]=q;
}
@compute @workgroup_size(128)
fn integrate(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(border(i)){film[i]=vec4f(0.);return;}
 let surf=film[i];let psi=a[TOP+i];
 let vy=(psi-a[TOP+i-N])*20.;
 let d=f32(atomicLoad(&deposits[i].impulse))/65536.;
 let f=f32(atomicLoad(&deposits[i].foam))/1024.;
 let damping=.987-.066*u.motion.x-.053*(1.-u.flux.w)-.10*smoothstep(.082,.16,abs(surf.x))-.31*smoothstep(2.3,3.16,max(abs(xz(i).x),abs(xz(i).y)));
 let foam=min(1.,.79*surf.w+.14*f+.21*load[i].jet.y);
 // A very steep crest sheds energy. Apply a continuous nonlinear drag
 // to both the surface excursion and the corresponding potential instead
 // of cutting a flat top out of the largest impact waves.
 let predicted=damping*(surf.x+dt*vy-.045*min(1.35,d));
 let breaking=max(0.,abs(predicted)-.102);
 let loss=1./(1.+47.*breaking*breaking);
 let height=predicted*loss;
 film[i]=vec4f(clamp(height,-.18,.18),psi*damping*loss,vy*loss,foam);
}
@compute @workgroup_size(128)
fn publish(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 let cell=vec2i(ij(i));
 if(border(i)){textureStore(result,cell,vec4f(0.));return;}
 let h=film[i];let l=film[i-1];let r=film[i+1];let f=film[i-128];let z=film[i+128];
 let nw=film[i-129];let ne=film[i-127];let sw=film[i+127];let se=film[i+129];
 let lap=l+r+f+z-4.*h;
 let slope=vec2f((l.x-r.x)*6.+(nw.x+sw.x-ne.x-se.x)*2.,(f.x-z.x)*6.+(nw.x+ne.x-sw.x-se.x)*2.);
 let foam=.39*h.w+.1525*(l.w+r.w+f.w+z.w);
 textureStore(result,cell,vec4f(h.x+.104*lap.x,slope,foam));
}

struct Parent {p:vec4f,v:vec4f}
struct Marker {p:vec4f,v:vec4f,cx:vec4f,cy:vec4f,cz:vec4f}
@group(0) @binding(13) var<storage,read> parents:array<Parent>;
@group(0) @binding(14) var<storage,read> fine:array<Marker>;
@compute @workgroup_size(128)
fn shed(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;var q=tracers[i];
 if(q.v.w<=0.){
  if(i>=u32(u.size.z)||u.grade.z==0.){return;}
  let m=fine[i];
  let v=m.v.xyz*36.;
  let strain=length(m.cy.xyz)+length(m.cz.xyz);
  let energy=length(v.yz)*.26+strain*7.+m.v.w*4.;
  let seed=i*43219u+u32(u.hydro.x)*17891u;
  if(hash(seed)>max(0.,energy-.57)*.009*u.grade.z*(1.-.84*u.motion.x)){return;}
  let pos=parents[i/u32(u.size.w)].p.xyz+m.p.xyz;
  q=Tracer(vec4f(pos,.006+.011*hash(seed+1)),vec4f(v,.16+.41*hash(seed+3)),vec4f(1.,0.,0.,energy));
 }
 let v=(q.v.xyz-vec3f(0,10.98*dt,0))*.992;
 q.p=vec4f(q.p.xyz+v*dt,q.p.w);
 q.v=vec4f(v,q.v.w-dt);q.phase.y+=dt;
 if(q.v.w<=0.){q=Tracer();}
 tracers[i]=q;
}

// Only requested in the diagnostic view. Four small counters are copied
// asynchronously. Rendering never waits for a readback.
@group(0) @binding(15) var<storage,read_write> tally:array<atomic<u32>,4>;
@compute @workgroup_size(128)
fn census(@builtin(global_invocation_id) id:vec3u){
 let q=tracers[id.x];
 if(q.v.w>0.){atomicAdd(&tally[u32(q.phase.x)],1u);}
}
