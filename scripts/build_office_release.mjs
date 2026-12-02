import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';

const output=new URL('../dist/office/',import.meta.url);
const scene=await readFile(new URL('../public/scenes/muse-daily.html',import.meta.url),'utf8');
if(!scene.includes('<body>')||!scene.includes('id="asset-room"'))throw Error('日常场景入口无效');
const reference=await sharp(fileURLToPath(new URL('../studies/window-office/blocking/送稿.png',import.meta.url)))
  .resize({width:1280,withoutEnlargement:true}).webp({quality:86}).toBuffer();
const imageName='reference-'+createHash('sha256').update(reference).digest('hex').slice(0,16)+'.webp';
const draft=await build({entryPoints:[fileURLToPath(new URL('daily_draft.js',import.meta.url))],
  bundle:true,format:'iife',minify:true,write:false});
const board=new URL('../relay/public/',import.meta.url);
const config=JSON.parse(await readFile(new URL('../.cloudbase/project.json',import.meta.url)));
const boardHtml=(await readFile(new URL('index.html',board),'utf8')).replace('<body>',
  '<body data-api="'+config.relayApi+'">');
const files={
  'index.html':scene.replace('<body>','<body data-reference="'+imageName+'" data-relay-api="'+config.relayApi+'">'),
  'draft.html':'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Muse 分镜稿</title><body><p id="status">正在打开分镜稿…</p><script>'+draft.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script></body></html>',
  [imageName]:reference,
  'relay/index.html':boardHtml,
  'relay/board.js':await readFile(new URL('board.js',board)),
  'relay/board.css':await readFile(new URL('board.css',board))
};
await mkdir(output,{recursive:true});
for(const name of await readdir(output,{recursive:true,withFileTypes:true})){
  if(name.isDirectory()) continue;
  const relative=[name.parentPath.slice(fileURLToPath(output).length),name.name].filter(Boolean).join('/').replaceAll('\\','/');
  if(!Object.hasOwn(files,relative))throw Error('发布目录中有额外文件，请核对 '+relative);
}
await mkdir(new URL('relay/',output),{recursive:true});
for(const [name,content] of Object.entries(files))await writeFile(new URL(name,output),content);
console.log('腾讯云 /office/ 发布包已生成：'+Object.keys(files).join('、'));
