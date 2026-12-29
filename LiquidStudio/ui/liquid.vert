#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 norm;
layout(location=2) in vec2 data;
uniform vec3 rightV,upV,axis;
uniform vec3 lens;
uniform highp sampler2D map3d;
uniform float resolved;
out vec3 P,N;
out float amount;
out vec2 current;
flat out int kind;
void main(){
 P=pos;N=norm;kind=int(data.x+.5);amount=data.y;current=vec2(0.);
 if(kind==4){gl_Position=vec4(pos.xy,.997,1.);return;}
 if(kind==0&&resolved>0.){
  vec2 uv=.5+pos.xz/6.5;
  vec4 field=textureLod(map3d,uv,0.);
  float feather=1.-smoothstep(2.29,2.99,max(abs(P.x),abs(P.z)));
  float gain=resolved*feather*(255./392.);
  vec2 o=vec2(1./65.,0.);
  vec2 slope=vec2(textureLod(map3d,uv-o,0.).x-textureLod(map3d,uv+o,0.).x,
                  textureLod(map3d,uv-o.yx,0.).x-textureLod(map3d,uv+o.yx,0.).x);
  N.xz+=slope*gain*5.;
  P.y+=gain*(field.x-128./255.);
  amount+=feather*field.y;
  current=(field.zw-128./255.)*(255./105.)*feather;
 }
 vec3 d=P-vec3(0,lens.z,0);
 gl_Position=vec4(dot(d,rightV)/lens.x,dot(d,upV)*lens.y/lens.x,-dot(d,axis)/24.,1.);
}
