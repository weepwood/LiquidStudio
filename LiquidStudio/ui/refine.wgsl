// One-way nested particle/grid solve. A coarse marker supplies a moving
// reference frame. Children split its volume and carry their own affine velocity.
struct Parent {p:vec4f,v:vec4f}
struct Marker {p:vec4f,v:vec4f,cx:vec4f,cy:vec4f,cz:vec4f}
struct Sums {x:atomic<i32>,y:atomic<i32>,z:atomic<i32>,w:atomic<i32>}
struct Node {vel:vec4f,projected:vec4f}
@group(0) @binding(1) var<storage,read> parents:array<Parent>;
@group(0) @binding(2) var<storage,read> old:array<Marker>;
@group(0) @binding(3) var<storage,read_write> fine:array<Marker>;
@group(0) @binding(4) var<storage,read_write> sums:array<Sums>;
@group(0) @binding(5) var<storage,read_write> grid:array<Node>;
@group(0) @binding(6) var<storage,read_write> pa:array<f32>;
@group(0) @binding(7) var<storage,read_write> pb:array<f32>;
@group(0) @binding(8) var<storage,read_write> rhs:array<f32>;
@group(0) @binding(10) var priorField:texture_3d<f32>;
@group(0) @binding(9) var field:texture_storage_3d<rgba8unorm,write>;
fn cells()->u32{return u32(u.grid.x*u.grid.y*u.grid.z);}
fn address(i:vec3u)->u32{
 return i.x+u32(u.grid.x)*(i.y+i.z*u32(u.grid.y));
}
fn lattice(p:vec3f)->vec3f{
 return clamp(worldGrid(p)-.5,vec3f(1.001),u.grid.xyz-2.001);
}
fn offset(k:u32)->vec3u{return vec3u(k&1,(k>>1)&1,k>>2);}
fn bound(v:vec3f,limit:f32)->vec3f{return v*min(1.,limit*inverseSqrt(dot(v,v)+1e-10));}
@compute @workgroup_size(128)
fn scatter(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(i>=u32(u.size.z)){return;}
 let step=u32(u.size.w);
 let q=parents[i/step];
 let k=i%step;
 let spacing=select(.0496,.0625,q.p.w>.7);
 let jitter=vec3f(hash(i/step*311u),hash(i/step*193u),hash(i/step*133u))-.5;
 var oct=offset(k);
 if(step==4){oct.z=oct.x^oct.y;}
 let rest=(vec3f(oct)-.5+.16*jitter)*spacing;
 let mass=q.p.w/u.size.w;
 var m:Marker;
 var dx=rest;
 var v=q.v.xyz;
 if(q.v.w>=0. && u.info.y>0.){
  m=old[u32(q.v.w)*step+k];
  // p.xyz stores position relative to the coarse centre between steps.
  dx=mix(bound(m.p.xyz,.092),rest,.058+.11*u.motion.x);
  v+=bound((m.v.xyz-q.v.xyz)*.46,.038);
 }
 let p=q.p.xyz+dx;
 m.p=vec4f(p,mass);
 m.v=vec4f(v,0.);
 fine[i]=m;
 let g=lattice(p);
 let f=fract(g);
 for(var j=0u;j<8;j++){
  let corner=offset(j);
  let delta=vec3f(corner)-f;
  let w=1.-abs(delta);
  let a=mass*(w.x*w.y*w.z);
  let vc=v+vec3f(dot(m.cx.xyz,delta),dot(m.cy.xyz,delta),dot(m.cz.xyz,delta));
  let fixed=vec4i(round(vec4f(vc,1.)*a*1048576.));
  let b=address(vec3u(g)+corner);
  atomicAdd(&sums[b].x,fixed.x);atomicAdd(&sums[b].y,fixed.y);
  atomicAdd(&sums[b].z,fixed.z);atomicAdd(&sums[b].w,fixed.w);
 }
}
@compute @workgroup_size(128)
fn normalizeGrid(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=cells()){return;}
 let w=f32(atomicLoad(&sums[i].w));
 var v=vec3f(0.);
 if(w>12.){
  v=vec3f(f32(atomicLoad(&sums[i].x)),f32(atomicLoad(&sums[i].y)),f32(atomicLoad(&sums[i].z)))/w;
 }
 grid[i].vel=vec4f(v,w/1048576.);
 pa[i]=0.;
}
fn idx(i:u32)->vec3u{
 let n=vec3u(u.grid.xyz);return vec3u(i%n.x,i/n.x%n.y,i/(n.x*n.y));
}
fn borders(i:u32)->bool{
 let p=idx(i);return any(p==vec3u(0))||any(p>=vec3u(u.grid.xyz)-1);
}
@compute @workgroup_size(128)
fn divergence(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=cells()){return;}
 let v=grid[i].vel;
 if(v.w<.042||borders(i)){rhs[i]=0.;return;}
 let y=u32(u.grid.x);let z=y*u32(u.grid.y);
 let div=grid[i+1].vel.x-v.x+grid[i+y].vel.y-v.y+grid[i+z].vel.z-v.z;
 let targetMass=pow(8.*u.grid.w,3.);
 rhs[i]=clamp((v.w/targetMass-1.04)*.016,0.,.038)-div;
}
// Two disjoint pressure buffers. Air is a Dirichlet boundary.
@compute @workgroup_size(128)
fn poisson(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=cells()){return;}
 let r=rhs[i];if(r==0.){pb[i]=0.;return;}
 let y=u32(u.grid.x);let z=y*u32(u.grid.y);
 let next=(pa[i-1]+pa[i+1]+pa[i-y]+pa[i+y]+pa[i-z]+pa[i+z]+r)/6.;
 pb[i]=mix(pa[i],clamp(next,-.014,.039),.82);
}
@compute @workgroup_size(128)
fn projectGrid(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=cells()){return;}
 let y=u32(u.grid.x);let z=y*u32(u.grid.y);
 let b=grid[i].vel;
 var v=b.xyz;
 if(b.w>.00001&&!borders(i)){
  let lap=(grid[i-1].vel.xyz+grid[i+1].vel.xyz+grid[i-y].vel.xyz+grid[i+y].vel.xyz+grid[i-z].vel.xyz+grid[i+z].vel.xyz)/6.;
  v=mix(v,lap,.37*u.motion.x)+vec3f(pa[i-1],pa[i-y],pa[i-z])-pa[i];
 }
 grid[i].projected=vec4f(v,0.);
}
@compute @workgroup_size(128)
fn gather(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=u32(u.size.z)){return;}
 var m=fine[i];
 let q=parents[i/u32(u.size.w)];
 let g=lattice(m.p.xyz);let f=fract(g);
 var pic=vec3f(0.);var change=vec3f(0.);
 var cx=vec3f(0.);var cy=vec3f(0.);var cz=vec3f(0.);
 for(var j=0u;j<8;j++){
  let corner=offset(j);let d=vec3f(corner)-f;
  let w=1.-abs(d);
  let a=w.x*w.y*w.z;
  let node=grid[address(vec3u(g)+corner)];
  let vel=node.projected.xyz;
  pic+=a*vel;change+=a*(vel-node.vel.xyz);
  let grad=(2.*vec3f(corner)-1.)*w.yzx*w.zxy;
  cx+=grad*vel.x;cy+=grad*vel.y;cz+=grad*vel.z;
 }
 let vel=mix(pic,m.v.xyz+change,.87-.67*u.motion.x);
 let affine=.82-.53*u.motion.x;
 // Relative advection transfers only unresolved motion, without applying
 // the parent displacement twice. Damping bounds slip in low-density cells.
 let slip=bound(vel-q.v.xyz,.037);
 let dx=bound(m.p.xyz-q.p.xyz+slip*min(1.8,u.info.z),.096);
 fine[i]=Marker(vec4f(dx,m.p.w),vec4f(q.v.xyz+slip,length(slip)),
  vec4f(bound(cx,.06)*affine,0.),vec4f(bound(cy,.06)*affine,0.),vec4f(bound(cz,.06)*affine,0.));
}
// Reconstruct the resolved volume and store density, compression and shear.
@compute @workgroup_size(128)
fn resolve(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=cells()){return;}
 let node=grid[i];
 let v=node.projected.xyz;
 let y=u32(u.grid.x);let z=y*u32(u.grid.y);
 var churn=0.;
 if(!borders(i)&&node.vel.w>.02){
  let a=grid[i+1].projected.xyz-grid[i-1].projected.xyz;
  let b=grid[i+y].projected.xyz-grid[i-y].projected.xyz;
  let c=grid[i+z].projected.xyz-grid[i-z].projected.xyz;
  churn=length(vec3f(b.z-c.y,c.x-a.z,a.y-b.x));
 }
 // Short history in world cells, never on the composited image. Retain
 // less at fast-moving fronts. Invalidate on changes of scene or topology.
 let coord=vec3i(idx(i));
 let next=clamp(vec4f(node.vel.w*.57/pow(8.*u.grid.w,3.),.5+pa[i]*11.,churn*7.,.5+v.y*1.9),vec4f(0.),vec4f(1.));
 let prior=textureLoad(priorField,coord,0);
 let keep=u.info.y*pow(mix(.72,.29,smoothstep(.012,.16,length(v))),max(1.,u.info.z));
 textureStore(field,coord,mix(next,prior,keep));
}
