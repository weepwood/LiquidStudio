@group(0) @binding(1) var linearS:sampler;
@group(0) @binding(2) var image:texture_2d<f32>;
struct Parent{p:vec4f,v:vec4f}
struct Marker{p:vec4f,v:vec4f,cx:vec4f,cy:vec4f,cz:vec4f}
@group(0) @binding(3) var<storage,read> parents:array<Parent>;
@group(0) @binding(4) var<storage,read> fine:array<Marker>;
@group(0) @binding(5) var<storage,read> gas:array<f32>;
struct Tracer {p:vec4f,v:vec4f,phase:vec4f}
@group(0) @binding(6) var<storage,read> phases:array<Tracer>;
struct Dot{
 @builtin(position) ndc:vec4f,@location(0) uv:vec2f,@location(1) color:vec4f
}
@vertex fn particleVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) j:u32)->Dot{
 var o:Dot;
 let q=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[v];
 o.uv=q;
 var p:vec3f;var r:f32;var tone:vec4f;
 if(j<u32(u.size.z)){
  let part=fine[j];let i=j/u32(u.size.w);
  p=parents[i].p.xyz+part.p.xyz;
  r=clamp(u.size.x*.0071/u.right.w,1.6,8.);
  let col=array<vec3f,4>(vec3f(.13,.71,.93),vec3f(1.,.53,.07),vec3f(.7,.71,.81),vec3f(.96,.77,.18))[u32(u.scene.y)];
  tone=vec4f(mix(col,vec3f(1.,.97,.82),smoothstep(0.,.18,length(part.v.xyz))),0.);
 }else if(j<u32(u.size.z+u.info.x)){
  let i=(j-u32(u.size.z))*5;
  p=vec3f(gas[i],gas[i+1],gas[i+2]);
  r=clamp(u.size.x*.021/u.right.w,5.,19.);tone=vec4f(1.);
 }
 else{
  let part=phases[j-u32(u.size.z+u.info.x)];
  if(part.v.w<=0.){o.ndc=vec4f(-2,-2,0,1);return o;}
  let stage=u32(part.phase.x);
  let c=array<vec3f,4>(vec3f(0.),vec3f(1.,.34,.11),vec3f(.15,1.,.65),vec3f(.96,.62,1.))[stage];
  p=part.p.xyz;
  let pt=project(p);
  let radius=clamp(u.size.x*(part.p.w+.009)/u.right.w,5.,15.);
  o.ndc=vec4f(pt.xy+q*radius/u.size.xy,pt.z-.0006,1.);
  o.color=vec4f(c,select(.02,.59,stage==2u));
  return o;
 }
 let ndc=project(p);
 o.ndc=vec4f(ndc.xy+q*r/u.size.xy,ndc.z,1.);
 o.color=vec4f(tone.rgb*clamp(1.-(ndc.z-.44)*3.74,.33,1.),tone.w);
 return o;
}
@fragment fn particleFragment(i:Dot)->@location(0) vec4f{
 let rr=dot(i.uv,i.uv);
 if(rr>1.||(i.color.w>.5&&rr<.48)){discard;}
 return vec4f(i.color.xyz*(.52+.48*sqrt(1.-rr)+min(.53,i.color.w)),1.);
}
@vertex fn screenVertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
 return vec4f(array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i],0.,1.);
}
fn pixel(uv:vec2f)->vec4f{return textureSampleLevel(image,linearS,uv,0.);}
@fragment fn lensFragment(@builtin(position) p:vec4f)->@location(0) vec4f{
 let uv=p.xy/u.size.xy;
 let center=pixel(uv);
 var color=center.rgb;
 let radius=min(6.,abs(center.a)*u.focus.y*u.size.x*.00218);
 if(radius>.38&&u.info.w<.5){
  let blur=radius/u.size.xy;
  var w=1.;
  var v=vec2f(.91,.42);
  for(var k=0;k<9;k++){
   let pix=pixel(uv+blur*v*sqrt((f32(k)+.8)/9.));
   let weight=.26+.74*smoothstep(.01,.6,abs(pix.a));
   color+=pix.rgb*weight;w+=weight;
   v=vec2f(-.737*v.x-.676*v.y,.676*v.x-.737*v.y);
  }
  color/=w;
 }
 return vec4f(color,1.);
}
fn fit(v:vec3f)->vec3f{
 let x=max(v,vec3f(0.));
 return pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0.),vec3f(1.)),vec3f(.45455));
}
@fragment fn displayFragment(@builtin(position) p:vec4f)->@location(0) vec4f{
 let uv=p.xy/u.size.xy;
 let d=vec2f(1.36,0.)/u.size.xy;
 let e=vec2f(0.,1.36)/u.size.xy;
 let color=pixel(uv).rgb;
 let soft=.25*(pixel(uv+d).rgb+pixel(uv-d).rgb+pixel(uv+e).rgb+pixel(uv-e).rgb);
 let c=uv-.5;
 let fade=1.-.29*dot(c,c);
 let glow=.053*max(soft-.83,vec3f(0.));
 let contrast=abs(dot(soft-color,vec3f(.21,.72,.07)));
 let aa=select(.0,.21*smoothstep(.19,.91,contrast),u.info.w<.5);
 let rgb=fit((color+glow+(.038-aa)*(color-soft))*fade*u.optics.z);
 let luma=dot(rgb,vec3f(.2126,.7152,.0722));
 let grain=(hash(u32(p.x)+u32(p.y)*4096)-.5)*.008;
 return vec4f(mix(vec3f(luma),rgb,u.grade.x)+grain,1.);
}
