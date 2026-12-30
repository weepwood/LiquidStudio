// Surface tracers keep a small displacement from a stratified rest position,
// one flash envelope and one recovery state per texel. Offset coordinates
// preserve sub-millimetre motion in half precision even far from the origin.
vec2 anchor(vec2 q,vec4 seed){
 return (q+(seed.xy-vec2(0.5))*0.0052)*vec2(5.7,5.9)-vec2(2.85,0.04);
}
vec4 track(vec2 q){
 vec4 old=tracer(q);
 vec4 seed=noiseMap(q*1.5);
 vec2 x=anchor(q,seed);
 vec2 pos=x+old.xy;
 vec2 uv=(pos+vec2(6.0,1.5))/12.0;
 vec4 f=wave(uv);
 vec4 b=life(uv);
 float time=U.grid.y;
 vec2 drift=vec2(sin(pos.y*4.5+time*1.7),cos(pos.x*6.0-time*1.1))*0.023*U.bio.x;
 vec2 next=old.xy*0.997+(f.yz*(0.74+seed.w*0.41)+drift)*0.016667;
 float wet=smoothstep(0.035,0.18,terrain((x+next+vec2(6.0,1.5))/12.0).r);
 next=mix(old.xy*0.993,next,wet);
 float stimulus=b.x*0.47+f.w*U.bio.y*1.9;
 float threshold=0.024+seed.z*0.29;
 float sensitivity=smoothstep(threshold,threshold+0.081,stimulus);
 float onset=sensitivity*(1.0-smoothstep(0.0,0.37,old.w));
 float pulse=max(onset,old.z*(0.85+0.121*seed.x));
 float tired=min(1.0,old.w*(0.944+0.046*seed.y)+0.285*onset);
 return vec4(next,pulse*wet,tired);
}
