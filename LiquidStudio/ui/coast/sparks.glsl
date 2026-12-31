// Perspective projection for each independently transported point.
// Fragment coverage uses a soft point spread with a dim outer halo.
vec4 rainforestSpark(vec2 q){
 vec4 a=tracer(q);
 vec4 seed=noiseMap(q*1.5);
 float t=U.grid.y;
 float density=clamp(U.bio.w*(0.56+0.44*U.light.x),0.0,1.0);
 float gate=smoothstep(0.975,0.999,seed.w+0.08*seed.z)*density*0.18;
 if(gate<0.012||U.lens.y>1.12){return vec4(-4.0,-4.0,0.0,0.0);}
 float impulse=clamp(0.32+0.44*U.bio.x+0.24*U.bio.y+2.1*length(a.xy),0.0,1.0);
 float phase=fract(t*(0.44+0.24*seed.x)+q.y*0.71+seed.y);
 float kind=seed.z;
 vec2 p=vec2(0.0);
 float radius=1.0;
 float amount=0.0;
 if(kind<0.58){
  float y=0.17+0.405*phase;
  float width=0.006+0.019*phase;
  float wobble=0.010*sin(phase*17.0+t*2.2+seed.x*8.0)+0.006*a.x;
  p=vec2(0.455+wobble+(seed.x-0.5)*width,y+0.004*a.y);
  radius=0.68+1.72*(1.0-phase)+0.62*seed.y;
  amount=gate*0.08*(0.34+0.66*(1.0-phase));
 }else if(kind<0.88){
  float s=fract(t*(0.31+0.19*seed.x)+seed.y*1.37+q.x*0.21);
  float side=1.0;
  if(seed.x<0.5){side=-1.0;}
  float reach=(0.018+0.145*s*s)*(0.72+0.56*seed.y);
  p=vec2(0.455+side*reach+0.012*a.x,0.588+0.105*s+0.028*a.y);
  radius=0.78+2.05*(1.0-s)+0.72*seed.w;
  amount=gate*0.12*impulse*(0.28+0.72*(1.0-s));
 }else{
  float s=fract(t*(0.17+0.21*seed.x)+seed.y*2.13+q.y);
  p=vec2(0.455+(seed.x-0.5)*(0.15+0.19*s)+0.015*a.x,
   0.578+(seed.y-0.5)*0.14+0.08*s+0.025*a.y);
  radius=0.60+1.55*seed.x;
  amount=gate*0.09*impulse*(0.18+0.36*seed.w);
 }
 float foam=clamp(0.78+0.24*U.light.z+0.22*length(a.xy),0.0,1.2);
 return vec4(p*vec2(2.0,-2.0)+vec2(-1.0,1.0),radius,-amount*foam);
}
vec4 spark(vec2 q){
 if(U.light.w>1.0){return rainforestSpark(q);}
 vec4 a=tracer(q);
 vec4 seed=noiseMap(q*1.5);
 float amount=a.z*U.light.x*U.bio.w*smoothstep(0.0,0.13,U.sky.x*0.7-seed.w);
 if(amount<0.007){return vec4(-4.0,-4.0,0.0,0.0);}
 vec2 x=anchor(q,seed)+a.xy;
 vec4 state=wave((x+vec2(6.0,1.5))/12.0);
 float height=state.r-0.049*seed.z-U.look.z;
 float yaw=U.lens.x;
 float pitch=U.lens.y;
 vec2 axis=vec2(sin(yaw),cos(yaw));
 float z=dot(x,axis);
 float depth=max(0.01,z*cos(pitch)-height*sin(pitch));
 float u=dot(x,vec2(axis.y,-axis.x))/(U.lens.w*U.lens.z*depth);
 float v=(z*sin(pitch)+height*cos(pitch))/(U.lens.z*depth);
 float amp=amount*(0.24+2.97*pow(seed.x,5.0))*(0.54+seed.y*0.74);
 float radius=clamp((0.57+0.54*seed.w)/(max(0.48,depth)*U.lens.z*U.grid.w*0.00078),1.11,3.76);
 return vec4(u*2.0,v*2.0,radius,amp);
}
vec4 radiance(vec2 loc,float weight){
 float d=dot(loc,loc);
 float energy=abs(weight)*(1.86*exp(-d*12.3)+0.099*exp(-d*2.67));
 if(weight<0.0){
  vec3 water=vec3(0.25,0.31,0.28)*energy;
  water+=vec3(0.16,0.21,0.18)*abs(weight)*exp(-d*2.67);
  return vec4(water,0.0);
 }
 return vec4(vec3(0.55,1.38,2.1)*energy,0.0);
}
