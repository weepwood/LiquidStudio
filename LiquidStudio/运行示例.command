#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
for tool in cmake clang++ ffmpeg;do
    if ! command -v "$tool" >/dev/null;then
        echo "缺少 $tool，请查看 README.md。"
        exit 1
    fi
done
build=$(mktemp -d "${TMPDIR:-/tmp}/LiquidStudio.XXXXXXXX")
trap 'rm -rf -- "$build"' EXIT
cmake -S . -B "$build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$build" --parallel 4
ctest --test-dir "$build" --output-on-failure
movie="jet-$(date +%Y%m%d-%H%M%S).mp4"
"$build/liquid" --scene jet --material water --width 960 --spp 10 --out "$movie"
echo "渲染完成，视频保存在工程目录的 $movie"
