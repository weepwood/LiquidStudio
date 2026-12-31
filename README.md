# 液态影棚 · LiquidStudio

[**直达蓝眼泪海滩**](https://weepwood.github.io/LiquidStudio/#beach)　[**直达雨林瀑布**](https://weepwood.github.io/LiquidStudio/#rainforest)　[打开实时实验室](https://weepwood.github.io/LiquidStudio/)　[操作与技术说明](LiquidStudio/README.md)　[入水模拟与实测](LiquidStudio/运动稳定性.md)

在浏览器里移动喷口、拨动液面，观察水柱入水时的飞沫、气泡和涟漪。共十一种场景。前九景可以切换清水、蜂蜜、牛奶和植物油，蓝眼泪海滩有独立的夜景与发光设置。模拟在设备上实时运行。

## 蓝眼泪海滩

[![拨动近岸浅水时，蓝光在礁石周围亮起](LiquidStudio/蓝眼泪海滩.jpg)](https://weepwood.github.io/LiquidStudio/#beach)

按 **0** 进入海滩，在画面下半部沿礁石划一道弧，松开后看蓝色光点渐渐消退。按 **P** 查看发光分布，按 **M** 切换微澜、静湾、潮涌和浅滩。[查看操作与实现方案](LiquidStudio/蓝眼泪海滩.md)　[项目优化方向](LiquidStudio/优化方向.md)

## 雨林瀑布

[![雨林瀑布实时渲染](雨林瀑布-实时海报.jpg)](https://weepwood.github.io/LiquidStudio/#rainforest)

新增场景按你提供的热带雨林瀑布素材重做，场景由程序化三维岩壁、苔藓、树冠、树干、瀑布体积、水潭和水下介质实时构成。视频只用于构图和光色参考，渲染链路不采样视频帧。瀑布水丝、入水飞溅、浅水回流、体积雾和水下反射均与波场和 tracer 状态同步。可以拖动水潭、投放落滴，并切换晨雾、苔潭、暴雨和静池。

[查看材质对比](雨林瀑布-材质对比.jpg)　[查看前后对比](雨林瀑布-前后对比.jpg)　[下载动态实渲](雨林瀑布-动态实渲.mp4)

## 试试水柱和水帘

[![九个流体场景的 WebGPU 实时渲染截图](WebGPU九景实渲.jpg)](https://weepwood.github.io/LiquidStudio/)

1. 按 **3** 选收束水柱，拖动水柱上端，再点水龙头关阀。观察已经流出的液体何时抵达水面。
2. 按 **4** 换成薄层水帘。按 **P** 在液面和三维粒子之间切换，对照飞沫、气泡和泡沫的位置。
3. 按 **M** 切换液体，按**空格**定格。在 WebGPU 模式下，等待画面累积到 48 spp 后可保存单帧。

建议开启浏览器硬件加速。右上角显示当前渲染模式。WebGPU 模式支持粒子细化和双层深度追踪，兼容模式会减少细节。[查看同帧对照](LiquidStudio/入水与粒子实测.jpg)

## 本地运行

下载仓库并解压，双击根目录的 [水流质感实验室.html](水流质感实验室.html) 即可离线使用。页面已内嵌 WebAssembly、着色器、缩略图和环境纹理。

海滩和雨林瀑布在 GPU 上独立求解浅水波。蓝眼泪使用分层发光输运，雨林瀑布使用实时瀑布、雾气和体积光分支。前九景的 C++ FLIP/APIC 求解器通过 WebAssembly 在后台线程运行。WebGPU 负责细化粒子、更新入水区域的波面与二级粒子，并绘制液面。工程另附 macOS 上的 [C++ 与 Metal 离线渲染器](LiquidStudio/README.md#编译并输出)。预渲染视频和本机离线样片包不随仓库分发。

## 开发与部署

需要 Python 3.9+ 和 Node.js 20+。修改 C++ 求解器后先用 Zig 0.14.1 运行 `./LiquidStudio/ui/compile-wasm.sh`。仅修改网页时可直接使用仓库内的 WebAssembly 模块。

在仓库根目录运行下列命令，验证场景并重新生成单文件页面。

```sh
node LiquidStudio/tests/live.cjs
node LiquidStudio/tests/motion.cjs
node LiquidStudio/tests/shore.cjs
node LiquidStudio/tests/replay_determinism.cjs
mkdir -p _site
rm -f _site/index.html
python3 -B LiquidStudio/ui/build.py --out _site/index.html
cp _site/index.html 水流质感实验室.html
```

推送到 `main` 后，[GitHub Actions](https://github.com/weepwood/LiquidStudio/actions/workflows/pages.yml) 会重新测试并构建，核对生成结果与仓库内的单文件页面一致，然后仅将 `_site/index.html` 部署到 GitHub Pages。

环境贴图和石材纹理取自 Poly Haven，见[素材来源与 CC0 说明](LiquidStudio/README.md#资源)。
