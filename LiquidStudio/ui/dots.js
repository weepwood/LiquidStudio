// Diagnostic view of the unfiltered C++ particle buffer, including submerged
// particles. Its own VAO avoids expanding 10k markers to CPU sphere meshes.
function particleShader(gl){
 const program=gl.createProgram()
 function attach(type,code){
  const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s)
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
  gl.attachShader(program,s)
 }
 attach(gl.VERTEX_SHADER,`#version 300 es
 precision highp float;
 layout(location=0) in vec3 p;
 layout(location=1) in vec2 value;
 uniform vec3 x,y,z,lens;
 uniform float density;
 out vec3 state;
 void main(){
  vec3 d=p-vec3(0,lens.z,0);
  gl_Position=vec4(dot(x,d)/lens.x,dot(y,d)*lens.y/lens.x,-dot(d,z)/24.,1.);
  float gas=float(value.x<0.);
  gl_PointSize=clamp(density*(gas>.5?1.48:sqrt(value.y)),2.6,26.);
  state=vec3(value.x,gas,clamp(.56+.125*dot(d,z),.25,1.));
 }`)
 attach(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 in vec3 state;
 uniform vec3 tone;
 out vec4 col;
 void main(){
  vec2 xy=2.*gl_PointCoord-1.;
  float d=dot(xy,xy);
  if(d>1.||(state.y>.5&&d<.48))discard;
  vec3 c=mix(tone,vec3(1.,.95,.76),smoothstep(.05,1.79,state.x));
  float light=.42+.54*sqrt(1.-d)-.16*(xy.x+xy.y);
  col=vec4(state.y>.5?vec3(1.):c*light*(.44+.74*state.z),1.);
 }`)
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 const u={}
 for(const k of ['x','y','z','lens','density','tone'])u[k]=gl.getUniformLocation(program,k)
 const vao=gl.createVertexArray(),vbo=gl.createBuffer()
 gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vbo)
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0)
 gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12)
 gl.bindVertexArray(null)
 const palette=[[.15,.75,.96],[1,.46,.096],[.72,.76,.86],[.97,.8,.21]]
 return (f,c,w,prev)=>{
  gl.useProgram(program)
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,vbo)
  gl.bufferData(gl.ARRAY_BUFFER,f.markers.subarray(POINTS),gl.STREAM_DRAW)
  gl.uniform3fv(u.x,c.right);gl.uniform3fv(u.y,c.up);gl.uniform3fv(u.z,c.axis)
  gl.uniform3f(u.lens,c.half,c.aspect,c.center)
  gl.uniform1f(u.density,.0175*w/c.half)
  gl.uniform3fv(u.tone,palette[f.m])
  gl.clearColor(.017,.043,.066,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  gl.drawArrays(gl.POINTS,0,f.markers[1]+f.markers[2])
  gl.clearColor(0,0,0,0)
  gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,prev)
 }
}
