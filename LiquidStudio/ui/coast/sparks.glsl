// Perspective projection for each independently transported point.
// Fragment coverage uses a soft point spread with a dim outer halo.
vec4 spark(vec2 q){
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
 float energy=weight*(1.86*exp(-d*12.3)+0.099*exp(-d*2.67));
 return vec4(vec3(0.55,1.38,2.1)*energy,0.0);
}
