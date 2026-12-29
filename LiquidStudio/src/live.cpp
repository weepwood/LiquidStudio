// WebAssembly reactor. No browser APIs, file handles, timers or network access.
// All state is private to one dedicated worker, including the pressure grid.
#include "live.hpp"
#include <memory>
#include <array>
namespace liquid::live {
namespace {
constexpr int mapN=65, bins=41, limitN=14500, header=16;
constexpr int area=mapN*mapN, mapStart=header, slices=mapStart+4*area;
constexpr int points=slices+2*bins*4;
float guides[limitN*8]{},control[160]{},result[points+limitN*5]{};
struct Surface {float w,y,energy,air,vx,vz;};
struct Section {float w,x,y,rr;};
Surface top[area]{};
Section rings[2*bins]{};
unique_ptr<Solver> solver;
Particles markers;
int scene=0,frame=0;
unsigned seed=31,drain=0;
float initial=0,credit=0;
bool ribbon=false;
float unit(){
    seed=seed*1664525u+1013904223u;
    return float(seed>>8)*(1.f/16777216.f);
}
void add(Vec x,Vec v,int stream){
    if(markers.size()>=limitN-40)return;
    Particle q;
    q.position=wall(x,scene);q.position.w=1;
    q.velocity=v;q.stream=stream;
    markers.push_back(q);
}
void readControls(){
    flow=control[0];width=control[1];noise=control[3];tension=control[4];
    bubbles=int(control[5]*115);iterations=control[6]>0?12:6;
    refine=control[6]>0?32:14;
    budget=control[6]>0?10000:8000;
    emitter={control[7],0,control[8]};
    pull={control[9],control[10],0,control[11]};
    for(int i=0;i<5;i++){
        float r=scale*control[16+3*i+2];
        rocks[i]={scale*control[16+i*3],level-r*.23f,scale*control[17+i*3],max(.01f,r)};
    }
}
void inject(){
    if(scene<2||scene==7||flow<.001f)return;
    const float mu=control[2];
    const bool curtain=scene==3;
    const float root=sqrtf(flow);
    const float size=width*root;
    const float r=(curtain?.74f:scene==6?.153f:scene==8?.132f:.201f)*size;
    const float vy=.75f+.15f*(root-1)-.13f*mu;
    const float flux=ribbon?19.f:curtain?10.f:scene==2?7.f:4.2f;
    credit+=clamp(flux*flow*width*width,.34f,ribbon?46.f:36.f);
    int count=int(credit);credit-=count;
    for(int k=0;k<count;k++){
        // Emit antipodal disk pairs, or mirrored strata across the weir.
        // A partial pair is placed on axis, so even 1-3 markers have no
        // spurious net transverse impulse. Rotate pairs between layers.
        const int j=ribbon?k/2:k;
        const int n=ribbon?(count+1-k%2)/2:count;
        const int pair=j/2;
        const float a=2.3999632f*pair+1.273f*frame+(j%2)*3.14159265f;
        const float b=(j+1==n&&n%2)?0.f:sqrtf((pair+.5f)/max(1,n/2));
        const float swirl=.031f*noise*(1-.65f*mu)*b;
        const float layer=fmodf(.61803399f*pair+.381966f*frame,1.f);
        if(ribbon){
            int id=1+k%2;
            float phase=id==2?3.14159265f:0,rot=phase*.72f+2.48f*advection;
            float y=1.13f+(.15f+.22f*tension)*sinf(2.85f*advection+phase)
                    +.061f*sinf(6.1f*advection+phase);
            float u=(id==1?.26f:.19f)*size*cosf(a)*b,v=.105f*size*sinf(a)*b;
            add({-34.f+1.3f*layer,(y+u*cosf(rot)-v*sinf(rot))*scale,
                 ((id==2?-.15f:.15f)+.064f*cosf(2.7f*advection+phase)+u*sinf(rot)+v*cosf(rot))*scale},
                {1.6f*root,swirl*sinf(a),swirl*cosf(a)},id);
            continue;
        }
        float x=emitter.x,z=emitter.z;
        const float vx=scene==8?(.91f+.37f*flow)*scale/16.7f:0.f;
        if(scene==8)x-=.91f;
        x+=curtain?(j%2?-1.f:1.f)*(2*pair+1.f)/n*r*(b>0):r*b*cosf(a);
        z+=curtain?.057f*size*b*sinf(a):r*b*sinf(a);
        add({scale*x,level+scale*2.75f+layer*vy,scale*z},
            {vx+swirl*sinf(a),-vy-.012f*noise*(layer-.5f),swirl*cosf(a)},1);
    }
}
void interactions(){
    for(int i=0;i<min(int(control[31]),20);++i){
        float* v=control+32+6*i;
        Vec centre{scale*v[0],level,scale*v[1]};
        if(v[2]>0){
            const float r=v[2]*scale;
            int count=clamp(int(4.18f*r*r*r),4,56);
            centre.y=(ribbon?0:level)+1.82f*scale;
            for(int j=0;j<count;j++){
                Vec d;
                do{d={unit()*2-1,unit()*2-1,unit()*2-1};}while(d.norm2()>1);
                add(centre+d*max(.66f,r),{0,-.071f,0},3);
            }
        }else{
            const float inv=1.f/max(1.f,120.f*v[4]*v[4]);
            for(auto& q:markers){
                Vec d=q.position-centre;
                float r=(d.x*d.x+d.z*d.z+.22f*d.y*d.y)*inv;
                if(r>=4.f)continue;
                float w=v[3]*(1-r*.25f)*(1-r*.25f);
                q.velocity=q.velocity+Vec{d.x*.29f,(r-.7f)*.93f,d.z*.29f}*w;
            }
        }
    }
    control[31]=0;
}
void recycle(){
    float mass=0;
    auto out=markers.begin();
    for(auto& q:markers){
        auto& x=q.position;
        if(!isfinite(x.x+x.y+x.z))__builtin_trap();
        if(ribbon){
            if(x.x>34.2f||x.y<.6f||q.C[2].w>135)continue;
        }else if(q.stream==0){
            if(scene<2){
                if(x.z>edge)x.z-=2*edge;
                if(x.x< -edge)x.x+=2*edge;
            }
            if(abs(x.x)>edge){x.x=copysignf(edge-.035f,x.x);q.velocity.x*=-.11f;}
            if(abs(x.z)>edge){x.z=copysignf(edge-.035f,x.z);q.velocity.z*=-.11f;}
            mass+=x.w;
        }
        if(&q!=&*out)*out=q;
        ++out;
    }
    markers.erase(out,markers.end());
    // Drain from the pool floor in proportion to the volume that actually
    // reached it, never the airborne volume. The reservoir is open.
    if(mass>initial+1){
        // Round-robin across floor cells. Do not randomly thin the whole
        // bed each step. Prefer the return zone just outside the impact.
        const unsigned n=unsigned(markers.size());
        for(unsigned pass=0;pass<2&&mass>initial+.5f;++pass){
            for(unsigned j=0;j<n&&mass>initial+.5f;++j){
                auto& q=markers[(drain++)%n];
                const auto& p=q.position;
                if(q.stream||p.w<=0||p.y>=1.28f)continue;
                float dx=p.x-emitter.x*scale,dz=p.z-emitter.z*scale;
                if(!pass&&(dx*dx+dz*dz<36||dx*dx+dz*dz>256))continue;
                mass-=p.w;q.position.w=0;
            }
        }
        markers.erase(remove_if(markers.begin(),markers.end(),[](auto& q){return !q.position.w;}),markers.end());
    }
}
void deposit(Vec x,Vec v,float strain,float air){
    const float u=32+x.x/.8f,t=32+x.z/.8f;
    if(u<1||u>=63||t<1||t>=63)return;
    float w0=x.w;
    float y=min(x.y,level+3);
    float e=min(1.7f,strain+.53f*abs(v.y));
    for(int j=max(0,int(t)-2);j<=min(64,int(t)+3);j++)
    for(int k=max(0,int(u)-2);k<=min(64,int(u)+3);k++){
        float d=1-((j-t)*(j-t)+(k-u)*(k-u))*.091f;
        if(d<=0)continue;
        Surface& a=top[j*mapN+k];
        float w=d*d*d;
        if(air>0){a.air+=w*air;continue;}
        w*=w0;
        a.w+=w;a.y+=w*(y+.29f*v.y);a.energy+=w*e;
        a.vx+=w*v.x;a.vz+=w*v.z;
    }
}
void capture(){
    fill_n(top,area,Surface{});fill_n(rings,bins*2,Section{});
    int count=0;
    auto point=[&](Vec x,float value,float w){
        if(count==limitN)return;
        float* ptr=result+points+5*count++;
        ptr[0]=x.x/scale;ptr[1]=(x.y-(ribbon?0:level))/scale;ptr[2]=x.z/scale;
        ptr[3]=value;ptr[4]=w;
    };
    for(auto& q:markers){
        auto x=q.position;auto v=q.velocity;
        // Preserve marker identity across compaction, drain and split. The
        // GPU fine solve receives a volume and a vector velocity per parent.
        float* destGuide=guides+8*count;
        destGuide[0]=x.x/scale;destGuide[1]=(x.y-(ribbon?0:level))/scale;destGuide[2]=x.z/scale;destGuide[3]=x.w;
        destGuide[4]=v.x/scale;destGuide[5]=v.y/scale;destGuide[6]=v.z/scale;destGuide[7]=float(q.prior);
        q.prior=count;
        point(x,sqrtf(v.norm2()),x.w);
        if(!q.stream){deposit(x,v,q.C[1].w,0);continue;}
        if(q.stream==3)continue;
        // B-spline cross-sections from airborne marker positions. Slice index
        // follows height on jets and downstream distance on ribbons.
        float a=(ribbon?x.y:x.x)/scale,b=x.z/scale;
        float u=(ribbon?.5f+x.x/(9*scale):1-(x.y-level)/(2.75f*scale))*(bins-1);
        for(int k=max(0,int(u)-2);k<=min(bins-1,int(u)+3);k++){
            float t=max(0.f,1-(k-u)*(k-u)*.128f);
            float w=t*t*x.w;
            auto& r=rings[(q.stream-1)*bins+k];
            r.w+=w;r.x+=w*a;r.y+=w*b;r.rr+=w*(a*a+b*b);
        }
    }
    int liquidCount=count;
    for(auto& b:solver->gas){
        auto x=b.position;
        if(!ribbon)deposit(x,b.velocity,0,x.w);
        point(x,-1,x.w);
    }
    float mean=0;int n=0;
    for(auto& s:top)if(s.w>3){mean+=s.y/s.w;n++;}
    mean/=max(1,n);
    for(int j=0;j<area;j++){
        auto& s=top[j];float* p=result+mapStart+4*j;
        float inv=1/max(.01f,s.w);
        float mask=smooth01(s.w*.18f);
        p[0]=clamp((s.y*inv-mean)*mask*.182f,-.21f,.31f);
        p[1]=min(1.f,s.air*.44f+max(0.f,s.energy*inv-.04f)*mask*1.53f);
        p[2]=s.vx*inv;p[3]=s.vz*inv;
    }
    for(int j=0;j<bins*2;j++){
        auto& s=rings[j];float* p=result+slices+4*j;
        float inv=1/max(.00001f,s.w);
        p[0]=s.x*inv;p[1]=s.y*inv;
        p[2]=sqrtf(max(0.f,2*(s.rr*inv-p[0]*p[0]-p[1]*p[1])));
        p[3]=s.w;
    }
    auto& stats=solver->stats;
    result[0]=frame;result[1]=liquidCount;result[2]=count-liquidCount;
    result[3]=stats.splits;result[4]=stats.merges;result[5]=stats.entrained;
    result[6]=stats.massError;result[7]=iterations;result[8]=mean;
}
}
#define API(name) extern "C" __attribute__((export_name(#name)))
API(inputs) float* inputs(){return control;}
API(init) void init(int i){
    scene=i;ribbon=i==4||i==5;
    readControls();
    seed=31;drain=0;frame=0;credit=0;clockS=0;
    solver=makeFlipCPU(Physics{});
    markers.clear();markers.reserve(limitN+2048);
    if(!ribbon)for(int y=0;y<3;y++)for(int z=-24;z<24;z++)for(int x=-24;x<24;x++){
        Vec pos{x+.42f+unit()*.16f,y+.56f+unit()*.04f,z+.42f+unit()*.16f};
        if(solid(pos,i))continue;
        float speed=i<2?riverSpeed(i,control[2]):0;
        add(pos,{-.22f*speed,0,speed},0);
    }
    initial=markers.size();
}
API(step) int step(int steps){
    readControls();
    interactions();
    for(int i=0;i<steps;i++){
        clockS=control[12]-(steps-i-1)/36.f;
        advection=control[14]-(steps-i-1)*sqrtf(flow)/36.f;
        inject();
        Step c{int(markers.size()),scene,++frame,0,ribbon?0.f:scene==7?.05185f:.068f,control[2],.017f+.065f*control[2],level,flow,noise,tension,int(control[13])};
        solver->advance(markers,c);
        recycle();
    }
    capture();
    return points+int(result[1]+result[2])*5;
}
API(parents) float* parents(){return guides;}
API(snapshot) float* snapshot(){return result;}
}
