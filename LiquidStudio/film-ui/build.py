"""Reassemble editable UI code with the media and statistics from a studio page."""
import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--source', type=Path, default=HERE.parent.parent/'离线成片工作台.html')
parser.add_argument('--out', type=Path, required=True)
args = parser.parse_args()
if args.out.exists():
    parser.error('输出文件已存在')
def read(filename):
    return (HERE/filename).read_text(encoding='utf8')

media = []
payload = {}
with args.source.open(encoding='utf8') as src:
    for line in src:
        if line.startswith('<script type="application/octet-stream" id="take'):
            media.append(line)
        for key, var in [('STATS','samples'),('THUMBS','images')]:
            prefix = 'const '+var+'='
            if line.startswith(prefix):
                payload[key] = line[len(prefix):].strip().removesuffix(';')
if (len(media)!=36 or len(json.loads(payload.get('STATS','{}')))!=36 or
        len(json.loads(payload.get('THUMBS','[]')))!=9):
    parser.error('输入文件缺少完整的视频、采样记录或缩略图')
head, end = read('shell.html').replace('/*CSS*/',read('style.css')).split('<script>/*APP*/</script>')
ui = read('ui.js').replace('/*COMPARE*/',read('compare.js'))
for marker, data in payload.items():
    ui = ui.replace(marker,data,1)
ui += '\n'+read('client.js')
with args.out.open('x',encoding='utf8',newline='') as out:
    out.write(head)
    out.writelines(media)
    out.write('<script>'+ui+'</script>'+end)
