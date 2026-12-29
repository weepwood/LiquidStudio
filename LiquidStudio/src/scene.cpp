#include "fluid.hpp"
#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace liquid {
using namespace std;
static bool insideRock(float x,float y,float z) {
    constexpr Vec rocks[]={{-31,2,11,1.36f},{30,-25,10,1.18f},{40,28,8,1.41f},
                           {-10,-37,6,1.32f},{-49,24,7,1.07f}};
    for (auto r:rocks) {
        Vec q{(x-r.x)/r.z/r.w,(y+.53f-7)/r.z/.89f,(z-r.y)/r.z};
        if (q.norm2()<1.07f) return true;
    }
    return false;
}

void Scene::add(Vec x,Vec v,float jitter) {
    if (particles.size()>=capacity) throw runtime_error("粒子数已达到上限");
    uniform_real_distribution<float> noise(-.5f,.5f);
    Vec delta{noise(random),noise(random),noise(random)};
    Vec pos=x+delta*jitter; pos.w=1;
    particles.push_back({pos,v});
}

Scene::Scene(Options config):options(config),random(731+config.scene) {
    auto& c=options;
    int s=c.scene;
    if (s<0 || s>=int(scenes.size()) || c.material< -1 || c.material>3 ||
        c.rate<65 || c.rate>135 || c.size<75 || c.size>130)
        throw invalid_argument("场景、材质、速度或尺寸超出范围");
    const bool ribbon=s==4||s==5;
    const int original=s<6?0:s-5;
    if (c.material<0) c.material=original;
    int m=c.material;
    // 顺序与 fluid.hpp 中的场景名称相同。场景演化不依赖输出分辨率。
    constexpr int warm[]={90,124,77,74,148,151,89,0,64};
    constexpr int baseVisc[]={8,4,10,8,10,10,91,12,36};
    constexpr int baseRough[]={23,88,39,64,24,36,6,51,17};
    constexpr int baseDye[]={9,36,18,32,50,62,39,23,33};
    constexpr int baseLight[]={78,71,56,42,62,38,52,37,63};
    constexpr int viscosityByLiquid[]={9,91,12,36}, absorptionByLiquid[]={18,39,23,33};
    constexpr float viscosity[]={.076f,.031f,.13f,.09f,.135f,.127f,.79f,.084f,.22f};
    constexpr float cohesion[]={.004f,.004f,.045f,.032f,.044f,.047f,.053f,.019f,.051f};
    constexpr float tension[]={.034f,.053f,.019f,.051f};
    constexpr float aperture[]={1.23f,1.32f,2.51f,2.65f,1.43f,1.37f,2.05f,2.63f,2.36f};
    constexpr float gain[]={1.14f,1.12f,1.26f,1.16f,1.02f,1.02f,1.02f,.72f,1.03f};
    if(c.viscosity<0) c.viscosity=m==original?baseVisc[s]:viscosityByLiquid[m];
    if(c.dye<0) c.dye=m==original?baseDye[s]:absorptionByLiquid[m];
    if(c.key<0) c.key=baseLight[s];
    if(c.rough<0) c.rough=baseRough[s];
    float rate=c.rate*.01f, size=c.size*.01f;
    float mu=m==original?viscosity[s]+.0081f*(c.viscosity-baseVisc[s]):.041f+.0082f*c.viscosity;
    int H=s<2?int(round(10*size)):(ribbon||s==6)?0:s==7?9:7;
    float gravity=s<2?.026f:ribbon?.0042f:s==6?.022f:s==7?.026f:.0137f;
    step={0,s,0,0,gravity,clamp(mu,.007f,.92f),m==original?cohesion[s]:tension[m],
          float(H),rate,(c.rough-baseRough[s])*.01f,(c.basin-28)*.01f,m};
    view={c.width,c.width*9/16,s,0,c.samples,0,0,11,1,aperture[s],gain[s],.415f,
          m,expf((c.dye-baseDye[s])*.027f),(c.key-baseLight[s])*.01f,roundf(10*size)};
    warmup=warm[s]+(ribbon?int(max(0.f,148.f/rate-148.f)):0);
    particles.reserve(capacity);
    // 池底、岸边和岩石都在固定的世界空间中。只有发射器会移动。
    for(int z=-95;z<=95;++z) for(int x=-95;x<=95;++x) for(int y=0;y<H;++y) {
        if(s<2 && insideRock(x,y,z)) continue;
        float u=(s==0?.242f:s==1?.61f:0.f)*rate;
        add({float(x),y+.55f,float(z)},{-.37f*u,0,u},.135f);
    }
    if(s==7) {
        for(int d=0;d<2;++d) {
            float r=(d?6.f:10.f)*size;
            for(int x=-14;x<=14;++x) for(int z=-14;z<=14;++z) for(int y=-14;y<=14;++y) {
                if(x*x+y*y+z*z>=r*r) continue;
                add({float(x+d),float(y+(d?88:44)),float(z)},
                    {0,(d?-.82f:-1.64f)*rate,0},.08f+.18f*max(0.f,step.agitation));
            }
        }
    }
}

// 按发射器相位错开相邻粒子的出生时间，避免液柱按整层断开。
void Scene::emit(int t) {
    int s=step.scene;
    bool ribbon=s==4||s==5;
    float scale=step.rate, width=options.size*.01f, variation=step.agitation;
    if(s==2||s==3||s==6||s==8) {
        float speed=(s==3?1.06f:s==6?.63f:s==8?1.1f:1.14f)*scale;
        float r=(s==2?6.68f+.19f*sin(.18f*t):s==6?5.6f:s==8?4.39f:3.29f)*width;
        for(int l=0;l<2;++l) for(int x=-42;x<=42;++x) for(int z=-9;z<=9;++z) {
            float lane=s==3?1.44f*sin(.17f*x+.105f*t)+.5f*cos(.56f*x-.088f*t):0;
            float radius=r+(s==3?.73f*sin(.25f*x-.16f*t):0);
            if(s==3?abs(z-lane)>=radius:x*x+z*z>=radius*radius) continue;
            float phase=fmodf(118+(x*7+z*5)*.371f,1.f);
            float delay=fmodf(speed*t+phase,1.f)+l;
            if(delay>=speed) continue;
            float xo=s==8?-29.f:s==6?3.3f*cos(.081f*t):.37f*sin(.12f*t);
            float zo=s==6?3.3f*sin(.081f*t):.26f*cos(.107f*t);
            float vx=s==8?.521f:s==6?-.14f*sin(.081f*t):.012f*sin(.12f*t);
            float vz=s==6?.14f*cos(.081f*t):.017f*sin(.17f*t+.09f*x);
            vx+=.046f*variation*sin(.39f*t);
            vz+=.072f*variation*cos(.42f*t+.29f*x);
            float jitter=uniform_real_distribution<float>(-.008f,.008f)(random);
            if(s==2||s==3){
                float strength=(s==2?.019f:.047f)*(1.f+variation);
                vx+=strength*sin(.35f*t+.51f*z+.37f*x);
                vz+=strength*cos(.26f*t+.48f*x);
            }
            add({x+xo+vx*delay/speed,(s==6?57.f:81.f)+speed-delay,z+zo+vz*delay/speed},
                {vx,-speed+jitter,vz},.04f);
        }
    }
    if(ribbon) for(int side=0;side<2;++side) {
        float u=(side?1.37f:1.42f)*scale;
        float a=.019f*t+side*1.4f+s*.86f, theta=.015f*t+side;
        float height=(side?70.f:32.f)+2.4f*sin(a);
        for(int l=0;l<2;++l) for(int j=-14;j<=14;++j) for(int k=-6;k<=6;++k) {
            float w=side?8.1f:10.8f, h=(side?3.6f:4.1f)*width;
            if(j*j/(w*w)+k*k/(h*h)>1.f) continue;
            float phase=fmodf(118+(j*7+k*5)*.371f,1.f);
            float delay=fmodf(u*t+phase,1.f)+l;
            if(delay>=u) continue;
            float y=j*cos(theta)-k*sin(theta),z=j*sin(theta)+k*cos(theta);
            float jitter=uniform_real_distribution<float>(-.003f,.003f)(random);
            add({-94.f-u+delay,y+height,z+(side?-12:11)},
                {u+jitter,(side?-.132f:.406f)+.065f*cos(a)-z*.0036f+.044f*sin(.23f*t+.51f*k),
                 .067f*sin(.133f*t+.26f*j)+variation*.19f*sin(.17f*t)+y*.007f},.04f);
        }
    }
    if(t%3==0&&s>=2) {
        auto end=remove_if(particles.begin(),particles.end(),[&](const Particle& p) {
            Vec x=p.position;
            if(!isfinite(x.x+x.y+x.z)) throw runtime_error("粒子坐标异常");
            return ribbon?(x.x>92.5f||x.y<1.3f):
                   s!=6 && (abs(x.x)>87||abs(x.z)>87) && x.y>step.level+.13f;
        });
        particles.erase(end,particles.end());
    }
    step.time=t;
    step.count=view.count=int(particles.size());
}
} // namespace liquid
