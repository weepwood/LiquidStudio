#pragma once

#include <array>
#include <cstddef>
#include <filesystem>
#include <memory>
#include <random>
#include <string>
#include <vector>

#ifdef LIQUID_LIVE
#define LIQUID_FAIL(ex) __builtin_trap()
#else
#define LIQUID_FAIL(ex) throw ex
#endif
namespace liquid {
inline constexpr std::array<const char*,9> scenes{
    "stream","rapids","jet","curtain","soft","dark","coil","drops","pour"
};
inline constexpr std::array<const char*,4> materials{"water","honey","milk","oil"};
inline constexpr int capacity = 820000;

// 16 字节对齐，与 Metal 的 float4 一一对应。速度的 w 分量保存邻域权重。
struct alignas(16) Vec {
    float x=0, y=0, z=0, w=0;
    Vec operator+(Vec b) const { return {x+b.x,y+b.y,z+b.z}; }
    Vec operator-(Vec b) const { return {x-b.x,y-b.y,z-b.z}; }
    Vec operator*(float k) const { return {x*k,y*k,z*k}; }
    float norm2() const { return x*x+y*y+z*z; }
};
// position.w = 液体体积，C 的三行存速度的局部仿射部分。
// 不把显示用的细节当成细分粒子。每个子粒子参与下一次动量与质量传输。
struct Particle {
    Vec position, velocity;
    Vec C[3]{};
#ifdef LIQUID_LIVE
    int stream=0, prior=-1; // Previous snapshot index for GPU subgrid transfer.
#endif
};
struct Bubble { Vec position,velocity; }; // w = radius, remaining lifetime
using Bubbles=std::vector<Bubble>;
struct Stats { long splits=0,merges=0,entrained=0; double massError=0; };
struct Physics {
    int flip=-1,refine=100,bubbles=100,iterations=22;
};
using Particles = std::vector<Particle>;
#ifndef LIQUID_LIVE
static_assert(sizeof(Particle)==80 && offsetof(Particle, velocity)==16);
#endif

struct Options {
    int scene=2, material=-1, rate=100, size=100, viscosity=-1;
    int rough=-1, basin=28, dye=-1, key=-1;
    int width=960, samples=8, frames=96, start=0;
    bool cpu=false;
    Physics physics;
    std::filesystem::path output="liquid.mp4", resources, report, gasOutput;
};

// 前后端共用一个参数布局。重力与速度使用仿真步长为时间单位。
struct Step {
    int count, scene, time, reserved;
    float gravity, viscosity, cohesion, level;
    float rate, agitation, basin;
    int material;
};
struct View {
    int width,height,scene,frame,samples,count,reserved,depth;
    float zoom,aperture,gain,iso;
    int material;
    float absorption,light,level;
};
static_assert(sizeof(Step)==48 && sizeof(View)==64);

struct Scene {
    Options options;
    Step step{};
    View view{};
    int warmup=0;
    Particles particles;
    explicit Scene(Options options);
    void emit(int time);
private:
    std::mt19937 random;
    void add(Vec position, Vec velocity, float jitter);
};

struct Solver {
    virtual ~Solver()=default;
    Bubbles gas;
    Stats stats;
    virtual void advance(Particles& particles, Step params)=0;
};
struct Renderer {
    virtual ~Renderer()=default;
    // 返回 RGBA8。指针在下一次 render 之前有效。
    virtual const unsigned char* render(const Particles&, View,const Bubbles&)=0;
};
void adapt(Particles&,Bubbles&,Stats&,const Step&,const Physics&);
std::unique_ptr<Solver> makeFlipCPU(Physics settings);
#ifdef LIQUID_METAL
std::unique_ptr<Solver> makeFlip(const std::filesystem::path& root,Physics settings);
std::unique_ptr<Renderer> makeTracer(const std::filesystem::path& root);
#endif
} // namespace liquid
