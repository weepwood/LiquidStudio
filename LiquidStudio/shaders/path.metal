#include <metal_stdlib>
using namespace metal;
struct P{float4 x,v,C[3];};
struct Param{int width,height,s,frame,spp,n,pass,maxDepth;float zoom,aperture,gain,iso;int material;float absorb,light,waterLevel;};
constant int X=256,Y=144,Z=256;
constant float DX=.77;
constant float3 origin=float3(-98.56f,-1.54f,-98.56f);
constant float3 dims=float3(X,Y,Z);
constant float4 rocks[5]={float4(-31,2,11,1.36),float4(30,-25,10,1.18),float4(40,28,8,1.41),float4(-10,-37,6,1.32),float4(-49,24,7,1.07)};
constant float PI=3.14159265359f;
constant sampler filt(coord::normalized,address::clamp_to_edge,filter::linear);
constant sampler repeatS(coord::normalized,address::repeat,filter::linear);
using Tex=texture3d<half,access::sample>;
using Tex2=texture2d<float,access::sample>;
int ix(int3 q){return q.x+X*(q.y+Y*q.z);}
kernel void splat(device P*p [[buffer(0)]],device atomic_uint*mass [[buffer(1)]],constant Param&c [[buffer(2)]],uint i[[thread_position_in_grid]]){
 if(i>=uint(c.n))return;
 float3 u=(p[i].x.xyz-origin)/DX-.5;
 int3 center=int3(u+.5);
 float k=c.s==6?2.75f:c.s==7?2.53f:c.s<2?2.45f:2.28f;
 float wm=p[i].x.w>0.f?p[i].x.w:1.f;
 float isolation=1.-smoothstep(.05f,1.15f,p[i].v.w);
 float gain=mix(wm,6.68f*sqrt(wm),isolation);
 for(int z=-3;z<=3;z++)for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){
  int3 q=center+int3(x,y,z);float3 d=u-float3(q);
  float h=1.-dot(d,d)*(DX*DX/(k*k));
  if(h>0.f&&all(q>=0)&&all(q<int3(X,Y,Z))){
  int a=ix(q);atomic_fetch_add_explicit(mass+a,uint(h*h*h*gain*4096.),memory_order_relaxed);
  }
 }
}
struct Bubble {float4 x,v;};
// Resolved bubbles carve a second refracting interface into the liquid.
// Smaller bubbles contribute to the scattering coefficient instead.
kernel void gasSplat(device Bubble* gas[[buffer(5)]],device atomic_uint* foam[[buffer(6)]],
                     constant Param& c[[buffer(2)]],uint i[[thread_position_in_grid]]){
 if(i>=uint(c.pass)) return;
 float3 u=(gas[i].x.xyz-origin)/DX-.5f;
 int3 center=int3(u+.5f);
 float r=gas[i].x.w;
 float weight=clamp(gas[i].v.w*.23f,0.f,1.f)*min(2.3f,6.3f*r*r*r);
 for(int z=-2;z<=2;z++)for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
   int3 h=center+int3(x,y,z);float3 d=(u-float3(h))*DX;
   if(all(h>=0)&&all(h<int3(X,Y,Z))){
     float a=max(0.f,1.f-dot(d,d)/((.9f+r)*(.9f+r)));
     atomic_fetch_add_explicit(foam+ix(h),uint(a*a*weight*4096.),memory_order_relaxed);
   }
 }
}

kernel void field(device uint*foam[[buffer(6)]],device uint*mass [[buffer(1)]],constant Param&c [[buffer(2)]],texture3d<half,access::write> phi [[texture(0)]],uint i[[thread_position_in_grid]]){
 uint3 pos=uint3(i%X,(i/X)%Y,i/(X*Y));
 float h=c.s==6?2.75f:c.s==7?2.53f:c.s<2?2.45f:2.28f;
 float norm=.6383*h*h*h;
 float v=float(mass[i])/(4096.*norm);
 float air=float(foam[i])*(1.f/4096.f);
 v*=1.-.975f*smoothstep(.29f,1.21f,air);
 phi.write(half4(half(min(v,1.27f)),half(min(1.5f,air)),0.h,0.h),pos);
}
kernel void reduceField(Tex phi [[texture(0)]],texture3d<half,access::write> grid [[texture(1)]],uint i[[thread_position_in_grid]]){
 uint3 p=uint3(i%64,(i/64)%36,i/(64*36));
 float n=0.;
 for(uint k=0;k<64;k++)n=max(n,float(phi.read(4*p+uint3(k%4,(k/4)%4,k/16)).r));
 grid.write(half4(n>.09f?0.h:12.h),p);
}
kernel void dilate(Tex a [[texture(0)]],texture3d<half,access::write>b[[texture(1)]],uint i[[thread_position_in_grid]]){
 int3 p=int3(i%64,(i/64)%36,i/(64*36));float l=12.;
 for(int j=0;j<27;j++){
  uint3 q=uint3(clamp(p+int3(j%3-1,(j/3)%3-1,j/9-1),int3(0),int3(63,35,63)));
  l=min(l,float(a.read(q).r)+(j==13?0.f:1.f));
 }
 b.write(half4(l),uint3(p));
}
float sq(float a){return a*a;}
float rand(thread uint& seed){
 seed=seed*747796405u+2891336453u;uint v=((seed>>((seed>>28u)+4u))^seed)*277803737u;return float((v>>22u)^v)*2.32830643654e-10f;
}
float3 diffuseDir(float3 n,thread uint&rng){
 float phi=2.*PI*rand(rng),z=2.*rand(rng)-1.;
 return normalize(n+float3(sqrt(1.-z*z)*cos(phi),sqrt(1.-z*z)*sin(phi),z));
}
float raw(Tex f,float3 p){return float(f.sample(filt,(p-origin)/(dims*DX)).x);}
float3 surfaceNormal(Tex f,float3 p,float a){
 float3 e=float3(a,0,0);
 return normalize(float3(raw(f,p-e)-raw(f,p+e),raw(f,p-e.yxz)-raw(f,p+e.yxz),raw(f,p-e.yzx)-raw(f,p+e.yzx))+float3(0.,.00001,0.));
}
float3 sky(float3 d,Tex2 env,constant Param& c,float3 o){
 int s=c.s;float angle=c.light*1.4;
 d.xz=float2(cos(angle)*d.x+sin(angle)*d.z,cos(angle)*d.z-sin(angle)*d.x);
 float x=d.x,y=d.y,z=d.z;
 float2 uv=float2(.431+atan2(x,-z)/(2.*PI),.5-asin(clamp(y,-1.f,1.f))/PI);
 float3 hdr=(exp2(env.sample(repeatS,uv).xyz*12.75)-1.)/12.;
 if(s<2){
  float3 sunDir=normalize(float3(.37,.83,-.83));
  return min(hdr,float3(4.))*float3(.88,1.08,1.3)+.83*float3(.37,.58,.9)*smoothstep(.0f,.7f,y)+float3(39.,30.,21.)*exp(-1550.*max(.0f,1.-dot(d,sunDir)));
 }
 float3 cold=float3(.62,.866,1.),warm=float3(1.,.792,.49);
 float t=smoothstep(-.55f,.98f,-z);
 float k=exp(-sq((x+.31-.52*y)/.143));
 float spot=exp(-sq((x-.43+.2*y)/.36));
 float a=exp(-sq((x+.69+.26*y)/.073));
 float b=exp(-sq((x-.77-.22*y)/.044));
 float band=exp(-sq((y+.39*x-.19)/.043));
 float top=exp(-sq((y-.916+.2*x)/.072));
 float3 c1=float3(.003,.006,.008)+.019*cold*(.5+.5*y);
 float3 reflection=hdr/(1.+.11*hdr)*float3(.43,.49,.53);
 if(s==4||s==7){
  float bright=.19+.62*exp(-sq((x+.21)/.55));
  c1+=float3(.85,.97,1.)*bright*t*(1.-.96*smoothstep(.32f,.85f,abs(x+.4*y)));
  c1+=float3(.086,.14,.19)*(.36+.64*y);
  if(s==7)c1=c1*.27+float3(.02,.035,.065);
  if(s==7&&c.material!=2){
    c1*=.34;
    c1+=cold*3.3*exp(-sq((x-.31-.47*y)/.043))+warm*2.6*exp(-sq((x+.41-.29*y)/.08));
    c1+=cold*1.17*exp(-sq((y-.47+.18*x)/.21));
  }
 }else if(s==6||s==8){
  warm=float3(1.,.75,.39);cold=float3(1.,.92,.65);
  c1+=t*warm*(.04+.44*exp(-sq((x+.32)/.5))+.23*spot);
  reflection*=float3(1.,.75,.42);
 }else{
  c1+=t*(.055*cold*spot+.006+.047*warm*exp(-sq((x+.56)/.21)));
  if(s==5)c1+=float3(.008,.015,.019)*(.5-.5*x);
 }
 if(s==2||s==3){
    c1+=cold*.23*exp(-sq((x+.54-.26*y)/.18))+float3(.92,.97,1.)*.64*exp(-sq((x-.21-.17*y)/.055));
    warm=float3(1.,.898,.74);
 }
 if(s==4||s==5){
   float card=exp(-pow(abs(x+.48*y-.29f)*4.7f,4.f));
   c1*=1.-.92*card;
   c1+=float3(.99,.95,.84)*4.8*exp(-sq((x-.46-.23*y)/.037));
 }
 c1+=reflection*.45;
 c1+=cold*(3.41*b+.65*top)+warm*(3.67*a+.97*band);
 c1+=t*(.83*cold*k+1.75*warm*exp(-sq((x-.42+.29*y)/.055)));
 return c1;
}
float fresnel(float cosi,float eta){
 float x=1.-eta*eta*(1.-cosi*cosi);if(x<=.0f)return 1.f;
 float cost=sqrt(x);return .5*(sq((eta*cosi-cost)/(eta*cosi+cost))+sq((cosi-eta*cost)/(cosi+eta*cost)));
}
float fluidDistance(Tex f,Tex grid,float3 o,float3 rd,bool inner,float end,float iso,float ymax){
 float3 inv=1./(rd+1e-8);
 float3 u=(float3(-95.5f,.01,-95.5f)-o)*inv,v=(float3(95.5f,ymax,95.5f)-o)*inv;
 float3 mn=min(u,v),mx=max(u,v);
 float t=max(.027f,max(mn.x,max(mn.y,mn.z)));
 float stop=min(end,min(mx.x,min(mx.y,mx.z)));
 float signF=inner?-1.f:1.f;float prev=.0;
 for(int k=0;k<245 && t<=stop;k++){
  float3 p=o+t*rd;
  float s=inner?0.f:float(grid.sample(filt,(p-origin)/(dims*DX)).x);
  float skip=(s-1.57f)*3.08;
  if(skip>1.3f&&!inner){prev=t;t+=skip;continue;}
  float a=raw(f,p);
  if((a-iso)*signF>0.f){
   if(k==0&&t<.06f){prev=t;t+=.11f;continue;}
   for(int j=0;j<5;j++){
    float m=(t+prev)*.5;if((raw(f,o+m*rd)-iso)*signF>0.f)t=m;else prev=m;
   }
   return (prev+t)*.5;
  }
  prev=t;t+=clamp(.24f+abs(a-iso)*1.48f,.23f,1.17f);
 }
 return 1e5;
}
float rockHit(float3 o,float3 rd,int j){
 float4 r=rocks[j];float3 center=float3(r.x,7.,r.y),rad=float3(r.w,.899,1.)*r.z;
 float3 q=(o-center)/rad,v=rd/rad;
 float a=dot(v,v),b=dot(q,v),g=b*b-a*(dot(q,q)-1.);
 if(g<0.)return 1e5;
 float t=(-b-sqrt(g))/a;
 if(t>.02&&t<1e4){
   float3 h=(o+rd*t-center);
   float k=.52*sin(dot(h,float3(.54,.9,.61)))+.31*sin(dot(h,float3(.63,1.47,1.24)))+.17*cos(dot(h,float3(1.34,1.91,-1.53)));
   float edge=abs(h.x+h.y*.65);
   float3 n=normalize(h/rad);
   float l=dot(n,normalize(float3(.63,1.,.61)));
   t+=.68*k+.11*edge+min(1.87f,max(0.f,l-.51f)*r.z*.62f);
 }
 return t>.02?t:1e5;
}
float3 filmic(float3 a){
 float3 x=max(a,float3(0.));
 float3 y=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
 return clamp(.012+.979*pow(clamp(y,0.f,1.f),float3(.454545)),.0f,1.f);
}
float hg(float cosTheta,float g) {
    float d=max(.0001f,1.f+g*g-2.f*g*cosTheta);
    return (1.f-g*g)*rsqrt(d)/d; // 4 pi times Henyey-Greenstein phase
}
float3 scatterDirection(float3 incoming,float g,thread uint& seed){
    float a=rand(seed),b=rand(seed);
    float mu=clamp((1.f+g*g-sq((1.f-g*g)/(1.f-g+2.f*g*a)))/(2.f*g),-1.f,1.f);
    float3 u=normalize(cross(incoming,abs(incoming.y)<.9f?float3(0,1,0):float3(1,0,0)));
    return mu*incoming+sqrt(1.f-mu*mu)*(u*cos(2.f*PI*b)+cross(incoming,u)*sin(2.f*PI*b));
}
// March the density + air volume along the path to the key light.
float3 lightTransmission(Tex f,float3 q,float3 l,float3 sigma,float step){
    float matter=0.,air=0.;
    for(int k=0;k<6;k++){
        float3 u=(q+l*((float(k)+.46f)*step)-origin)/(dims*DX);
        float2 field=float2(f.sample(filt,u).xy);
        matter+=smoothstep(.2f,.69f,field.x);
        air+=min(field.y,1.f);
    }
    return exp(-step*(sigma*matter+air*.68f));
}
float airAlong(Tex f,float3 pos,float3 ray,float len){
    float a=0.;
    for(int k=0;k<5;++k){
        float3 p=pos+ray*(len*(float(k)+.5f)*.2f);
        a+=min(1.f,float(f.sample(filt,(p-origin)/(dims*DX)).y));
    }
    return .2f*a;
}
float3 volumetric(Tex f,float3 pos,float3 ray,float3 lightDir,float3 sigmaA,
                  float3 sigmaS,float distance,float g,float jitter,
                  thread float3& attenuation) {
    float a=airAlong(f,pos,ray,distance);
    sigmaS+=a*float3(.67,.73,.75);
    float3 sigmaT=sigmaA+sigmaS;
    attenuation=exp(-sigmaT*distance);
    float3 samplePos=pos+ray*(distance*(.24f+.52f*jitter));
    float3 light=lightTransmission(f,samplePos,lightDir,sigmaT,2.15);
    float phase=hg(dot(ray,lightDir),g);
    float3 direct=float3(1.,.958,.90)*light*(.33f*phase);
    float3 ambient=float3(.064,.102,.14)+float3(.31,.38,.40)*a;
    return (sigmaS/sigmaT)*(1.f-attenuation)*(ambient+direct);
}
// A traced bundle of parallel rays through the instantaneous free surface.
// Each photon deposits its throughput in a four-pixel footprint on the bed.
kernel void photons(Tex f[[texture(0)]],device atomic_uint* field[[buffer(7)]],
                    constant Param& c[[buffer(2)]],uint i[[thread_position_in_grid]]){
    float2 uv=(float2(i%1536,i/1536)+.5f)*(1.f/1536.f);
    float3 L=normalize(float3(.37+c.light*1.8,.83,-.83));
    float3 p=float3((uv.x-.5f)*188.f,c.waterLevel+10.f,(uv.y-.5f)*188.f);
    for(int j=0;j<24;j++){
        if(raw(f,p)>c.iso)break;
        p-=L*.98f;
    }
    if(p.y<.1f||raw(f,p)<c.iso)return;
    float3 step=L*.49f;
    for(int j=0;j<4;j++){
        p+=raw(f,p)>c.iso?step:-step;step*=.5f;
    }
    float3 N=surfaceNormal(f,p,1.05);
    float3 tr=refract(-L,N,1.f/(c.material==3?1.467f:c.material==1?1.49f:1.333f));
    if(tr.y>-.04f)return;
    float2 dst=((p.xz-tr.xz*(p.y/tr.y))/188.f+.5f)*768.f-.5f;
    int2 at=int2(floor(dst));float2 w=fract(dst);
    if(any(at<0)||any(at>=767))return;
    for(int j=0;j<4;j++){
        int2 d=int2(j&1,j>>1);float2 b=mix(1.f-w,w,float2(d));
        int2 q=at+d;
        atomic_fetch_add_explicit(field+q.x+q.y*768,uint(1024.f*b.x*b.y),memory_order_relaxed);
    }
}
kernel void resolvePhotons(device uint* field[[buffer(7)]],texture2d<half,access::write> caustic[[texture(5)]],uint i[[thread_position_in_grid]]){
    int2 p=int2(i%768,i/768);
    float accum=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        int2 q=clamp(p+int2(x,y),int2(0),int2(767));
        accum+=float(field[q.x+q.y*768])*float((2-abs(x))*(2-abs(y)));
    }
    caustic.write(half4(half(min(5.f,accum*(1.f/65536.f)))),uint2(p));
}

float3 trace(texture2d<half> caustic,Tex f,Tex grid,Tex2 env,Tex2 bed,Tex2 stone,constant Param& c,float3 o,float3 d,thread uint& seed, float stir){
 int s=c.s;
 bool silk=s==4||s==5,river=s<2;
 int m=c.material;float ior=m==1?1.49:m==2?1.355:m==3?1.467:1.333;
 float3 extinction=river?float3(.098,.036,.029):silk?float3(.032,.009,.005):float3(.024,.009,.006);
 if(m==1)extinction=float3(.018,.113,.395);
 if(m==3)extinction=float3(.004,.020,.162);
 extinction*=c.absorb;bool inside=false;float3 throughput=1.,radiance=0.;
 float3 L=normalize(float3(.37+c.light*1.8,.83,-.83));
 for(int b=0;b<c.maxDepth;b++){
   float far=1e5;int mat=-1;
   if(!silk&&d.y<-.0001&&o.y>0.f){far=-o.y/d.y;mat=5;}
   if(river){
    for(int j=0;j<5;j++){float r=rockHit(o,d,j);if(r<far){mat=j;far=r;}}
   }
   // Draw the next free-flight distance first. Once the collision is
   // closer than the next surface, testing deeper voxels has no effect.
   float sigma=1.22f*c.absorb;
   float flight=1e5;
   if(inside && m==2) flight=-log(max(.00001f,rand(seed)))/sigma;
   float t=fluidDistance(f,grid,o,d,inside,min(far,flight+1.2f),c.iso,river?25.:106.);
   if(inside){
     float len=min(120.f,min(far,t));
     if(m==2){
       // Free flight through the emulsion, explicit key-light sampling and
       // a phase-sampled continuation. Remaining diffuse energy is approximated.
       float scatter=flight;
       if(scatter<len){
          float3 q=o+d*scatter;
          float3 transmission=lightTransmission(f,q,L,float3(sigma*.77),.57f/sigma);
          float3 outward=surfaceNormal(f,q,1.18);
          float edgeLight=.29+.59*max(0.f,dot(outward,L))+.12*max(.0f,outward.x);
          float3 direct=(.66f+.34f*hg(dot(d,L),.47f))*transmission*float3(.72,.69,.63);
          float3 fill=float3(.235,.22,.196)*edgeLight;
          if(river){
            // Soft occlusion of the large area light by the actual ellipsoids.
            float shadow=1.,ambient=1.;
            for(int j=0;j<5;j++){
                float4 r=rocks[j];
                float3 delta=q-float3(r.x,7.f,r.y);
                float3 invRad=1.f/(r.z*float3(r.w,.899f,1.f));
                float3 start=delta*invRad,dir=L*invRad;
                float t=max(0.f,-dot(start,dir)/dot(dir,dir));
                float closest=length(start+t*dir);
                shadow*=.12f+.88f*smoothstep(.83f,1.19f,closest);
                ambient*=.45f+.55f*smoothstep(.95f,1.31f,length(start));
            }
            float incidence=clamp(.16f+.84f*dot(L,outward),0.f,1.f);
            direct*=shadow*(.14f+incidence*.95f);
            fill*=ambient*float3(.45f,.55f,.71f);
          }
          radiance+=throughput*(direct+fill);
          throughput*=float3(.506,.492,.463);
          d=scatterDirection(d,.47,seed);o=q;
          if(b>2){
              if(rand(seed)>.71) break;
              throughput/=.71;
          }
          continue;
       }
     }else{
       float3 attenuation;
       float3 scatter=m==1?float3(.016,.013,.006):m==3?float3(.003,.004,.002):
                      river?float3(.002,.0056,.0068):float3(.0007,.0016,.002);
       radiance+=throughput*volumetric(f,o,d,L,extinction,scatter*c.absorb,len,
                                       m==1?.59f:.36f,rand(seed),attenuation);
       throughput*=attenuation;
     }
   }
   if(t>=far){
    if(mat==-1){
     float3 bg=sky(d,env,c,o);
     if(!silk&&!river&&s!=6&&b==0)bg=float3(.006,.015,.019)+.016*exp(-sq(d.x*4.));
     if(s==4&&b==0)bg=float3(.35,.56,.67)*max(.24f,.91f-1.14f*d.x+1.45f*d.y);
     if(s==5&&b==0)bg=float3(.0015,.004,.008)+float3(.009,.021,.029)*exp(-sq(6.*d.x-1.1));
     radiance+=throughput*bg;
     break;
    }
    float3 pos=o+d*far;
    if(!river){
     if(s==6){
       float e=.35+.67*exp(-sq((pos.x+11.)/37.));
       radiance+=throughput*float3(.086,.040,.014)*e;
       throughput*=float3(.11,.085,.066);
       float3 norm=normalize(float3(.031*rand(seed),1.,.033*rand(seed)));
       d=reflect(d,norm);o=pos+float3(0,.02,0);inside=raw(f,o)>.32;continue;
     }
     if(s==7&&m!=2){
        float3 ground=m==0?float3(.008,.032,.054):m==3?float3(.194,.156,.016):float3(.165,.096,.026);
        float gradient=.51+.84*exp(-sq((pos.x+.53*pos.z+15.)/22.));
        radiance+=throughput*ground*gradient;
        break;
     }
     radiance+=throughput*(s==8?float3(.13,.078,.013):s==7?float3(.45,.36,.27):float3(.004,.012,.019));break;
    }
    float3 N=float3(0.,1.,0.);float3 alb;
    if(mat==5){
     float2 uv=pos.xz/108.+float2(.357,.72);
     alb=bed.sample(repeatS,uv).rgb;
     float2 e=float2(.002,0.);
     N=normalize(float3(alb.r-bed.sample(repeatS,uv+e).r,.63,alb.r-bed.sample(repeatS,uv+e.yx).r));
    }else{
     float4 r=rocks[mat];float3 v=float3(r.w,.899,1.);
     N=normalize((pos-float3(r.x,7.,r.y))/(v*v));
     float2 uv=(pos.xz+pos.y*float2(.39,-.62))*.025;
     alb=stone.sample(repeatS,uv).rgb;
     float2 e=float2(.001,0.);
     N=normalize(N+1.23*float3(alb.g-stone.sample(repeatS,uv+e).g,0.,alb.g-stone.sample(repeatS,uv+e.yx).g));
    }
    float lit=.97;
    float dapple=.61+.4*sin(.088*pos.z+.6*cos(.19*pos.x))+.27*sin(.147*pos.x+.091*pos.z+.18*sin(c.frame*.024));
    lit*=.29+.78*smoothstep(.0f,.69f,dapple);
    if(mat==5){
     float ca=float(caustic.sample(filt,pos.xz/188.f+.5f).x);
     lit*=.32+.91*min(3.9f,ca);
    }
    for(int j=0;j<5;j++)if(rockHit(pos+.069*N,L,j)<300.)lit*=.08;
    float3 pigment=alb*alb*(mat==5?.73:.32);
    radiance+=throughput*pigment*(float3(.085,.122,.167)+float3(1.,.97,.89)*max(.0f,dot(N,L))*lit);
    if(mat<5)radiance+=throughput*sky(reflect(d,N),env,c,pos)*.013;
    o=pos+.11*N;d=diffuseDir(N,seed);throughput*=pigment*.47;continue;
   }
   float3 hit=o+d*t;
   float3 N=surfaceNormal(f,hit,s==6?1.31:s==7?.97:silk?.81:river?1.17:.93);
   if(b==0&&river){
    float2 u=hit.xz+float(c.frame)*float2(.37,-1.)*(s==0?.217:.51);
    float2 ripple=0.;
    float froth=0.;
    for(int j=0;j<6;j++){
     float a=2.746*float(j)+.38;
     float2 dir=float2(cos(a),sin(a));
     float h=dot(u,dir)*(.83+.63*float(j))+1.15*sin(dot(u,dir.yx)*1.39+.06*c.frame)+float(c.frame)*sin(1.78*float(j))*.18;
     ripple+=dir*sin(h);froth+=sin(h*.64)+.51*cos(h*2.66);
    }
    float turbulence=length(N.xz)+max(0.f,hit.y-c.waterLevel-.48)*.31;
    N=normalize(N+ripple.xxy*float3(1.,0.,1.)*(s==1?.048:.014));
    if(s==1&&m==0){
     float foam=smoothstep(.69f,1.47f,turbulence+froth*.089)*smoothstep(-.33f,2.43f,froth+.37)*.57;
     radiance+=throughput*float3(.61,.768,.798)*foam*(.64+.26*dot(N,L));
     throughput*=1.-foam;
    }
   }
   // Advected capillary detail on the resolved surface, evaluated in
   // physical space. No screen-space displacement of the basin.
   if((silk||s==2||s==3||s==8)&&b<3){
     float2 q=silk?float2(hit.x-1.397*c.frame,hit.y*.84+hit.z):
                       float2(hit.x+.67*hit.z,hit.y+1.58*c.frame);
     float2 grad=0.;
     for(int j=0;j<5;j++){
       float phase=float(j)*2.18;
       float2 direction=float2(cos(phase),sin(phase+.5));
       float freq=.51+.48*j;
       float a=dot(q*float2(silk?.67:1.,silk?1.:.46),direction)*freq;
       float wrinkle=sin(dot(q,direction.yx)*.17+.29*cos(phase)*c.frame);
       grad+=direction*(cos(a+1.8*wrinkle)*(.87-.14*j));
     }
     float amplitude=(silk?.116:s==2?.037:s==3?.061:.027)*(m==1?.12:m==2?.27:m==3?.62:1.);
     if(!silk)amplitude*=smoothstep(10.f,23.f,hit.y);
     N=normalize(N+amplitude*float3(grad.x,grad.y,.0));
   }
   if(b==0 && c.pass>0){
      float a=float(f.sample(filt,(hit-origin)/(dims*DX)).y);
      float foam=smoothstep(.19f,.89f,a)*(m==0?.66f:.16f);
      radiance+=throughput*float3(.71,.819,.89)*foam*(.41+.49*max(0.f,dot(N,L)));
      throughput*=1.-foam;
   }
   if(dot(N,d)>0.)N=-N;
   float eta=inside?ior:1./ior;
   float F=fresnel(clamp(-dot(N,d),.0001f,.99999f),eta);
   float3 r=reflect(d,N);
   float choose=b==0?stir:rand(seed);
   if(b==0&&F<.995){
    radiance+=throughput*F*sky(r,env,c,hit)*(river?1.32:1.);
    throughput*=1.-F;
    choose=1.;
   }
   if(silk && inside && b==1 && F>.002f && F<.999f){
     // Stratify the first dielectric exit rather than selecting just one lobe.
     float3 through=refract(d,N,eta);
     if(raw(f,hit-N*.15f)<c.iso){
        float exitDistance=fluidDistance(f,grid,hit-N*.06f,through,false,190.f,c.iso,106.);
        if(exitDistance>=1e4){
            radiance+=throughput*(1.f-F)*sky(through,env,c,hit);
            throughput*=F;
            choose=0.f;
        }
     }
   }
   if(choose<F){d=r;o=hit+.045*N;}
   else{d=refract(d,N,eta);inside=!inside;o=hit-.045*N;}
   if(b==c.maxDepth-1){radiance+=throughput*(river?float3(.022,.08,.084):s==4?float3(.39,.58,.68):(s==6||s==8?float3(.27,.12,.01):float3(.021,.054,.081)));break;}
   if(b>=3){
    float p=clamp(max(throughput.r,max(throughput.g,throughput.b)),.15f,.96f);
    if(rand(seed)>p)break;
    throughput/=p;
   }
 }
 return min(radiance,float3(river?2.75:4.25));
}
kernel void render(texture2d<half> caustic[[texture(5)]],constant Param& c[[buffer(2)]],device uchar4* out[[buffer(3)]],Tex f[[texture(0)]],Tex grid[[texture(1)]],Tex2 env[[texture(2)]],Tex2 bed[[texture(3)]],Tex2 stone[[texture(4)]],constant uint& firstPixel[[buffer(8)]],uint i[[thread_position_in_grid]]){
 i+=firstPixel;
 int s=c.s;bool river=s<2,silk=s==4||s==5;
 float angle=river?(s==0?.79:.69):silk?(s==4?.19:-.27):s==7?.62:s==6?.221:s==3?.71:.53;
 float dist=river?276.:silk?181.:s==6?136.:196.;
 float width=(river?(s==0?124.:96.):s==6?68.:s==7?74.:s==2?86.:s==8?88.:silk?(s==4?116.:101.):135.)/c.zoom;
 float3 aim=float3(0.,river?9.:silk?47.:s==6?11.:s==7?17.:s==8?18.:s==2?17.:20.,0.);
 float3 straight=float3(0.,-sin(angle),-cos(angle)),u=float3(1.,.0,.0),v=cross(u,straight);
 float3 ro=aim-dist*straight;
 uint seed=uint(i)*92394u+24318u;
 float2 p=float2(float(i%c.width)+.5f-.5f*c.width,.5f*c.height-.5f-float(i/c.width));
 float3 sum=0.;
 float phi=rand(seed);
 for(int k=0;k<c.spp;k++){
 float th=2.*PI*rand(seed),r=c.aperture*sqrt(rand(seed));
 float2 xy=(p+float2(rand(seed),rand(seed))-.5)*(width/float(c.width));
 float3 pos=ro+r*(cos(th)*u+sin(th)*v);
 float3 d=normalize(aim+xy.x*u+xy.y*v-pos);
 sum+=trace(caustic,f,grid,env,bed,stone,c,pos,d,seed,fract(phi+float(k)/float(c.spp)));
 }
 float3 c1=filmic(sum*(c.gain/float(c.spp))*(1.06-1.24*dot(p,p)/sq(float(c.width))));
 out[i]=uchar4(uchar3(clamp(c1*255.+rand(seed),0.f,255.f)),255);
}

kernel void clean(constant Param& c[[buffer(2)]],device uchar4* source[[buffer(3)]],device uchar4* out[[buffer(4)]],uint i[[thread_position_in_grid]]){
 int x=i%c.width,y=i/c.width;
 float3 m=float3(source[i].rgb),avg=0.,sum=0.;float weight=0.,lum=0.,sqm=0.;
 for(int j=-2;j<=2;j++) for(int k=-2;k<=2;k++){
   float3 sample=float3(source[clamp(x+k,0,c.width-1)+c.width*clamp(y+j,0,c.height-1)].rgb);
   float sp=1./(1.+.46*float(j*j+k*k));
   float w=sp/(1.+dot(m-sample,m-sample)*.000081);
   avg+=sample;sum+=w*sample;weight+=w;
   lum+=sample.y;sqm+=sample.y*sample.y;
 }
 avg*=.04;lum*=.04;
 float dev=sqrt(max(.0f,sqm*.04-lum*lum));
 float strength=smoothstep(1.04f,2.25f,abs(m.y-lum)/(dev+2.));
 float3 v=mix(mix(m,sum/weight,.91f),avg,strength);
 out[i]=uchar4(uchar3(clamp(v+.5,0.f,255.f)),uchar(clamp(dev,0.f,255.f)));
}

// Second pass: use the spatial variance from the first pass to guide
// an edge-aware à trous filter and avoid temporally dragging the droplets.
kernel void finishImage(constant Param& c[[buffer(2)]],device uchar4* out[[buffer(3)]],device uchar4* src[[buffer(4)]],uint i[[thread_position_in_grid]]){
    int x=i%c.width,y=i/c.width;
    float3 center=float3(src[i].rgb),sum=0.;
    float w=0.,sigma=min(42.f,6.f+1.46f*float(src[i].a));
    float k=1.f/(sigma*sigma*5.f);
    for(int j=-2;j<=2;j++)for(int l=-2;l<=2;l++){
        int q=clamp(x+l*2,0,c.width-1)+c.width*clamp(y+j*2,0,c.height-1);
        float3 v=float3(src[q].rgb),d=v-center;
        float weight=1.f/((1.+.49*float(l*l+j*j))*(1.f+k*dot(d,d)));
        sum+=v*weight;w+=weight;
    }
    float3 col=mix(center,sum/w,c.s<2?.28f:c.material==2?.62f:c.s==6?.38f:.52f);
    out[i]=uchar4(uchar3(clamp(col+.5,0.f,255.f)),255);
}
