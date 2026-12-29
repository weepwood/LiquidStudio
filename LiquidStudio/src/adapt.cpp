#include "fluid.hpp"
#ifdef LIQUID_LIVE
#include "live.hpp"
#endif
#include <cmath>
#include <algorithm>
#include <cstdint>
#include <stdexcept>

namespace liquid {
namespace {
unsigned mixBits(unsigned x) {
    x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; return x^(x>>16);
}
float dot(Vec a,Vec b){return a.x*b.x+a.y*b.y+a.z*b.z;}
float random01(unsigned& seed){ seed=mixBits(seed+85157);return float(seed>>8)*(1.f/16777216.f); }
bool bounds(Vec p) {
#ifdef LIQUID_LIVE
    return std::abs(p.x)<36.f && std::abs(p.z)<36.f && p.y>.53f && p.y<36.f;
#else
    return std::abs(p.x)<95.8f && std::abs(p.z)<95.8f && p.y>.53f && p.y<108;
#endif
}
}

// A half-volume pair is created symmetrically around the parent. The APIC matrix
// gives opposite velocity offsets, conserving linear momentum as well as volume.
void adapt(Particles& p,Bubbles& gas,Stats& stats,const Step& c,const Physics& opt) {
    #ifndef LIQUID_LIVE
    if(!opt.refine&&!opt.bubbles) return;
#endif
    using namespace std;
    const int n=int(p.size());
#ifdef LIQUID_LIVE
    const int budget=min(live::budget,n+int(n*.019f+8));
#else
    const int budget=min(capacity-2500,n+int(min(8500.f,n*.022f+20)));
#endif
    const int s=c.scene;
    const bool ribbon=s==4||s==5;
    const bool merge=opt.refine && c.time%5==0;
#ifdef LIQUID_LIVE
    static vector<int> bin;
    if(merge)bin.assign(live::side*live::side*live::rows,-1);
#else
    thread_local vector<int> bin;
    if(merge) bin.assign(104*104*64,-1);
#endif
    double before=0,after=0;
    gas.erase(remove_if(gas.begin(),gas.end(),[](const Bubble& b){
        return b.velocity.w<=0||!bounds(b.position);
    }),gas.end());
    for(int i=0;i<n;i++) {
        auto& q=p[i];
        Vec x=q.position,v=q.velocity;
        before+=x.w;
        float fill=q.C[0].w,strain=q.C[1].w;
        if(!isfinite(x.x+x.y+x.z+v.x+v.y+v.z+strain))LIQUID_FAIL(runtime_error("FLIP 数值发散"));
        if(x.w<.75f) {
            if(merge && fill>.88f && strain<.115f && q.C[2].w>9) {
#ifdef LIQUID_LIVE
                auto cell=(x-live::origin)*.5f;
                int id=int(cell.x)+live::side*(int(cell.z)+live::side*int(cell.y));
                int j=bin[id];bin[id]=i;
                if(j>=0 && p[j].stream!=q.stream)j=-1;
#else
                int id=int((x.x+102)*.5f)+104*int((x.z+102)*.5f)+10816*int((x.y+6)*.5f);
                int j=bin[id];bin[id]=i;
#endif
                if(j>=0 && (p[j].position-x).norm2()<2.1f && (p[j].velocity-v).norm2()<.14f) {
                    Particle& a=p[j];
                    a.position=(a.position+x)*.5f; a.position.w=1;
                    a.velocity=(a.velocity+v)*.5f; a.velocity.w=v.w;
                    for(int r=0;r<3;++r) a.C[r]=(a.C[r]+q.C[r])*.5f;
                    a.C[0].w=fill; a.C[1].w=strain; a.C[2].w=0;
                    q.position.w=0; bin[id]=-1; stats.merges++;
                }
            }
            continue;
        }
        if(fill<.06f||fill>1.27f||x.y<1.15f||abs(x.x)>90||abs(x.z)>90) continue;
        const float freeSurface=clamp((1.04f-fill)*2.75f,0.f,1.f);
        const float motion=sqrtf(v.norm2());
        const float hit=max(0.f,-v.y)*max(0.f,min(1.f,(c.level+5-x.y)*.27f));
        const float activity=clamp(3.8f*strain+.36f*hit+.06f*motion,0.f,1.5f);
        unsigned seed=mixBits(unsigned(i)*797u+unsigned(c.time)*3199u+1715u);
        // Resample a small set of active interface markers each step. A second
        // generation is disallowed, bounding the refined population by 2N.
        float chance=.00094f*opt.refine*activity*(.03f+freeSurface);
        if(int(p.size())<budget && random01(seed)<chance && (strain>.032f||freeSurface>.26f)) {
            Vec d{random01(seed)-.5f,random01(seed)-.5f,random01(seed)-.5f};
            d=d*(.262f/sqrtf(d.norm2()+.00001f));
            if(bounds(x-d)&&bounds(x+d)) {
                Vec dv{dot(q.C[0],d),dot(q.C[1],d),dot(q.C[2],d)};
#ifndef LIQUID_LIVE
                // Convert a fraction of the resolved crest impulse to subcell
                // spray. Equal and opposite increments keep linear momentum.
                if((s==7||s==3||s==2||s==8||s==1) && motion>.28f && x.y>c.level+.73f &&
                   x.y<c.level+5.f && v.y>0.f && c.material!=1 && freeSurface>.35f) {
                    float rate=(s==7?.72f:s==2?.32f:.19f)*(1.f-c.viscosity);
                    if(random01(seed)<rate) {
                        float kick=min(.83f,motion*.79f)*(.55f+random01(seed)*.66f);
                        float a=random01(seed)*6.283f;
                        dv=dv+Vec{.39f*cos(a),1.f,.39f*sin(a)}*kick;
                    }
                }
#endif
                Particle child=q;
                q.position=x-d; child.position=x+d;
                q.position.w=child.position.w=.5f;
                q.velocity=v-dv; child.velocity=v+dv;
                q.velocity.w=child.velocity.w=v.w;
                q.C[2].w=child.C[2].w=0;
                p.push_back(child);
                stats.splits++;
            }
        }
        // Entrained air is an independent Lagrangian phase. Injection is
        // restricted to energetic interfaces and short-lived overturning crests.
        if(!opt.bubbles||gas.size()>=24000||freeSurface<.065f||fill<.21f) continue;
        float e=clamp(2.85f*strain+.45f*hit-.085f,0.f,1.f);
        if(ribbon) e*=.37f;
        if(s<2) e*=s==0?.26f:1.06f;
        if(s>=2&&!ribbon&&x.y>c.level+8.f) e*=.035f;
        const float strength[]={1.f,.075f,.5f,.21f};
        float prob=.000183f*opt.bubbles*strength[c.material]*freeSurface*e;
        if(random01(seed)>=prob) continue;
        float u=random01(seed);
        Vec pos=x;
        pos.y-=.32f; pos.w=.16f+.67f*u*u;
        v=v*.78f; v.w=12.f+random01(seed)*48.f;
        gas.push_back({pos,v}); stats.entrained++;
    }
    if(merge) p.erase(remove_if(p.begin(),p.end(),[](const Particle& a){return a.position.w<=0;}),p.end());
    for(auto& q:p) after+=q.position.w;
    stats.massError=max(stats.massError,abs(after-before));
    if(before!=after) LIQUID_FAIL(runtime_error("细分体积不守恒"));
}
}
