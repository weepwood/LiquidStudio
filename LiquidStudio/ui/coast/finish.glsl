vec4 finish(vec2 p) {
 vec3 base=film(p).rgb;
 vec2 off=vec2(1.0,0.0);
 vec3 sum=halo(p).rgb*0.15;
 for(int j=0;j<16;j++){
  float r=float(j)+1.0;
  off=vec2(0.73737*off.x+0.67549*off.y,-0.67549*off.x+0.73737*off.y);
  sum+=halo(p+off*(2.2+r*r*0.134)*U.grid.zw).rgb*(0.099-0.0046*r);
 }
 vec3 c=(base+sum*(0.86*U.light.y))*U.look.x;
 vec3 shoulder=max(vec3(0.0),c-vec3(0.66));
 c=min(c,vec3(0.66))+0.34*(vec3(1.0)-exp(-shoulder*2.941));
 vec2 v=p-vec2(0.5);
 float vignette=1.0-0.47*dot(v,v);
 float grain=fract(52.982*fract(dot(floor(p/U.grid.zw),vec2(0.06711,0.005838))))-0.5;
 return vec4(c*vignette+vec3(grain*0.009),1.0);
}
