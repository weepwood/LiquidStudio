// Vectors use world units. The camera looks down -axis.
struct Frame {
 right:vec4f, up:vec4f, axis:vec4f, // w: half-width, aspect, target height
 scene:vec4f, // scene, material, simulation seconds, output sample
 motion:vec4f, // viscosity, noise, speed, waves
 optics:vec4f, // extinction, key azimuth, exposure, specular
 grade:vec4f, // saturation, roughness, foam, flow width
 hit:vec4f, // x, z, source radius, field gain
 grid:vec4f, // dimensions and cell spacing
 size:vec4f, // width, height, fine count, factor
 info:vec4f, // bubble count, valid history, elapsed coarse steps, paused
 focus:vec4f, // focal distance, aperture, scatter, quality
 rocks:array<vec4f,5>,
 flux:vec4f, // advected distance, incident strength, jump extent, residual activity
 hydro:vec4f, // step, physical response active, display interpolation, material index
}
@group(0) @binding(0) var<uniform> u:Frame;
fn worldGrid(p:vec3f)->vec3f{
 return p/u.grid.w+vec3f(u.grid.x*.5,7.,u.grid.z*.5);
}
fn project(p:vec3f)->vec3f{
 let d=p-vec3f(0,u.axis.w,0);
 return vec3f(dot(u.right.xyz,d)/u.right.w,dot(u.up.xyz,d)*u.up.w/u.right.w,.5-dot(u.axis.xyz,d)*.035);
}
fn hashBits(a:u32)->u32{
 var v=a;v=(v^(v>>16u))*0x7feb352du;v=(v^(v>>15u))*0x846ca68bu;return v^(v>>16u);
}
fn hash(n:u32)->f32{return f32(hashBits(n)>>8u)*(1./16777216.);}
