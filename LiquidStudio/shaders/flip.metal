#include <metal_stdlib>
using namespace metal;
// Three interleaved face lattices, dx = 2. mass and momentum use signed
// fixed-point atomics, never a racy float += on shared grid nodes.
struct P { float4 x,v,C[3]; };
struct Gas { float4 x,v; };
struct Params {
    int n,s,t,ng; float gravity,visc,cohesion,H,rate,agitation,basin; int material;
    float flip; int rev,ny,pass;
};
struct Sum { atomic_int weight[3],momentum[3],mass,voidVol,force[3]; };
struct Face { float4 before,after; }; // before.w = occupied fraction, after.w = boundary flag
struct Cell {float rhs,diag,p0,p1;};
constant int DX=1,DY=10816,DZ=104;
constant int strides[3]={DX,DY,DZ};
constant float3 origin=float3(-104,-6,-104);
constant float scale=8192.;
constant float4 rocks[5]={float4(-31,2,11,1.36),float4(30,-25,10,1.18),float4(40,28,8,1.41),float4(-10,-37,6,1.32),float4(-49,24,7,1.07)};
int ix(int3 p){return p.x+DZ*p.z+DY*p.y;}
int3 cellCoord(int i){return int3(i%104,i/DY,(i/104)%104);}
float3 world(int3 p){return origin+2.f*float3(p);}
float3 grid(float3 p){return (p-origin)*.5f;}
int3 corner(int j){return int3(j&1,(j>>1)&1,j>>2);}
float3 basis(int axis){
    return float3(axis==0?1.f:0.f,axis==1?1.f:0.f,axis==2?1.f:0.f);
}
float3 offset(int axis){return .5f-.5f*basis(axis);}
float3 weights(float3 f,int3 k){return mix(1.f-f,f,float3(k));}
float prod(float3 w){return w.x*w.y*w.z;}
float3 wall(float3 x,int s){
    if(s<2)for(int j=0;j<5;j++){
        float4 r=rocks[j];
        float3 q=float3(r.x,7.,r.y),d=(x-q)/(float3(r.w,.897,1.)*r.z);
        float b=dot(d,d);
        if(b<1.055)x=q+(x-q)*(1.027*rsqrt(max(1e-8f,b)));
    }
    return clamp(x,float3(-95.85,.54,-95.85),float3(95.85,108,95.85));
}
bool solid(float3 x,int s){
    if(x.y<0.)return true;
    if(s<2)for(int j=0;j<5;j++){
        float4 r=rocks[j];
        float3 d=(x-float3(r.x,7.,r.y))/(float3(r.w,.897,1.)*r.z);
        if(dot(d,d)<1.)return true;
    }
    return false;
}
float3 limitSpeed(float3 v,float k){return v*min(1.f,k*rsqrt(1e-9f+dot(v,v)));}
#define INPUT device P* particles [[buffer(0)]],device Sum* sums [[buffer(1)]],device Face* face [[buffer(2)]],device Cell* cell [[buffer(3)]],device Gas* gas [[buffer(4)]],constant Params& c [[buffer(5)]],device atomic_int* head [[buffer(6)]],device int* link [[buffer(7)]],device float4* corr [[buffer(8)]],uint i [[thread_position_in_grid]]
void deposit(device atomic_int* a,float v){ atomic_fetch_add_explicit(a,int(round(v*scale)),memory_order_relaxed); }
float readSum(device atomic_int* a){return float(atomic_load_explicit(a,memory_order_relaxed))/scale;}

kernel void p2g(INPUT) {
    if(i>=uint(c.n))return;
    P p=particles[i];float3 x=p.x.xyz;
    float3 g=grid(x);
    for(int axis=0;axis<3;axis++){
        float3 a=g-offset(axis);
        int3 base=int3(floor(a));float3 f=fract(a);
        for(int j=0;j<8;j++){
            int3 k=corner(j); int id=ix(base+k);
            float w=p.x.w*prod(weights(f,k));
            float vel=p.v[axis]+dot(p.C[axis].xyz,2.f*(float3(k)-f));
            deposit(&sums[id].weight[axis],w);
            deposit(&sums[id].momentum[axis],w*vel);
        }
    }
    float3 a=g-.5f; int3 b=int3(floor(a));float3 f=fract(a);
    for(int j=0;j<8;j++){int3 k=corner(j);deposit(&sums[ix(b+k)].mass,p.x.w*prod(weights(f,k)));}
}
bool border(int3 q,int ny){
    return q.x<1||q.z<1||q.y<1||q.x>102||q.z>102||q.y>=ny-1;
}
kernel void normalizeGrid(INPUT) {
    int3 q=cellCoord(i);float3 v=0.;
    for(int a=0;a<3;a++){
        float m=readSum(&sums[i].weight[a]);
        v[a]=m>.005f?readSum(&sums[i].momentum[a])/m:0.f;
    }
    float3 x=world(q)+1.f;
    float type=solid(x,c.s)?-1.f:0.f;
    float volume=readSum(&sums[i].mass)*.125f;
    face[i].before=float4(v,volume);
    face[i].after=float4(v,type);
}
float sampleFill(device Face* face,float3 x){
    float3 a=grid(x)-.5f;int3 b=int3(floor(a));float3 f=fract(a);
    float val=0.;
    for(int j=0;j<8;j++){int3 k=corner(j);val+=prod(weights(f,k))*face[ix(b+k)].before.w;}
    return val;
}
// Drag on a gas parcel and its opposite impulse on the liquid faces. The
// displaced volume also enters the pressure right hand side.
kernel void coupleGas(INPUT){
    if(i>=uint(c.ng))return;
    Gas g=gas[i];
    float3 x=g.x.xyz,u=0.f;
    float r=g.x.w;
    float fill=sampleFill(face,x);
    for(int axis=0;axis<3;axis++){
        float3 a=grid(x)-offset(axis);
        int3 base=int3(floor(a));float3 f=fract(a);
        for(int j=0;j<8;j++){
            int3 k=corner(j);u[axis]+=prod(weights(f,k))*face[ix(base+k)].before[axis];
        }
    }
    float volume=4.18879f*r*r*r;
    float3 drag=(u-g.v.xyz)*clamp(.54f-.18f*r+.3f*c.visc,.18f,.87f);
    float3 v=g.v.xyz+drag;
    v.y+=c.gravity*(.8f+3.f*r)*(1.f-.76f*c.visc);
    if(fill<.46f){v.y=min(v.y,u.y-.015f); g.v.w-=2.2f;}
    if(fill<.11f)g.v.w=0;
    int id=ix(int3(grid(x)));
    deposit(&sums[id].voidVol,volume);
    for(int a=0;a<3;a++)deposit(&sums[id].force[a],-drag[a]*volume*.35f);
    g.x.xyz=wall(x+limitSpeed(v,2.3),c.s);
    g.v.xyz=v;g.v.w-=1.f;
    g.x.w=clamp(r*pow(clamp((1.f+.01f*(c.H-x.y))/(1.f+.01f*(c.H-g.x.y)),.91f,1.09f),.3333f),.08f,.95f);
    gas[i]=g;
}
kernel void externalForces(INPUT) {
    int3 q=cellCoord(i);
    if(border(q,c.ny))return;
    float3 v=face[i].before.xyz;
    float3 smooth=0.f,weight=0.f;
    for(int j=0;j<6;j++){
        int k=int(i)+(j%2==0?1:-1)*strides[j/2];
        float3 w=smoothstep(.01f,.65f,face[k].before.w);
        smooth+=face[k].before.xyz*w;weight+=w;
    }
    float mu=min(.92f,c.visc*.82f);
    v=mix(v,(smooth+v)/(weight+1.f),mu);
    v.y-=c.gravity;
    for(int a=0;a<3;a++){
        int j=int(i)-strides[a];
        float m=readSum(&sums[i].weight[a]);
        v[a]+=.5f*(readSum(&sums[i].force[a])+readSum(&sums[j].force[a]))/max(m,1.f);
        if(face[i].after.w<0.f||face[j].after.w<0.f)v[a]=0.;
    }
    face[i].after.xyz=v;
}
bool liquidCell(device Face* f,int i){return f[i].before.w>.275f&&f[i].after.w>=0.f;}
kernel void divergence(INPUT) {
    int3 q=cellCoord(i);
    Cell a={0.,0.,0.,0.};
    if(!border(q,c.ny)&&liquidCell(face,i)) {
        float div=0.,diag=0.;
        for(int b=0;b<3;b++){
            int d=strides[b];
            div+=face[i+d].after[b]-face[i].after[b];
            diag+=float(face[i+d].after.w>=0.f)+float(face[i-d].after.w>=0.f);
        }
        float rho=face[i].before.w+.125f*readSum(&sums[i].voidVol);
        // Occupancy feedback limits FLIP density drift. Free cells have p=0.
        a.rhs=-div+min(.36f,max(0.f,rho-1.018f)*.56f);
        a.diag=1.f/max(1.f,diag);
    }
    cell[i]=a;
}
kernel void pressure(INPUT) {
    if(cell[i].diag==0.f)return;
    float sum=0.;
    for(int j=0;j<3;j++){
        int d=strides[j];
        sum+=c.rev?cell[i+d].p1+cell[i-d].p1:cell[i+d].p0+cell[i-d].p0;
    }
    float prev=c.rev?cell[i].p1:cell[i].p0;
    // Weak tensile cut-off avoids air sucking the sheet apart.
    float p=mix(prev,max(-.047f,(sum+cell[i].rhs)*cell[i].diag),.81f);
    if(c.rev)cell[i].p0=p;else cell[i].p1=p;
}
kernel void project(INPUT){
    int3 q=cellCoord(i);
    if(border(q,c.ny))return;
    for(int a=0;a<3;a++){
        int j=int(i)-strides[a];
        if(face[i].after.w>=0.f&&face[j].after.w>=0.f)
            face[i].after[a]-=cell[i].p0-cell[j].p0;
    }
}
kernel void g2p(INPUT){
    if(i>=uint(c.n))return;
    P p=particles[i];
    float3 x=p.x.xyz,old=p.v.xyz,pic=0.,change=0.;
    float strain=0.;
    for(int axis=0;axis<3;axis++){
        float3 a=grid(x)-offset(axis);
        int3 base=int3(floor(a));float3 f=fract(a);
        float3 row=0.;
        for(int j=0;j<8;j++){
            int3 k=corner(j);int id=ix(base+k);
            float3 w=weights(f,k);float weight=prod(w);
            float after=face[id].after[axis];
            pic[axis]+=weight*after;
            change[axis]+=weight*(after-face[id].before[axis]);
            // On the trilinear MAC basis the APIC affine row is the
            // gradient of the interpolant, including 1/dx.
            row+=(float3(k)-.5f)*w.yzx*w.zxy*after;
        }
        row=limitSpeed(row,.48f);
        strain+=dot(row,row);
        p.C[axis].xyz=row*(.88f-.64f*c.visc);
    }
    float3 v=mix(pic,old+change,c.flip);
    p.C[0].w=sampleFill(face,x);
    if(c.s<2){
        float U=(c.s==0?.242f:.61f)*c.rate;
        float edge=smoothstep(58.f,87.f,max(abs(x.z),abs(x.x)));
        v.xz=mix(v.xz,float2(-.37,1.)*U,.012f+.35f*edge);
        v.y*=1.-.43f*edge;
        if(x.z< -52.)v.y+=.011f*sin(.173f*x.x+c.t*.079f);
        v.y+=c.agitation*.024f*sin(.49f*x.x+.51f*x.z+.12f*c.t);
        if(x.z+v.z>95.4f){x.z-=190.6f;v.z=U;}
        if(x.x+v.x< -95.4f){x.x+=190.6f;v.x=-U*.37f;}
    }else if(c.s!=4&&c.s!=5){
        float absorb=smoothstep(46.f,86.f,max(abs(x.z),abs(x.x)));
        v*=1.f-.45f*absorb;
        if(x.y<c.H+2.f&&c.s!=6){
            v.y*=1.f+c.basin*.05f;
            v.y+=c.agitation*.011f*cos(.35f*x.x+.6f*x.z+.29f*c.t);
        }
    }
    if(c.material==1)v*=c.s==6?.968f:.996f;
    if(x.y<.83)v.xz*=c.s==6?.03:.91;
    v=limitSpeed(v,2.29);
    float3 next=wall(x+v,c.s);
    p.C[1].w=sqrt(strain);
    p.C[2].w+=1.;
    p.x.xyz=next;p.v.xyz=next-x;
    particles[i]=p;
    link[i]=atomic_exchange_explicit(&head[ix(int3(grid(next)))],int(i),memory_order_relaxed);
}
// Short-range conservative relaxation prevents clumping at free surfaces.
// This does not replace the staggered velocity pressure projection.
kernel void relax(INPUT) {
    if(i>=uint(c.n))return;
    float3 x=particles[i].x.xyz,delta=0.;
    float mass=particles[i].x.w,neighbors=0.;
    int id=ix(int3(grid(x)));
    for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int a=-1;a<=1;a++){
        int j=atomic_load_explicit(&head[id+a+z*DZ+y*DY],memory_order_relaxed);
        while(j>=0) {
            float3 d=x-particles[j].x.xyz;
            float r2=dot(d,d);
            if(r2<3.24f&&r2>1e-8f){
                float r=sqrt(r2),w=particles[j].x.w,b=1.f-r2/3.24f;
                float separation=.493f*((mass<.9f?.794f:1.f)+(w<.9f?.794f:1.f));
                delta+=d*((max(0.f,separation-r)*.258f/r-c.cohesion*.235f*b*b)*w);
                neighbors+=w*b*b*b;
            }
            j=link[j];
        }
    }
    corr[i]=float4(limitSpeed(delta,.185),neighbors);
}
kernel void finishStep(INPUT) {
    if(i>=uint(c.n))return;
    float3 x=particles[i].x.xyz;
    float3 q=wall(x+corr[i].xyz,c.s);
    particles[i].x.xyz=q;
    particles[i].v.xyz=limitSpeed(particles[i].v.xyz+(q-x)*.57f,2.29);
    particles[i].v.w=corr[i].w;
}
