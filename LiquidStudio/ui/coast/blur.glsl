// Extract luminous peaks at quarter resolution for the lens bloom.
vec4 blur(vec2 p) {
 vec2 e=U.grid.zw;
 vec3 c=(film(p+e).rgb+film(p-e).rgb+film(p+vec2(e.x,-e.y)).rgb+film(p+vec2(-e.x,e.y)).rgb)*0.25;
 return vec4(max(c-vec3(0.33),vec3(0.0)),1.0);
}
