import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';

const out = new URL('../studies/window-office/', import.meta.url);
const js = await build({
  entryPoints: [fileURLToPath(new URL('window_office_viewer.js', import.meta.url))],
  write: false, bundle: true, format: 'iife', minify: true, legalComments: 'inline',
});
async function poster(name) {
  const source = fileURLToPath(new URL(name + '.png', out));
  const data = await sharp(source).webp({ quality: 91 }).toBuffer();
  return 'data:image/webp;base64,' + data.toString('base64');
}
const [room, desk, seated, glb] = await Promise.all([
  poster('room'), poster('desk'), poster('seated'), readFile(new URL('window-office.glb', out)),
]);
const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Muse 指挥的窗边办公室</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e5e0d5;color:#302f29;font:14px "Microsoft YaHei UI","PingFang SC",sans-serif}
.page{height:100vh;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr) auto;max-width:1800px;margin:auto}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px clamp(15px,4vw,62px);background:#f6f2e9}
h1{font-size:clamp(16px,2.1vw,23px);font-weight:600;margin:0;color:#343d35}nav{display:flex;gap:3px;border:1px solid #d5d5c8;border-radius:9px;padding:3px}
button{font:inherit;border:0;cursor:pointer;background:transparent;color:#374138;padding:8px 14px;border-radius:6px;white-space:nowrap}
button[aria-pressed=true],#mode{background:#425b50;color:white}button:focus-visible{outline:3px solid #a7753d;outline-offset:2px}button:disabled{opacity:.6}
main{position:relative;overflow:hidden;background:#e5e0d5;min-height:0}main img,#realtime,#realtime canvas{width:100%;height:100%;display:block}
main img{object-fit:contain}#realtime{position:absolute;inset:0;touch-action:none}main [hidden]{display:none}
footer{min-height:54px;color:#556057;font-size:13px}#mode{margin-left:auto}#status{font-size:12px}
@media(max-width:650px){header,footer{padding:11px 12px;gap:6px}header{flex-wrap:wrap}h1{font-size:16px}button{padding:7px 9px;font-size:13px}}
</style></head><body><div class="page">
<header><h1>Muse 指挥的窗边办公室</h1><nav aria-label="选择视角"><button data-view="room" aria-pressed="true">房间全景</button><button data-view="desk" aria-pressed="false">工位近景</button><button data-view="seated" aria-pressed="false">角色与座椅</button></nav></header>
<main><img id="poster" alt="窗边办公室全景"><div id="realtime" hidden></div></main>
<footer><span id="status" role="status"></span><button id="mode" aria-pressed="false">旋转查看</button></footer></div>
<script type="application/octet-stream" id="room">${room}</script>
<script type="application/octet-stream" id="desk">${desk}</script>
<script type="application/octet-stream" id="seated">${seated}</script>
<script type="application/octet-stream" id="model">${gzipSync(glb,{level:7}).toString('base64')}</script>
<script>${js.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`;
await writeFile(new URL('preview.html', out),html);
