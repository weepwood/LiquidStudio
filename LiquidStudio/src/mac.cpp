#include "fluid.hpp"
#ifdef LIQUID_LIVE
#include "live.hpp"
#endif
#include <algorithm>
#include <cmath>
#include <stdexcept>

// Scalar reference implementation of the MAC transfers in flip.metal.
// A face velocity at index i lies on the low side of cell i for that axis.
namespace liquid {
namespace {
using namespace std;
#ifdef LIQUID_LIVE
constexpr int Z=live::side, Y=Z*Z, N=Y*live::rows, stride[]={1,Y,Z};
constexpr Vec origin=live::origin;
#else
constexpr int Z=104, Y=104*104, N=Y*64, stride[]={1,Y,Z};
constexpr Vec rock[]={{-31,2,11,1.36f},{30,-25,10,1.18f},{40,28,8,1.41f},
                      {-10,-37,6,1.32f},{-49,24,7,1.07f}};
constexpr Vec origin{-104,-6,-104};
#endif
float axis(Vec q,int a){return a==0?q.x:a==1?q.y:q.z;}
void put(Vec& q,int a,float v){(a==0?q.x:a==1?q.y:q.z)=v;}
Vec limit(Vec q,float maxV){return q*min(1.f,maxV/sqrtf(1e-9f+q.norm2()));}
float smooth(float a,float b,float x) {
    float t=clamp((x-a)/(b-a),0.f,1.f);return t*t*(3-2*t);
}
#ifdef LIQUID_LIVE
// No atomic accumulation or integer quantisation is required in a single worker.
float fixedPoint(float x){return x;}
#else
float fixedPoint(float x){return roundf(x*8192.f)/8192.f;}
#endif
int index(Vec g){return int(g.x)+int(g.y)*Y+int(g.z)*Z;}
#ifdef LIQUID_LIVE
Vec wall(Vec x,int scene){return live::wall(x,scene);}
bool solid(Vec x,int scene){return live::solid(x,scene);}
#else
float rockDistance(Vec d,Vec r) {
    return Vec{d.x/(r.w*r.z),d.y/(.897f*r.z),d.z/r.z}.norm2();
}
Vec wall(Vec x,int scene){
    if(scene<2) for(auto r:rock) {
        Vec q{r.x,7,r.y},d=x-q;
        float b=rockDistance(d,r);
        if(b<1.055f) x=q+d*(1.027f/sqrtf(max(1e-8f,b)));
    }
    return {clamp(x.x,-95.85f,95.85f),clamp(x.y,.54f,108.f),clamp(x.z,-95.85f,95.85f)};
}
bool solid(Vec x,int scene){
    if(x.y<0)return true;
    if(scene<2)for(auto r:rock)
        if(rockDistance(x-Vec{r.x,7,r.y},r)<1.f)return true;
    return false;
}
#endif
struct Node {
    float w[3]{},before[3]{},after[3]{},force[3]{};
    float fill=0,air=0,diag=0,rhs=0,pressure[2]{};
    bool blocked=false;
    int head=-1;
};
// Axis 3 selects the cell centre. Each sample supplies weight, relative
// displacement in world units and the derivative of the trilinear basis.
template<class Fn> void stencil(Vec x,int a,Fn fn) {
    Vec g=(x-origin)*.5f-Vec{.5f,.5f,.5f};
    if(a<3) put(g,a,axis(g,a)+.5f);
    int i=index(g);
    Vec f{g.x-int(g.x),g.y-int(g.y),g.z-int(g.z)};
    for(int j=0;j<8;++j) {
        int u=j&1,v=(j>>1)&1,t=j>>2;
        float wx=u?f.x:1-f.x,wy=v?f.y:1-f.y,wz=t?f.z:1-f.z;
        Vec d{2*(u-f.x),2*(v-f.y),2*(t-f.z)};
        Vec grad{(u-.5f)*wy*wz,(v-.5f)*wx*wz,(t-.5f)*wx*wy};
        fn(i+u+v*Y+t*Z,wx*wy*wz,d,grad);
    }
}
// Do not clear 700k cells per step for an isolated filament.
struct Region {
    int lo[3]{Z-1,N/Y-1,Z-1},hi[3]{};
    void include(Vec x) {
        Vec g=(x-origin)*.5f;
        for(int a=0;a<3;++a){
            float u=axis(g,a);
            if(!(u>=3.f&&u<(a==1?N/Y-3:Z-3))) LIQUID_FAIL(range_error("粒子超出 MAC 网格"));
            lo[a]=min(lo[a],int(u)-3); hi[a]=max(hi[a],int(u)+3);
        }
    }
    template<class F> void each(int inset,F f)const {
        for(int y=lo[1]+inset;y<=hi[1]-inset;++y)
          for(int z=lo[2]+inset;z<=hi[2]-inset;++z)
            for(int x=lo[0]+inset;x<=hi[0]-inset;++x)f(x+Y*y+Z*z);
    }
};

class Mac final : public Solver {
    Physics settings;
    vector<Node> cells=vector<Node>(N);
    vector<int> active,link;
    vector<Vec> correction;
#ifdef LIQUID_LIVE
    // A fast marker can traverse a whole MAC cell in one step. Sweep the
    // unresolved last part of the flight before the staggered grid transfer.
    // Pairwise compression impulses conserve linear momentum. Dissipated
    // kinetic energy seeds entrained gas, never additional liquid mass.
    void exchange(Particles& p,const Step& c) {
        if(c.scene<2||c.scene==4||c.scene==5)return;
        link.resize(p.size());
        const int slice=Z*Z;
        int heads[slice];fill_n(heads,slice,-1);
        auto bucket=[](Vec x){return int((x.x-origin.x)*.5f)+Z*int((x.z-origin.z)*.5f);};
        for(int j=0;j<int(p.size());++j){
            auto& q=p[j];
            if(q.stream||q.position.y>c.level+2.2f)continue;
            const int b=bucket(q.position);
            link[j]=heads[b];heads[b]=j;
        }
        for(auto& a:p){
            Vec x=a.position;
            if(!a.stream||a.velocity.y>-.24f||x.y>c.level+3.6f)continue;
            const int b=bucket(x+a.velocity*.45f);
            const float mass=x.w;
            for(int part=0;part<3;++part){
                Vec probe=x+a.velocity*((part+.5f)/3.f);
                float sum=0;
                struct Touch {int j;Vec n;float weight;} list[48];
                int count=0;
                for(int z=-1;z<=1;z++)for(int k=-1;k<=1;k++)
                  for(int j=heads[b+z*Z+k];j>=0;j=link[j]){
                    const auto& q=p[j];
                    Vec r=probe-q.position;
                    const float d=r.norm2();
                    if(d>=2.89f||d<1.e-6f||r.y<-.28f||count==48)continue;
                    const float w=1.f-d/2.89f;
                    list[count++]={j,r*(1.f/sqrtf(d)),w*w*q.position.w};
                    sum+=w*w*q.position.w;
                  }
                for(int k=0;k<count;++k){
                    const auto& pair=list[k];
                    auto& q=p[pair.j];
                    const Vec n=pair.n,dv=q.velocity-a.velocity;
                    const float closing=n.x*dv.x+n.y*dv.y+n.z*dv.z;
                    if(closing<=0)continue;
                    const float m=q.position.w;
                    const float impulse=closing*(mass*m/(mass+m))*(1.24f-.31f*c.viscosity)*pair.weight/max(.36f,sum);
                    const Vec J=n*impulse;
                    a.velocity=a.velocity+J*(1.f/mass);
                    q.velocity=q.velocity-J*(1.f/m);
                    if(impulse>.036f&&live::bubbles&&gas.size()<1500){
                        const float loss=impulse*(closing-.5f*impulse*(1/mass+1/m));
                        gasCredit+=max(0.f,loss)*(.0028f*live::bubbles)*(1-.87f*c.viscosity);
                        if(gasCredit>=1.f){
                            gasCredit-=1.f;
                            Vec pos=q.position+n*.28f,vel=(q.velocity+a.velocity)*.36f;
                            pos.w=clamp(.115f+.42f*impulse,.11f,.41f);
                            vel.w=16.f+min(29.f,loss*28.f);
                            gas.push_back({pos,vel});++stats.entrained;
                        }
                    }
                }
            }
        }
    }
    float gasCredit=0;
#endif
    float fill(Vec x){
        float f=0;
        stencil(x,3,[&](int i,float w,Vec,Vec){f+=cells[i].fill*w;});
        return f;
    }
    void couple(Bubble& q,const Step& c) {
        Vec x=q.position,u{};
        for(int a=0;a<3;++a) {
            float s=0;
            stencil(x,a,[&](int i,float w,Vec,Vec){s+=w*cells[i].before[a];});
            put(u,a,s);
        }
        float r=x.w,occ=fill(x),life=q.velocity.w-1.f;
        Vec drag=(u-q.velocity)*clamp(.54f-.18f*r+.3f*c.viscosity,.18f,.87f);
        Vec v=q.velocity+drag;
        v.y+=c.gravity*(.8f+3*r)*(1-.76f*c.viscosity);
        if(occ<.46f){v.y=min(v.y,u.y-.015f);life-=2.2f;}
        if(occ<.11f) life=-1;
        auto& n=cells[index((x-origin)*.5f)];
        float volume=4.18879f*r*r*r;
        n.air+=fixedPoint(volume);
        for(int a=0;a<3;++a)n.force[a]+=fixedPoint(-axis(drag,a)*volume*.35f);
        q.position=wall(x+limit(v,2.3f),c.scene);
        float ratio=(1+.01f*(c.level-x.y))/(1+.01f*(c.level-q.position.y));
        q.position.w=clamp(r*powf(clamp(ratio,.91f,1.09f),.3333f),.08f,.95f);
        q.velocity=v;q.velocity.w=life;
    }
    void transfer(const Particles& p,const Region& box,const Step& c){
        box.each(0,[&](int i){cells[i]=Node{};});
        for(auto& q:p) {
            Vec x=q.position;
            for(int a=0;a<3;++a)stencil(x,a,[&](int i,float w,Vec d,Vec){
                Vec b=q.C[a];
                float vel=axis(q.velocity,a)+b.x*d.x+b.y*d.y+b.z*d.z;
                cells[i].w[a]+=fixedPoint(w*x.w);
                cells[i].before[a]+=fixedPoint(w*x.w*vel);
            });
            stencil(x,3,[&](int i,float w,Vec,Vec){cells[i].fill+=fixedPoint(w*x.w)*.125f;});
        }
        box.each(0,[&](int i){
            auto& n=cells[i];
            for(int a=0;a<3;++a)n.before[a]=n.w[a]>.005f?n.before[a]/n.w[a]:0.f;
            n.blocked=solid(origin+Vec{float(2*(i%Z)+1),float(2*(i/Y)+1),float(2*((i/Z)%Z)+1)},c.scene);
        });
        for(auto& q:gas)couple(q,c);
        box.each(1,[&](int i) {
            auto& n=cells[i];
            float w=1.f,s[3]{};
            for(int d:stride)for(int j:{i-d,i+d}){
                float weight=smooth(.01f,.65f,cells[j].fill);
                for(int a=0;a<3;++a)s[a]+=weight*cells[j].before[a];
                w+=weight;
            }
            for(int a=0;a<3;++a) {
                auto& m=cells[i-stride[a]];
                float v=n.before[a];
                v+=min(.92f,c.viscosity*.82f)*((s[a]+v)/w-v);
                if(a==1)v-=c.gravity;
                v+=.5f*(n.force[a]+m.force[a])/max(1.f,n.w[a]);
                n.after[a]=(n.blocked||m.blocked)?0:v;
            }
        });
    }
    void project(const Region& box) {
        active.clear();
        box.each(1,[&](int i) {
            auto& n=cells[i];
            if(n.blocked||n.fill<=.275f)return;
            float div=0,diag=0;
            for(int a=0;a<3;++a) {
                int d=stride[a];
                div+=cells[i+d].after[a]-n.after[a];
                diag+=!cells[i+d].blocked;
                diag+=!cells[i-d].blocked;
            }
            n.rhs=-div+clamp((n.fill+n.air*.125f-1.018f)*.56f,0.f,.36f);
            n.diag=1.f/max(1.f,diag);
            active.push_back(i);
        });
        int count=2*((settings.iterations+1)/2);
#ifdef LIQUID_LIVE
        count=live::iterations;
#endif
        for(int k=0;k<count;++k) {
            int r=k%2;
            for(int i:active) {
                auto& n=cells[i];
                float sum=0;
                for(int d:stride)sum+=cells[i+d].pressure[r]+cells[i-d].pressure[r];
                float value=max(-.047f,(sum+n.rhs)*n.diag);
                n.pressure[1-r]=.19f*n.pressure[r]+.81f*value;
            }
        }
        box.each(1,[&](int i) {
            auto& n=cells[i];
            for(int a=0;a<3;++a){
                auto& m=cells[i-stride[a]];
                if(!n.blocked&&!m.blocked)n.after[a]-=n.pressure[0]-m.pressure[0];
            }
        });
    }
    void move(Particle& p,const Step& c,float blend) {
        Vec x=p.position,pic{},change{};
        float strain=0;
        for(int a=0;a<3;++a){
            float u=0,delta=0;
            Vec grad{};
            stencil(x,a,[&](int i,float w,Vec,Vec gradW){
                float after=cells[i].after[a];
                u+=w*after;
                delta+=w*(after-cells[i].before[a]);
                grad=grad+gradW*after;
            });
            put(pic,a,u);put(change,a,delta);
            grad=limit(grad,.48f);
            strain+=grad.norm2();
            float age=p.C[a].w;
            p.C[a]=grad*(.88f-.64f*c.viscosity);
            p.C[a].w=age;
        }
        Vec v=pic*(1-blend)+(p.velocity+change)*blend;
        int s=c.scene;
        [[maybe_unused]] float extent=max(abs(x.x),abs(x.z));
        p.C[0].w=fill(x);
        p.C[1].w=sqrtf(strain);
        ++p.C[2].w;
#ifdef LIQUID_LIVE
        live::boundary(p,x,v,c);
#else
        if(s<2){
            float speed=(s==0?.242f:.61f)*c.rate;
            float edge=smooth(58.f,87.f,extent);
            float k=.012f+.35f*edge;
            v.x+=(-.37f*speed-v.x)*k; v.z+=(speed-v.z)*k;
            v.y*=1.f-.43f*edge;
            if(x.z< -52)v.y+=.011f*sinf(.173f*x.x+c.time*.079f);
            v.y+=c.agitation*.024f*sinf(.49f*x.x+.51f*x.z+.12f*c.time);
            if(x.z+v.z>95.4f){x.z-=190.6f;v.z=speed;}
            if(x.x+v.x< -95.4f){x.x+=190.6f;v.x=-.37f*speed;}
        } else if(s!=4&&s!=5){
            v=v*(1-.45f*smooth(46,86,extent));
            if(x.y<c.level+2&&s!=6) {
                v.y*=1+c.basin*.05f;
                v.y+=c.agitation*.011f*cosf(.35f*x.x+.6f*x.z+.29f*c.time);
            }
        }
        if(c.material==1)v=v*(s==6?.968f:.996f);
        if(x.y<.83f){float k=s==6?.03f:.91f;v.x*=k;v.z*=k;}
#endif
        p.position=wall(x+limit(v,2.29f),s);
        p.position.w=x.w;
        p.velocity=p.position-x;
    }
    void relax(Particles& p,const Step& c) {
        int count=int(p.size());
        link.resize(count);correction.resize(count);
        // A periodic crossing can put a marker outside the previous region.
        for(auto& q:p)cells[index((q.position-origin)*.5f)].head=-1;
        for(int i=0;i<count;++i) {
            int& head=cells[index((p[i].position-origin)*.5f)].head;
            link[i]=head;head=i;
        }
        for(int i=0;i<count;++i) {
            Vec x=p[i].position,dq{};
            int id=index((x-origin)*.5f);
            float neighbors=0;
            for(int z=-1;z<=1;++z)for(int y=-1;y<=1;++y)for(int a=-1;a<=1;++a)
                for(int j=cells[id+a+z*Z+y*Y].head;j>=0;j=link[j]){
                    Vec d=x-p[j].position;
                    float r2=d.norm2();
                    if(r2>=3.24f||r2<=1e-8f)continue;
                    float r=sqrtf(r2),w=p[j].position.w,b=1-r2/3.24f;
                    float sep=.493f*((x.w<.9f?.794f:1.f)+(w<.9f?.794f:1.f));
                    dq=dq+d*((max(0.f,sep-r)*.258f/r-c.cohesion*.235f*b*b)*w);
                    neighbors+=w*b*b*b;
                }
            correction[i]=limit(dq,.185f);
            correction[i].w=neighbors;
        }
        for(int i=0;i<count;++i) {
            auto& q=p[i];Vec x=q.position;
            cells[index((x-origin)*.5f)].head=-1;
            q.position=wall(x+correction[i],c.scene);
            q.position.w=x.w;
            q.velocity=limit(q.velocity+(q.position-x)*.57f,2.29f);
            q.velocity.w=correction[i].w;
        }
    }
public:
    explicit Mac(Physics v):settings(v){}
    void advance(Particles& p,Step c) override {
        if(p.size()>capacity||gas.size()>24000)LIQUID_FAIL(length_error("粒子超出上限"));
        if(p.empty())return;
#ifdef LIQUID_LIVE
        exchange(p,c);
#endif
        Region region;
        for(auto& q:p){region.include(q.position);if(q.position.w==0)q.position.w=1;}
        for(auto& b:gas)region.include(b.position);
        transfer(p,region,c);
        project(region);
        float blend=settings.flip<0?clamp(.81f-.77f*c.viscosity,.09f,.88f):settings.flip*.01f;
        for(auto& q:p)move(q,c,blend);
#ifdef LIQUID_LIVE
        if(c.time%2==0)relax(p,c);
        auto web=settings;
        web.bubbles=live::bubbles;
        web.refine=live::refine;
        adapt(p,gas,stats,c,web);
#else
        relax(p,c);
        adapt(p,gas,stats,c,settings);
#endif
    }
};
}
std::unique_ptr<Solver> makeFlipCPU(Physics v){return std::make_unique<Mac>(v);}
}
