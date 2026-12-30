"""Emit two backends from the same typed, expression-only GLSL subset.
The wrappers own texture access, vertex convention, uniforms and render targets.
No runtime transpilers or package downloads are needed by the standalone page.
"""
from pathlib import Path
import re
HERE = Path(__file__).resolve().parent
FIELDS = 'grid pen brush bio lens sky look light'.split()
SLOTS = ['wave','life','terrain','grit','stone','noiseMap','tracer','film','halo']
INPUTS = {
    'advance':['wave','life','terrain','tracer','noiseMap'],
    'coast':['wave','life','terrain','grit','stone','noiseMap','tracer','rainforestMap'],
    'blur':['film'],
    'finish':['film','halo']
}

def convert(source):
    ty = r'(float|vec[234]|int|bool|Pair)'
    def func(m):
        args = [a.strip().split() for a in m[3].split(',') if a.strip()]
        return 'fn '+m[2]+'('+', '.join(f'{name}: {kind}' for kind,name in args)+') -> '+m[1]+' {'
    s = re.sub(r'^'+ty+r' (\w+)\(([^)]*)\) *\{', func, source, flags=re.M)
    s = re.sub(r'\b'+ty+r' (\w+)\s*=', r'var \2: \1 =',s)
    for a,b in (('vec2','vec2f'),('vec3','vec3f'),('vec4','vec4f'),('float','f32'),('int','i32')):
        s = re.sub(r'\b'+a+r'\b',b,s)
    return s

def program(name,gpu):
    body = (HERE/(name+'.glsl')).read_text()
    sim = name=='advance'
    if sim:body = (HERE/'tracers.glsl').read_text()+body
    if gpu:
        s='struct Data {'+','.join(f'{a}:vec4f' for a in FIELDS)+',blocks:array<vec4f,16>};\n'
        s+='@group(0) @binding(0) var<uniform> U:Data;\n'
        s+='@group(0) @binding(1) var clampS:sampler; @group(0) @binding(2) var wrapS:sampler;\n'
        for i,a in enumerate(INPUTS[name]):
            sampler='wrapS' if a in ['grit','stone','noiseMap'] else 'clampS'
            s+=f'@group(0) @binding({i+3}) var t{i}:texture_2d<f32>;\n'
            s+=f'fn {a}(p:vec2f)->vec4f{{return textureSampleLevel(t{i},{sampler},p,0.0);}}\n'
        if sim:s+='struct Pair { @location(0) water:vec4f, @location(1) cells:vec4f, @location(2) points:vec4f };\n'
        s+=convert(body)+'\n'
        s+='@fragment fn main(@location(0) uv:vec2f)->'+('Pair' if sim else '@location(0) vec4f')+'{return '+name+'(uv);}'
        return s
    s='#version 300 es\nprecision highp float;\nprecision highp sampler2D;\nin vec2 uv;\n'
    s+='layout(std140) uniform Data {'+''.join(f'vec4 {a};' for a in FIELDS)+'vec4 blocks[16];} U;\n'
    for i,a in enumerate(INPUTS[name]):
        s+=f'uniform sampler2D t{i}; vec4 {a}(vec2 p){{return textureLod(t{i},p,0.0);}}\n'
    s+='layout(location=0) out vec4 out0;\n'
    if sim:s+='struct Pair{vec4 water;vec4 cells;vec4 points;}; layout(location=1) out vec4 out1;layout(location=2) out vec4 out2;\n'
    s+=body.replace('atan2(', 'atan(')+'\n'
    s+='void main(){'+('Pair hit=advance(uv);out0=hit.water;out1=hit.cells;out2=hit.points;' if sim else 'out0='+name+'(uv);')+'}'
    return s

def programs():
    return dict({k:[program(k,False),program(k,True)] for k in INPUTS}, sparks=[particles(False),particles(True)])

def particles(gpu):
    # Use exactly the same mapping to and from stratified rest positions.
    body = (HERE/'sparks.glsl').read_text()
    anchor = (HERE/'tracers.glsl').read_text().split('vec4 track')[0]
    source = program('advance',gpu)
    if gpu:
        source = source.split('struct Pair')[0]
        vs = source+convert(anchor+body)+"""
struct Point { @builtin(position) pos:vec4f, @location(0) loc:vec2f, @location(1) power:f32 }
@vertex fn vs(@builtin(instance_index) i:u32,@builtin(vertex_index) j:u32)->Point{
 let side=select(384u,128u,U.light.w>1.0);
 let uv=(vec2f(f32(i%side),f32(i/side))+0.5)/f32(side);
 let pt=spark(uv);
 let offset=vec2f(f32((j<<1u)&2u),f32(j&2u))*2.0-1.0;
 return Point(vec4f(pt.xy+2.0*U.grid.zw*offset*pt.z,0,1),offset,pt.w);
}
@fragment fn fs(@location(0) v:vec2f,@location(1) amp:f32)->@location(0) vec4f{
 return radiance(v,amp);
}"""
        return vs
    vs = source.split('layout(location=0) out')[0].replace('in vec2 uv;', 'out vec2 locV; out float powerV;')
    vs += anchor+body+"""
void main(){
 int side=U.light.w>1.0?128:384;
 vec2 q=(vec2(gl_InstanceID%side,gl_InstanceID/side)+0.5)/float(side);
 vec4 pt=spark(q);
 locV=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.0-1.0;
 powerV=pt.w;
 vec2 clip=pt.xy+2.0*U.grid.zw*locV*pt.z;
 gl_Position=vec4(clip.x,-clip.y,0,1);
}"""
    fs = """#version 300 es
precision highp float;
in vec2 locV; in float powerV;
layout(location=0) out vec4 out0;
"""+body[body.index('vec4 radiance'):]+"""
void main(){out0=radiance(locV,powerV);}"""
    return [vs,fs]
