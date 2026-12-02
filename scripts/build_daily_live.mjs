import { readFile, writeFile, stat, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { packStudioGLB } from './pack_studio_glb.mjs';

const cache=join(tmpdir(),'muse-daily-studio');
const roles=['green','blue','gray'];
const packTime=(await stat(new URL('pack_studio_glb.mjs',import.meta.url))).mtimeMs;
async function asset(name) {
  const path=join(cache,name+'.glb'), dest=path+'.gz';
  const cached=await stat(dest).catch(()=>null);
  if (!cached || cached.mtimeMs<Math.max(packTime,(await stat(path)).mtimeMs)) await writeFile(dest,await packStudioGLB(path,name));
  return '<script type="application/octet-stream" id="asset-'+name+'">'+(await readFile(dest)).toString('base64')+'</script>';
}
const sceneFile=new URL('../public/scenes/muse-daily.html',import.meta.url);
const reuseScene=process.argv[2]==='--from-scene';
if(process.argv[2]&&!reuseScene) {
  await asset(process.argv[2]);
} else {
  const baseline=reuseScene?await readFile(sceneFile,'utf8'):null;
  function embedded(id){
    const block=baseline.match(new RegExp('<script [^>]*id="'+id+'">([\\s\\S]*?)</script>'));
    if(!block)throw Error('场景基线缺少 '+id);
    return block;
  }
  const parts=[];
  for(const name of ['room','paper',...roles]) parts.push(reuseScene?embedded('asset-'+name)[0]:await asset(name));
  const data=reuseScene?JSON.parse(embedded('takes')[1]):{};
  if(!reuseScene)for(const name of roles)data[name]=JSON.parse(await readFile(join(cache,name+'.json'),'utf8'));
  const motion=Object.fromEntries(roles.map(name=>{
    const {clips,events,routes,screenOpened}=data[name];
    return [name,{clips,events,routes,screenOpened}];
  }));
  await writeFile(new URL('../public/scenes/storyboard-motion.json',import.meta.url),JSON.stringify(motion));
  const template=await readFile(new URL('daily_studio.html',import.meta.url),'utf8');
  const svg=await readFile(new URL('../studies/studio-layout/工作室俯视布局·双屏与资料柜.svg',import.meta.url),'utf8');
  // The source's logo groups contain their own nested gradient definitions.
  const defs=svg.match(/^<defs\b[^>]*>[\s\S]*?^<\/defs>/m)[0];
  const bakedScreens=reuseScene?JSON.parse(embedded('screens')[1]):null;
  const displays=bakedScreens?.displays??JSON.parse(await readFile(join(cache,'displays.json'),'utf8'));
  const gallery=bakedScreens?.gallery??JSON.parse(await readFile(join(cache,'gallery.json'),'utf8'));
  const bundle=await build({entryPoints:[fileURLToPath(new URL('daily_viewer.js',import.meta.url))],
    bundle:true,format:'iife',minify:true,write:false,legalComments:'inline'});
  const html=template.replace('<!--ASSETS-->',()=>parts.join('\n'))
    .replace('/*TAKES*/',()=>JSON.stringify(data))
    .replace('/*SCREENS*/',()=>JSON.stringify({defs,displays,gallery}).replaceAll('<','\\u003c'))
    .replace('/*VIEWER*/',()=>bundle.outputFiles[0].text.replaceAll('</script','<\\/script'));
  const pending=new URL('muse-daily.'+randomUUID()+'.tmp',sceneFile);
  try{
    await writeFile(pending,html);
    await rename(pending,sceneFile);
  }finally{
    await rm(pending,{force:true});
  }
}
