@group(0) @binding(1) var linearS:sampler;
@group(0) @binding(2) var pool:texture_2d<f32>;
@group(0) @binding(3) var volume:texture_3d<f32>;
@group(0) @binding(4) var wrapS:sampler;
@group(0) @binding(5) var noiseTex:texture_2d<f32>;
@group(0) @binding(6) var env:texture_2d<f32>;
@group(0) @binding(7) var bed:texture_2d<f32>;
@group(0) @binding(8) var rock:texture_2d<f32>;
@group(0) @binding(9) var rear:texture_2d<f32>;
@group(0) @binding(10) var baseMap:texture_2d<f32>;
@group(0) @binding(11) var liveMap:texture_2d<f32>;
@group(0) @binding(12) var pastMap:texture_2d<f32>;
struct Tracer {p:vec4f,v:vec4f,phase:vec4f}
@group(0) @binding(13) var<storage,read> tracers:array<Tracer>;
fn relief(p:vec2f)->vec4f{
 let uv=p/6.4+vec2f(64.5/128.);
 let q=textureSampleLevel(liveMap,linearS,uv,0.);
 let old=textureSampleLevel(pastMap,linearS,uv,0.);
 return mix(old,q,u.hydro.z)*u.hydro.y;
}
@group(0) @binding(14) var bubbles:texture_2d<f32>;
const white=vec3f(1.);
const cold=vec3f(.62,.866,1.);
const warm=vec3f(1.,.827,.59);
fn sq(a:f32)->f32{return a*a;}
fn strip(a:f32,w:f32)->f32{return exp(-sq(a/w));}
fn norm(v:vec3f)->vec3f{return v*inverseSqrt(max(1.e-10,dot(v,v)));}
fn sat(x:f32)->f32{return clamp(x,0.,1.);}
fn noise(q:vec2f)->vec4f{return textureSampleLevel(noiseTex,wrapS,q/256.,0.)-.5;}
fn field(p:vec3f)->vec4f{
 let g=worldGrid(p);
 let uv=clamp(g,vec3f(.5),u.grid.xyz-.5)/vec3f(textureDimensions(volume));
 return textureSampleLevel(volume,linearS,uv,0.);
}
fn sky(ray:vec3f)->vec3f{
 let s=i32(u.scene.x);
 let angle=u.optics.y;
 let d=vec3f(cos(angle)*ray.x+sin(angle)*ray.z,ray.y,cos(angle)*ray.z-sin(angle)*ray.x);
 let x=d.x;let y=d.y;let z=d.z;
 let uv=vec2f(.431+atan2(x,-z+.0000001)*.1591549,.5-asin(clamp(y,-1.,1.))*.31830989);
 let hdr=(exp2(textureSampleLevel(env,wrapS,uv,u.grade.y+select(.46,1.34,s>=2)).xyz*12.75)-1.)/12.;
 if(s<2){
  return min(hdr,vec3f(4.))*vec3f(.88,1.08,1.3)+.83*vec3f(.37,.58,.9)*smoothstep(.0,.7,y)+vec3f(39.,30.,21.)*exp(-1550.*max(.0,1.-dot(d,normalize(vec3f(.37,.83,-.83)))));
 }
 let t=smoothstep(-.55,.98,-z);
 let spot=strip(x-.43+.2*y,.36);
 var cool=cold;
 var sun=warm;
 var c=vec3f(.003,.006,.008)+.019*cold*(.5+.5*y);
 var reflection=hdr/(1.+.11*hdr)*vec3f(.43,.49,.53);
 if(s==4||s==7){
  let bright=.19+.62*strip(x+.21,.55);
  c+=vec3f(.85,.97,1.)*bright*t*(1.-.96*smoothstep(.32,.85,abs(x+.4*y)));
  c+=vec3f(.086,.14,.19)*(.36+.64*y);
  if(s==7){c=c*.27+vec3f(.02,.035,.065);}
 }else if(s==6||s==8){
  sun=vec3f(1.,.75,.39);cool=vec3f(1.,.92,.65);
  c+=t*sun*(.04+.44*strip(x+.32,.5)+.23*spot);
  reflection*=vec3f(1.,.75,.42);
 }else{
  c+=t*(.055*cold*spot+.006+.047*sun*strip(x+.56,.21));
  if(s==5){c+=vec3f(.008,.015,.019)*(.5-.5*x);}
 }
 if(s==2||s==3){
  c+=cold*.23*strip(x+.54-.26*y,.18)+vec3f(.92,.97,1.)*.64*strip(x-.21-.17*y,.055);
  sun=vec3f(1.,.898,.74);
 }
 if(s==4||s==5){
  c*=1.-.92*exp(-sq(sq((x+.48*y-.29)*4.7)));
  c+=vec3f(.99,.95,.84)*4.8*strip(x-.46-.23*y,.037);
 }
 c+=reflection*.45;
 c+=cool*(3.41*strip(x-.77-.22*y,.044)+.65*strip(y-.916+.2*x,.072))
   +sun*(3.67*strip(x+.69+.26*y,.073)+.97*strip(y+.39*x-.19,.043));
 c+=t*(.83*cool*strip(x+.31-.52*y,.143)+1.75*sun*strip(x-.42+.29*y,.055));
 return c;
}
fn fresnel(cosine:f32,eta:f32)->f32{
 let c=clamp(cosine,.00001,.99999);
 let a=1.-eta*eta*(1.-c*c);
 if(a<=0.){return 1.;}
 let b=sqrt(a);
 return .5*(sq((eta*c-b)/(eta*c+b))+sq((c-eta*b)/(c+eta*b)));
}
struct Inter {
 @builtin(position) ndc:vec4f, @location(0) p:vec3f, @location(1) n:vec3f,
 @location(2) data:vec4f, @location(3) @interpolate(flat) kind:i32
}
fn depth(p:vec3f)->f32{return dot(p-vec3f(0,u.axis.w,0),u.axis.xyz);}
fn plane(q:vec2f)->vec4f{return textureSampleLevel(pool,linearS,q,0.);}
@vertex fn surfaceVertex(@location(0) pos:vec3f,@location(1) normal:vec3f,@location(2) attr:vec2f)->Inter{
 var o:Inter;
 var p=pos;var n=norm(normal);let kind=i32(attr.x+.5);
 o.kind=kind;o.data=vec4f(attr.y,0.,0.,0.);
 if(kind==4){o.ndc=vec4f(pos.xy,.9999,1.);o.p=pos;o.n=n;return o;}
 let s=i32(u.scene.x);
 let t=u.scene.z;
 let visc=1.-.86*u.motion.x;
 let a=select(0.,1.,u.size.z>0.);
 if(kind==0){
  let coord=.5+p.xz/6.5;
  let feather=1.-smoothstep(2.32,2.965,max(abs(p.x),abs(p.z)));
  let h=plane(coord);
  let e=vec2f(1./65.,0.);
  let slope=vec2f(plane(coord-e).x-plane(coord+e).x,plane(coord-e.yx).x-plane(coord+e.yx).x);
  let local=select(.38+.62*exp(-.76*length(p.xz-u.hit.xy)),1.,s<2||s==7);
  let gain=u.hit.w*feather*.65*local;
  let k=field(p-vec3f(0,.08,0));
  let delta=(k.x-.24)*.041+(k.y-.5)*.039;
  let hydro=relief(p.xz);
  p.y+=gain*(h.x-128./255.+delta*a)+hydro.x;
  n=normal+vec3f(slope.x,0,slope.y)*gain*5.+vec3f(hydro.y,0,hydro.z);
  o.data=vec4f(hydro.w+.36*feather*h.y*u.flux.w,(h.zw-128./255.)*2.43*feather*u.flux.w,k.z*feather*a*u.flux.w);
 }else if(kind==1||kind==5){
  let band=s==4||s==5;
  let uv=select(vec2f(p.x+.74*p.z,p.y+2.32*t),vec2f(p.y+.68*p.z,p.x-3.17*u.flux.x),band);
  let q=uv*vec2f(7.2,1.61);
  let a1=noise(q+noise(q*.41).xy);
  let a2=noise(q*2.61+a1.zw*.72);
  let phase=sin(dot(uv,vec2f(11.5,4.13))+a1.y);
  let v=field(p)*a;
  let distort=select(select(.021,.027,s==3),.052,band);
  let micro=(a1.x+.34*a2.y+.38*phase)*distort*(.6+u.motion.y)*visc;
  p+=n*(micro+(.021*(v.x-.23)+.008*(v.y-.5))*a*visc);
  o.data.w=v.z;
 }
 var ndc=project(p);
 if(u.info.w>0.){
  let i=u32(u.scene.w)+1u;
  let angle=2.39996*f32(i);let disc=vec2f(cos(angle),sin(angle))*sqrt(fract(.75487766*f32(i)));
  let jitter=vec2f(hash(i*71),hash(i*213))-.5;
  let uv=ndc.xy+(jitter+disc*(depth(p)-u.focus.x)*u.focus.y*2.25)*2./u.size.xy;
  ndc=vec3f(uv,ndc.z);
 }
 o.ndc=vec4f(ndc,1.);o.p=p;o.n=n;
 return o;
}
fn waterNormal(i:Inter)->vec3f{
 let p=i.p;let s=i32(u.scene.x);let band=s==4||s==5;
 let t=u.scene.z;let rate=u.motion.z;
 let mu=1.-.88*u.motion.x;
 let amplitude=u.motion.y;
 var n=norm(i.n);
 let g=norm(cross(dpdx(p),dpdy(p)));
 let outward=select(-g,g,dot(g,n)>0.);
 if(i.kind==0){
  let rough=length(n.xz);
  let phase=u.flux.x;
  let flow=vec2f(.22,-1.)*phase*select(.48,1.11,s==1);
  let rel=p.xz-u.hit.xy;
  let delta=vec2f(select(rel.x,sign(rel.x)*max(abs(rel.x)-u.hit.z,0.),s==3),rel.y);
  let dist=length(delta);
  let direction=delta/max(.001,dist);
  let reach=exp(-1.72*dist);
  let q=p.xz-.105*i.data.yz+select(vec2f(0.),flow,s<2);
  let a=noise(q*5.1+vec2f(1.14,-.71)*t*.43);
  let b=noise(q*13.4+.64*a.xy-.18*flow+.51*t);
  let c=noise(q*24.3+.84*a.zw-.71*t);
  var wave=a.xy+.52*b.zw+.19*c.xy;
  let e=vec3f(.064,0,0);
  let fine=vec2f(field(p-e).x-field(p+e).x,field(p-e.zyx).x-field(p+e.zyx).x);
  let resolved=select(0.,u.hit.w,u.size.z>0.)*(1.-smoothstep(2.3,2.96,max(abs(p.x),abs(p.z))));
  if(s<2){
   let v=vec2f(sin(28.*q.x+8.4*q.y+2.7*a.x),sin(23.*q.y-11.*q.x+2.4*b.z));
   let wake=smoothstep(.06,.39,rough+.41*i.data.x);
   wave=wave*(.28+.22*wake)+.102*v+.10*a.wz;
   wave*=min(1.6,rate);
  }else{
   // Geometric ripples come from the depth solve. Microfacet variance
   // follows the current slope and the local population of entrained air.
   wave*=(.019+.56*rough+.85*i.data.x)*u.flux.w;
  }
  let weight=select(.40+.60*exp(-.72*dist),1.,s<2);
  let ripple=mu*weight*(wave*amplitude+fine*resolved*.265);
  n=norm(n+vec3f(ripple.x,0,ripple.y));
 }else if(i.kind==1||i.kind==5){
  let q=select(vec2f(p.x+.71*p.z,p.y+2.32*t),vec2f(p.x-u.flux.x*3.17,p.y+.86*p.z),band);
  let speed=select(vec2f(10.,1.93),vec2f(1.69,11.),band);
  let a=noise(q*speed*.72);
  let b=noise(q*speed*1.69+a.zw*.75);
  let c=noise(q*speed*3.1+.55*b.xy);
  let e=vec3f(.061,0,0);
  let grad=vec3f(field(p-e).x-field(p+e).x,field(p-e.yxz).x-field(p+e.yxz).x,field(p-e.zyx).x-field(p+e.zyx).x);
  let warp=noise(q*select(vec2f(6.,2.),vec2f(2.,6.),band)+a.xy*.57);
  // Long capillary streaks stay coherent as the sheet turns. Across-flow
  // detail can be fine without moving several noise cells in one frame.
  let striation=noise(q*select(vec2f(29.,2.6),vec2f(2.4,26.),band)+.9*a.zw);
  let micro=a.xyz+.42*striation.yzx+.43*b.yzx+.19*c.zxy+.51*warp.zwy+select(vec3f(0.),.72*grad,u.size.z>0.);
  let v=select(select(.42,.48,s==3),.70,band);
  let amp=(.45+amplitude*1.37)*mu*select(v,.19,i.kind==5);
  let det=select(.069,.118,band||s==3);
  n=norm(mix(n,outward,det*mu)+amp*micro);
  if(!band&&i.kind==1){
   let wet=1.-smoothstep(.015,.215,p.y);
   let d=noise(p.xz*vec2f(16.,19.)+t).xyz;
   n=norm(n+wet*(vec3f(0.,.92,0.)+d*1.14)*mu);
  }
 }else if(i.kind==2){
  let uv=(p.xz+p.y*vec2f(.39,-.62))*.47;
  let Tex=textureSampleLevel(rock,wrapS,uv,.25).g;
  let d=vec2f(.0013,0.);
  let b=vec3f(Tex-textureSampleLevel(rock,wrapS,uv+d,.25).g,0.,Tex-textureSampleLevel(rock,wrapS,uv+d.yx,.25).g);
  n=norm(n+b*1.48+noise(uv*92.).xyz*.17);
 }
 return n;
}
@fragment fn exitFragment(i:Inter)->@location(0) vec4f{
 // Resolve far surface in camera space even for twisted sheets.
 let n=waterNormal(i);
 return vec4f(select(-n,n,dot(n,u.axis.xyz)>0.),depth(i.p));
}
fn backAt(p:vec3f)->vec4f{
 let uv=project(p).xy*vec2f(.5,-.5)+.5;
 let center=textureLoad(rear,clamp(vec2i(uv*u.size.xy),vec2i(0),vec2i(u.size.xy)-1),0);
 let filtered=textureSampleLevel(rear,linearS,uv,0.);
 // Bilinear subpixel normals within a surface, no leakage across open sky.
 return mix(filtered,center,smoothstep(.024,.096,abs(filtered.w-center.w)));
}
fn pigment(m:i32,river:bool,band:bool)->vec3f{
 if(m==1){return vec3f(1.92,6.26,16.86);}
 if(m==3){return vec3f(.28,1.11,7.23);}
 if(m==2){return vec3f(12.);}
 if(river){return vec3f(2.61,.92,.71);}
 if(band){return vec3f(1.82,.57,.41);}
 return vec3f(1.01,.374,.245);
}
fn substrate(p:vec3f,dir:vec3f,n:vec3f,dist:f32,L:vec3f,ca:f32)->vec3f{
 let s=i32(u.scene.x);let m=i32(u.scene.y);
 let q=p+dir*dist;
 if(s<2){
  var shadow=1.;
  var end=dist;
  var b=textureSampleLevel(bed,wrapS,q.xz*.247+vec2f(.357,.72),.57).rgb;
  let light=.61+.4*sin(q.z*2.6+.6*cos(q.x*4.1))+.27*sin(q.x*3.61+q.z*2.5+.15*sin(.61*u.flux.x));
  var occl=vec3f(1.);
  for(var j=0;j<5;j++){
   let r=u.rocks[j];let center=vec3f(r.x,-r.z*.23,r.y);
   let k=vec3f(.85,1.205,1.);
   let v=dir*k;let o=(p-center)*k;
   let A=dot(v,v);let B=dot(o,v);let C=dot(o,o)-r.z*r.z;
   let disc=B*B-A*C;
   if(disc>0.&&B<0.){
    let d=max(.001,(-B-sqrt(disc))/A);
    if(d<end){
     end=d;let at=p+d*dir;
     b=textureSampleLevel(rock,wrapS,(at.xz+at.y*vec2f(.39,-.62))*.47,1.3).rgb;
     occl=vec3f(.31,.41,.46);
    }
   }
   let delta=(q-center)*k;
   shadow*=.16+.84*smoothstep(.69,1.18,length(delta+max(0.,-dot(delta,L))*L)/r.z);
  }
  let lit=.32+.98*smoothstep(.13,.86,light);
  return b*b*occl*vec3f(.49,.74,.8)*(.15+.98*shadow*lit*(.43+.91*ca));
 }
 let h=strip(q.x+.6*q.z+.61,.79);
 if(m==1){return vec3f(.11,.046,.014)*(.32+.68*h);}
 if(m==3){return vec3f(.24,.155,.022)*(.45+.65*h);}
 if(m==2){return vec3f(.4,.32,.25);}
 return vec3f(.004,.012,.019)*(.4+1.52*h);
}
fn hg(x:f32,g:f32)->f32{
 let a=max(.025,1.+g*g-2.*g*x);
 return (1.-g*g)/(a*sqrt(a));
}
fn milk(p:vec3f,n:vec3f,ray:vec3f,L:vec3f,len:f32,random:vec3f)->vec3f{
 let scatter=28.*u.optics.x;
 let direct=dot(n,L);let wrap=sat(.38+.62*direct);
 let x=p+ray*min(len,-log(max(.0001,random.x))/scatter);
 let h=field(x+L*.064).x*u.flux.w;
 let shadow=exp(-.54*h-.66*(1.-wrap));
 let key=(.66+.34*hg(dot(ray,L),.47))*shadow*vec3f(.68,.647,.614);
 var c=key*(.17+.83*wrap)+vec3f(.178,.166,.145)*(.36+.64*wrap);
 if(u.info.w>0.){
  // Two extra free-flight events in the paused exposure.
  var dir=ray;var q=x;var beta=vec3f(.53,.51,.49);
  for(var k=0;k<2;k++){
   let xi=fract(random+vec3f(.41,.47,.38)*f32(k+1));
   let a=xi.y*6.283185;let g=.47;
   let cs=clamp((1.+g*g-sq((1.-g*g)/(1.-g+2.*g*xi.z)))/(2.*g),-1.,1.);
   let U=norm(cross(dir,select(vec3f(0,1,0),vec3f(1,0,0),abs(dir.y)>.9)));
   dir=norm(dir*cs+sqrt(1.-cs*cs)*(cos(a)*U+sin(a)*cross(dir,U)));
   q+=dir*min(.19,-log(max(.0001,xi.x))/scatter);
   c+=beta*key*(.16+.14*hg(dot(dir,L),.47))*exp(-field(q+L*.051).x);
   beta*=vec3f(.48,.47,.44);
  }
 }else{c+=key*.163;}
 if(u.scene.x<2.){
  for(var j=0;j<5;j++){
   let r=u.rocks[j];
   c*=.44+.56*smoothstep(.87,1.7,length(p.xz-r.xy+L.xz*.16)/r.z);
  }
 }
 let fill=.71+.39*strip(p.x+.45*p.z+.65,1.23);
 return c*fill;
}
// Continue an exiting ray through the scene using the current pool heights.
fn waterBounce(pos:vec3f,ray:vec3f,m:i32)->vec3f{
 var t=clamp(-pos.y/min(-.04,ray.y),0.,7.);
 var q=pos+ray*t;
 for(var j=0;j<3;j++){
  let d=textureSampleLevel(baseMap,linearS,q.xz/9.65+.5,0.);
  let surface=(d.x-128./255.)*(255./240.)+relief(q.xz).x;
  t=clamp(t+(surface-q.y)/min(-.07,ray.y),0.,7.);
  q=pos+ray*t;
 }
 let surf=textureSampleLevel(baseMap,linearS,q.xz/9.65+.5,0.);
 let slope=(surf.yz-128./255.)*(255./56.)+relief(q.xz).yz+.105*noise(q.xz*19.+u.scene.z*.61).xy;
 let normal=norm(vec3f(slope.x,1.,slope.y));
 let spec=sky(reflect(ray,normal));
 let f=fresnel(sat(dot(-ray,normal)),.75);
 let ground=select(vec3f(.008,.031,.043),vec3f(.16,.074,.006),m==1||m==3);
 return mix(ground,spec,.083+.89*f)+.11*surf.w;
}
// Find the second intersection of the refracted ray with the far depth
// layer. A local curved interface closes gaps at disoccluded silhouettes.
fn transmit(i:Inter,n:vec3f,inside:vec3f,ior:f32,sigma:vec3f,rnd:vec3f,L:vec3f)->vec3f{
 let p=i.p;let s=i32(u.scene.x);let m=i32(u.scene.y);
 let band=s==4||s==5;
 let start=depth(p);
 let cosView=max(.21,-dot(inside,u.axis.xyz));
 let back=backAt(p);
 let limit=select(.93,.47,i.kind==3);
 var len=clamp((start-back.w)/cosView,.009,limit);
 let local=select(.16,.11,i.kind==3);
 var bn=norm(-reflect(n,inside));
 var support=0.;
 if(back.w> -20.&&start>back.w+.001){
  bn=norm(back.xyz);
  support=.73;
  let rounds=select(4,7,u.info.w>0.);
  var a=0.;var b=min(limit,len*1.24);
  for(var j=0;j<rounds;j++){
   let mid=(a+b)*.5;
   let pos=p+inside*mid;
   let probe=backAt(pos);
   let gap=depth(pos)-probe.w;
   if(probe.w> -20.&&gap>0.&&gap<1.71){
    a=mid;bn=norm(probe.xyz);support=1.;
   }else{b=mid;}
  }
  len=.5*(a+b);
 }else{len=local;}
 let extinction=exp(-sigma*len);
 let v=field(p+inside*(.48*len));
 let air=smoothstep(.36,.98,v.z)*.083*u.grade.z;
 let k=select(vec3f(.022,.083,.116),vec3f(.086,.022,.003),m==1);
 let scatter=(1.-extinction)*k*(.41+.41*hg(dot(inside,L),.39));
 var light=scatter+air*vec3f(.26,.35,.37);
 var weight=extinction*(1.-air);
 var ray=inside;
 var pos=p+ray*len;
 let shape=norm(-reflect(n,ray));
 bn=norm(mix(shape,bn,clamp(support,0.,1.))+.061*(rnd-.5)*u.info.w);
 var face=select(-bn,bn,dot(ray,bn)<0.);
 for(var bounce=0;bounce<4;bounce++){
  let cosine=sat(-dot(ray,face));
  let F=fresnel(cosine,ior);
  let exitRay=refract(ray,face,ior);
  if(F<.9999){
   var r=sky(exitRay);
   if(exitRay.y<-.03&&!band){
    r=mix(r,waterBounce(pos,exitRay,m),.92*smoothstep(.03,.46,-exitRay.y));
   }
   light+=weight*(1.-F)*r;
  }
  weight*=F;
  if(max(weight.x,max(weight.y,weight.z))<.011){break;}
  ray=reflect(ray,face);
  if(bounce>=1&&u.info.w<.5){break;}
  let advance=max(.024,len*(.74+.48*abs(dot(ray,n))));
  pos+=ray*advance;
  let next=backAt(pos);
  var other=select(n,norm(next.xyz),bounce%2==1&&next.w> -20.);
  let j=noise(pos.xy*13.+pos.z*4.).xyz;
  other=norm(other+j*(.22+.13*u.motion.y)+u.info.w*.055*(rnd-.5));
  face=select(-other,other,dot(other,ray)<0.);
  weight*=exp(-sigma*advance);
 }
 light+=weight*(.16*sky(ray)+select(vec3f(.014,.045,.056),vec3f(.26,.135,.013),m==1||m==3));
 if(m==1){light+=vec3f(.11,.041,.003)*(.26+.74*sat(dot(n,L)));}
 if(m==3){light+=vec3f(.054,.033,.002);}
 if(band&&m==0){light+=vec3f(.026,.072,.09)*(.44+.56*sat(n.y));}
 return light;
}
@fragment fn lightFragment(i:Inter)->@location(0) vec4f{
 let s=i32(u.scene.x);let m=i32(u.scene.y);
 let p=i.p;let screen=i.ndc.xy/u.size.xy-.5;
 let band=s==4||s==5;let river=s<2;
 let delta=depth(p)-u.focus.x;
 let view=norm(u.axis.xyz-(p-vec3f(0,u.axis.w,0))*.093);
 let seed=u32(i.ndc.x)+u32(i.ndc.y)*8192u+u32(u.scene.w)*733771u;
 var rnd=vec3f(.5);
 if(u.info.w>0.){rnd=vec3f(hash(seed),hash(seed+111),hash(seed+81371));}
 let L=norm(vec3f(.37+u.optics.y,.83,-.83)+(rnd-.5)*.14);
 var n=waterNormal(i);
 if(dot(n,view)<0.){n=-n;}
 n=norm(n+(rnd-.5)*(.012+.008*u.grade.y));
 let ior=array<f32,4>(1.333,1.49,1.355,1.467)[m];
 let F=fresnel(dot(view,n),1./ior);
 let tr=refract(-view,n,1./ior);
 let r=reflect(-view,n);
 let sigma=pigment(m,river,band)*u.optics.x;
 let poolDepth=max(.053,select(.47,.328*u.grade.w,river)+p.y);
 let len=poolDepth/max(.13,-tr.y);
 let uv=p.xz+len*tr.xz;
 let dx=dpdx(uv);let dz=dpdy(uv);
 let a=dpdx(p.xz);let b=dpdy(p.xz);
 let ratio=abs(dx.x*dz.y-dx.y*dz.x)/max(1.e-8,abs(a.x*b.y-a.y*b.x));
 let ca=.22+min(2.13,.88/(.36+ratio));
 if(i.kind==4){
  let h=strip(screen.x-.24+.53*screen.y,.31);
  let c=select(vec3f(.0015,.004,.008)+vec3f(.012,.024,.036)*h,
    vec3f(.35,.56,.67)*max(.21,.91+.17*h+.52*screen.x+.27*screen.y),s==4);
  return vec4f(c,5.);
 }
 var incoming=sky(r);
 let NoL=sat(dot(n,L));
 if(i.kind==2){
  let st=(p.xz+p.y*vec2f(.39,-.62))*.47;
  let albedo=textureSampleLevel(rock,wrapS,st,.56).rgb;
  let wet=1.-smoothstep(.0,.24,p.y);
  let pigmentRock=albedo*albedo*(.085+.33*NoL)*(.63+.37*smoothstep(-.02,.11,p.y));
  return vec4f(pigmentRock+incoming*(.006+.021*wet)*u.optics.w,delta);
 }
 var body=vec3f(0.);
 let rel=p.xz-u.hit.xy;
 if(m==2){
  body=milk(p,n,tr,L,select(.225,len,i.kind==0),rnd);
  if(i.kind==0){body*=.77+.23*smoothstep(-.087,.066,p.y);}
  if(i.kind==3){
   // Wide subsurface fill and a soft root instead of a paper-thin wall.
   body*=.93+.18*NoL;
   let base=vec3f(.625,.576,.527)*(.74+.29*strip(p.x+.45*p.z+.65,1.23));
   body=mix(base,body,.36+.64*smoothstep(.0,.105,p.y));
   body+=vec3f(.086,.082,.078)*sq(1.-sat(dot(n,view)));
  }
  incoming*=select(.63,.88,i.kind==3);
 }else if(i.kind==0){
  let ground=substrate(p,tr,n,len,L,ca);
  let atten=exp(-sigma*len);
  let raySample=p+len*tr*mix(.22,.71,rnd.x);
  let density=field(raySample).x*u.flux.w;
  let scatterLight=hg(dot(tr,L),.32)*exp(-density*.52);
  var scatter=select(vec3f(.009,.044,.061),vec3f(.019,.113,.136),river);
  if(m==1){scatter=vec3f(.072,.012,.001);}
  if(m==3){scatter=vec3f(.148,.084,.004);}
  body=ground*atten+(1.-atten)*scatter*(.47+.57*scatterLight);
  if(river){incoming*=1.61;}
  if(s==2||s==3||s==8){
   incoming*=1.22;
  }
  if(s==6&&m==1){
   let edge=smoothstep(.25,.55,length(rel));
   body=mix(body,vec3f(.082,.036,.011)*(.44+.81*strip(uv.x+.53*uv.y+.54,1.3)),edge);
   incoming*=1.-.88*edge;
  }
  if(!river&&s!=7&&u.hit.z>.001){
   let h=rel-r.xz*dot(rel,r.xz)/max(.002,dot(r.xz,r.xz));
   let w=select(.18,.57,s==3);
   let bounce=strip(length(h),w)*smoothstep(.0,.22,-dot(rel,r.xz))*exp(-.87*length(rel));
   incoming+=u.flux.y*cold*bounce*(.73+.42*r.y);
  }
 }else{
  body=transmit(i,n,tr,ior,sigma,rnd,L);
 }
 var result=body*(1.-F)+incoming*F*u.optics.w;
 if(i.kind==0){
  let bubblesNear=textureSampleLevel(bubbles,linearS,p.xz/6.4+.5,0.);
  let contact=1.-exp(-bubblesNear.x*1.34);
  let air=sat(.16*smoothstep(.03,.68,i.data.x)+contact*.68)*min(1.,u.grade.z*2.);
  let tint=select(vec3f(.63,.774,.84),vec3f(.97,.735,.38),m==1||m==3);
  let sparkle=sky(norm(r+vec3f(bubblesNear.y,.04,bubblesNear.z)))*min(.19,bubblesNear.w*.22);
  result=mix(result,tint*(.47+.41*NoL),air*.79)+sparkle;
 }
 if(i.kind==5&&m==1){
  result*=.51+.49*smoothstep(.06,.35,p.y);
  if(m==1){result*=vec3f(.77,.62,.48);}
 }
 if(m==0&&i.kind==1&&s==2){result*=.84;}
 // Sub-cell mixing at the meniscus. Measure separation to the displaced
 // surface in world space; no halo on free-flying drops or distant pixels.
 if(!river&&!band&&s!=7&&m!=2&&(i.kind==0||i.kind==1||i.kind==5)&&u.flux.y>.0005){
  let surface=textureSampleLevel(baseMap,linearS,p.xz/9.65+.5,0.);
  let local=relief(p.xz);
  let level=(surface.x-128./255.)*(255./240.)+local.x;
  let h=select(.0,abs(p.y-level),i.kind!=0);
  let deltaXZ=vec2f(select(rel.x,max(.0,abs(rel.x)-u.hit.z),s==3),rel.y);
  let d=length(deltaXZ);
  let rr=select(u.hit.z+.056,.079,s==3);
  let span=select(.134,.112,s==3);
  let eddy=noise(p.xz*13.1+vec2f(-.73,.97)*u.scene.z);
  let bubble=noise(p.xz*37.4+.61*eddy.xy-.63*u.scene.z);
  let rim=strip(d-rr+.062*eddy.y,span);
  let join=strip(h,.137)*rim*min(1.,u.flux.y*1.7);
  let normal=norm(vec3f((surface.y-128./255.)*4.56+local.y,1.,(surface.z-128./255.)*4.56+local.z)
    +(.56*eddy.xyz+.39*bubble.zyx)*(1.-.72*u.motion.x));
  let refl=sky(reflect(-view,normal));
  var color=vec3f(.039,.086,.12)+refl*(.081+.15*abs(normal.x));
  let microfoam=sat(.57*local.w+.36*abs(local.y)+.37*abs(local.z))*min(1.,2.*u.grade.z)*(1.-.67*u.motion.x);
  if(m==3){color=vec3f(.37,.194,.031)+refl*vec3f(.19,.13,.049);}
  if(m==1){color=vec3f(.18,.046,.003)+refl*vec3f(.14,.065,.018);}
  let air=select(vec3f(.63,.78,.87),vec3f(.89,.66,.26),m!=0);
  result=mix(result,mix(color,air,microfoam),join*select(.78,.39,s==6));
 }
 return vec4f(min(result,vec3f(14.)),delta);
}

// Analytic sphere impostors with the same lens, depth and environment as
// the liquid. Submerged tracers contribute to scattering in the surface map.
struct Mist {
 @builtin(position) clip:vec4f,@location(0) local:vec2f,@location(1) pos:vec3f,
 @location(2) attr:vec3f
}
@vertex fn mistVertex(@builtin(vertex_index) corner:u32,@builtin(instance_index) id:u32)->Mist{
 let q=tracers[id];var o:Mist;
 if(q.v.w<=0.||q.phase.x==2.){
  o.clip=vec4f(-2.,-2.,0.,1.);return o;
 }
 var p=q.p.xyz;
 if(q.phase.x==1.){p-=q.v.xyz*((1.-u.hydro.z)/36.);}
 let h=relief(p.xz);
 let foam=q.phase.x==3.;
 if(foam){p.y=h.x+.003;}
 let a=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[corner];
 let r=q.p.w*min(1.,q.v.w*9.)*select(1.,.73,foam);
 let c=project(p);
 let vel=vec2f(dot(q.v.xyz,u.right.xyz),dot(q.v.xyz,u.up.xyz));
 let xy=a+vel*dot(vel,a)*select(.057,0.,foam);
 o.clip=vec4f(c.xy+xy*r*vec2f(1.,u.up.w)/u.right.w,c.z,1.);
 o.local=a;o.pos=p;o.attr=vec3f(r,q.phase.x,q.phase.y);return o;
}
struct MistOut {@location(0) rgb:vec4f,@builtin(frag_depth) z:f32}
@fragment fn mistFragment(i:Mist)->MistOut{
 let v=1.-dot(i.local,i.local);
 if(v<0.){discard;}
 let z=sqrt(v);let m=i32(u.scene.y);
 let n=norm(i.local.x*u.right.xyz+i.local.y*u.up.xyz+z*u.axis.xyz);
 let eta=array<f32,4>(1.333,1.49,1.355,1.467)[m];
 let ray=refract(-u.axis.xyz,n,1./eta);
 let back=norm(-reflect(n,ray));
 let tr=refract(ray,back,eta);
 let r=reflect(-u.axis.xyz,n);
 let f=fresnel(z,1./eta);
 var c=sky(r)*(.092+f*u.optics.w);
 let tint=select(vec3f(.78,.923,1.),vec3f(1.,.71,.24),m==3||m==1);
 if(i.attr.y==3.){
  c=c*.31+tint*(.043+.18*z+.11*max(0.,n.y));
 }else if(m==2){c+=vec3f(.73,.69,.65)*(.56+.47*max(0.,n.y));}
 else{
  c+=tint*(.024+.49*sky(select(ray,tr,dot(tr,tr)>.04)))*(1.-f);
 }
 var out:MistOut;out.rgb=vec4f(min(c,vec3f(11.)),depth(i.pos)-u.focus.x);
 out.z=i.clip.z-z*i.attr.x*.035;return out;
}

// Project individual subsurface bubbles through the mean interface. The
// optical footprint is advected by the particle, never by a noise clock.
struct AirImage {
 @builtin(position) clip:vec4f,@location(0) local:vec2f,@location(1) density:f32
}
@vertex fn bubbleVertex(@builtin(vertex_index) vertex:u32,@builtin(instance_index) id:u32)->AirImage{
 let q=tracers[id];var o:AirImage;
 if(q.v.w<=0.||q.phase.x<2.){o.clip=vec4f(-2.,-2.,0.,1.);return o;}
 let p=q.p.xyz-q.v.xyz*((1.-u.hydro.z)/36.);
 let level=relief(p.xz);
 let h=max(0.,level.x-p.y);
 let normal=norm(vec3f(level.y,1.,level.z));
 let ray=refract(-u.axis.xyz,normal,.75);
 let uv=p.xz-ray.xz*h/max(.48,-ray.y);
 let a=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[vertex];
 let scale=.0057+q.p.w*.86+.009*h;
 o.clip=vec4f((uv+a*scale)*vec2f(.3125,-.3125),0.,1.);
 o.density=exp(-7.*h)*min(1.,q.v.w*8.)*min(1.,q.phase.z*21.);
 o.local=a;return o;
}
@fragment fn bubbleFragment(i:AirImage)->@location(0) vec4f{
 let d=dot(i.local,i.local);
 let w=max(0.,1.-d);
 let edge=strip(d-.39,.127);
 return vec4f(.26*w*w+.49*edge,i.local*w*1.94,edge)*i.density;
}
