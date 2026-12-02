import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import sharp from 'sharp';

const costumes = {
  'muse-01': { title: '信号探索员', original: 'muse1.webp' },
  'muse-02': { title: '绿西装创作者', original: 'muse2.webp' },
};
async function buildLineup() {
  const views = ['muse-chief/front.png', ...Object.keys(costumes).map(id => 'muse-wardrobe/'+id+'/'+id+'-front.png')];
  const panels = await Promise.all(views.map(async view => {
    const source = sharp(fileURLToPath(new URL('../studies/'+view, import.meta.url)));
    const square = await source.resize(500, 500).toBuffer();
    return sharp(square).extract({ left: 52, top: 12, width: 396, height: 471 }).toBuffer();
  }));
  await sharp({ create: { width: 1188, height: 471, channels: 3, background: '#f3efe8' } })
    .composite(panels.map((input, i) => ({ input, left: i*396, top: 0 })))
    .webp({ quality: 94 }).toFile(fileURLToPath(new URL('../studies/muse-wardrobe/lineup.webp', import.meta.url)));
}
const role = process.argv[2] ?? 'muse-chief';
if (role === '--lineup') {
  await buildLineup();
  process.exit(0);
}
const chief = role === 'muse-chief';
if (!chief && !costumes[role]) throw new Error('未知 Muse 角色');
const title = chief ? 'Muse 指挥' : 'Muse · ' + costumes[role].title;
const out = new URL(chief ? '../studies/muse-chief/' : '../studies/muse-wardrobe/'+role+'/', import.meta.url);
async function poster(name) {
  return sharp(fileURLToPath(new URL(name, out))).webp({ quality: 93 }).toBuffer();
}
const [original, front, quarter, profile, model, movie, bundle] = await Promise.all([
  readFile(new URL('../'+(chief ? 'muse指挥.webp' : costumes[role].original), import.meta.url)),
  poster(chief ? 'front.png' : role+'-front.png'), poster(chief ? 'three-quarter.png' : role+'-quarter.png'),
  chief ? poster('profile.png') : null, readFile(new URL(chief ? 'walk/muse-walk.glb' : role+'.glb', out)),
  chief ? readFile(new URL('walk/muse-walk.mp4', out)) : null,
  build({ entryPoints: [fileURLToPath(new URL('muse_review_viewer.js', import.meta.url))],
    bundle: true, minify: true, write: false, format: 'iife', legalComments: 'inline' }),
]);
if (chief) {
  const panels = await Promise.all([quarter, profile].map(data =>
    sharp(data).extract({ left: 150, top: 0, width: 1100, height: 1400 }).resize(550, 700).toBuffer()));
  await sharp({ create: { width: 1100, height: 700, channels: 3, background: '#f3efe8' } })
    .composite(panels.map((input, i) => ({ input, left: i * 550, top: 0 })))
    .webp({ quality: 93 }).toFile(fileURLToPath(new URL('standing-views.webp', out)));
}
function picture(data, alt) {
  return '<img alt="'+alt+'" src="data:image/webp;base64,'+data.toString('base64')+'">';
}
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · 站姿与小步走</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f2eb;color:#1f2734;font:15px "Microsoft YaHei UI",sans-serif}
.page{height:100vh;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr) auto;max-width:1600px;margin:auto}
header,footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:16px clamp(16px,4vw,58px)}
h1{margin:0;font-size:clamp(19px,2vw,27px);font-weight:600}nav{display:flex;flex-wrap:wrap;gap:3px}
button,input{font:inherit}button{background:transparent;border:0;border-radius:6px;color:inherit;cursor:pointer;padding:9px 15px}
button[aria-pressed=true]{color:#fff;background:#283752}button:focus-visible,input:focus-visible{outline:3px solid #977642;outline-offset:2px}
main{margin:0 clamp(9px,3vw,48px);min-height:0;position:relative}section{height:100%}
.views{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
figure{height:100%;margin:0;min-width:0;min-height:0;display:grid;grid-template-rows:minmax(0,1fr) auto;background:#fbfaf7;border-radius:8px;overflow:hidden}
img{display:block;width:100%;height:100%;object-fit:contain}figcaption{padding:8px 14px;color:#47505d;font-size:13px}
#stage,#stage canvas{width:100%;height:100%;display:block;touch-action:none}#stage{border-radius:8px;overflow:hidden;background:#eeeae2}
#walk video{display:block;width:100%;height:100%;object-fit:contain;background:#f3f0eb;border-radius:8px}
footer{min-height:50px;justify-content:center;color:#58606b;font-size:13px}label{display:flex;align-items:center;gap:10px}input{accent-color:#293952}
#poseTools{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px 14px}#reset,#playWalk{padding:5px 10px;border:1px solid #c4c5c5}[hidden]{display:none!important}
@media(max-width:680px){header{padding:10px 14px;gap:6px}button{padding:6px 9px}.views{grid-template-columns:1fr;grid-template-rows:1fr 1fr}figure{position:relative}figcaption{position:absolute;bottom:0;left:0;background:#fbfaf7dd;border-radius:0 5px 0 0}footer{padding:9px}}
footer a{color:#344863;text-underline-offset:3px}
</style></head><body><div class="page"><header><h1>${title} · 站姿与小步走</h1><nav aria-label="模型视图">
${chief ? '<button data-tab="walk" aria-pressed="true">两步循环</button>' : ''}<button data-tab="side" aria-pressed="false">${chief ? '侧面与斜侧面' : '四分之三视图'}</button><button data-tab="pair" aria-pressed="${!chief}">正面对照</button><button data-tab="stage" aria-pressed="false">三维试姿</button></nav></header><main>
${movie ? '<section id="walk"><video controls autoplay muted loop playsinline aria-label="小步走循环，左边是斜侧面，右边是正侧面" src="data:video/mp4;base64,'+movie.toString('base64')+'"></video></section>' : ''}
<section id="pair" class="views" ${chief ? 'hidden' : ''}><figure>${picture(original,title+'正面原图')}<figcaption>角色原图</figcaption></figure>
<figure>${picture(front,title+'站姿正面渲染')}<figcaption>${chief ? '站姿母模' : '换装站姿'}</figcaption></figure></section>
<section id="side" ${chief ? 'class="views"' : ''} hidden><figure>${picture(quarter,'斜侧面，脸颊、领口和袖口的前后关系')}<figcaption>四分之三视图</figcaption></figure>${profile ? '<figure>'+picture(profile,'正侧面，后脑、圆肚和脚尖的轮廓')+'<figcaption>正侧面</figcaption></figure>' : ''}</section>
<section id="stage" hidden aria-label="可旋转的站姿模型"></section></main>
<footer><span id="status" role="status"></span><div hidden id="poseTools"><button id="playWalk">播放小步走</button><label id="poseLabel">抬脚摆臂<input type="range" id="pose" min="0" max="100" value="0"></label><button id="reset">回到站姿</button></div>
${chief ? '' : '<a href="'+role+'.blend">Blender 源文件</a><a href="'+role+'.glb" download>下载 GLB</a>'}</footer></div>
<script type="application/octet-stream" id="model">${gzipSync(model,{level:7}).toString('base64')}</script>
<script>${bundle.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`;
await writeFile(new URL('preview.html', out), html);
