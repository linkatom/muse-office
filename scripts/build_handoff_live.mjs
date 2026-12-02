import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { packStudioGLB } from './pack_studio_glb.mjs';

const cache = pathJoin(tmpdir(),'muse-handoff-live');
const out = new URL('../public/scenes/',import.meta.url);
const assets = [];
for (const name of ['room','creator','chief','paper']) {
  const bytes = await packStudioGLB(pathJoin(cache,name+'.glb'),name);
  assets.push('<script id="asset-'+name+'" type="application/octet-stream">'+bytes.toString('base64')+'</script>');
}
const code = await build({entryPoints:[fileURLToPath(new URL('handoff_live_viewer.js',import.meta.url))],
  bundle:true, format:'iife', minify:true, write:false, legalComments:'inline'});
const template = await readFile(new URL('handoff_live.html',import.meta.url),'utf8');
const fps = (await readFile(pathJoin(cache,'fps.txt'),'utf8')).trim();
const html = template.replace('__FPS__',fps).replace('<!--ASSETS-->',()=>assets.join('\n'))
  .replace('/*VIEWER*/',()=>code.outputFiles[0].text.replaceAll('</script','<\\/script'));
await mkdir(out,{recursive:true});
await writeFile(new URL('muse-handoff.html',out),html);
console.log('实时排演已生成', (Buffer.byteLength(html)/1024/1024).toFixed(1), 'MiB');
