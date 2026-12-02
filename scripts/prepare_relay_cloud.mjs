import {build} from 'esbuild';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {randomBytes, createHash} from 'node:crypto';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import model from '../relay/model.cjs';
import invites from '../relay/cloud/invites.cjs';
import {writeHandout} from '../relay/handout.mjs';

const project = new URL('../',import.meta.url);
const config = JSON.parse(await readFile(new URL('.cloudbase/project.json',project)));
const directory = join(process.env.LOCALAPPDATA || homedir(),'MuseOfficeRelay');
const deploy = pathToFileURL(join(directory,'cloud-deploy')+'/');
const credentialsFile = join(directory,'cloud-seats.json');
const databaseKey = JSON.parse(await readFile(join(directory,'cloud-database.json'))).key;
const origin = 'https://earth-observation-demo-dc30d4676-1302277736.tcloudbaseapp.com';
const spaces = invites.spaces;
await mkdir(directory,{recursive:true,mode:0o700});
const fresh = Object.fromEntries(spaces.map(space=>[space,Object.fromEntries(
  Object.keys(model.names).map(role=>[role,randomBytes(32).toString('base64url')]))]));
try { await writeFile(credentialsFile,JSON.stringify(fresh),{flag:'wx',mode:0o600}); }
catch (error) { if (error.code!=='EEXIST') throw error; }
const keys = JSON.parse(await readFile(credentialsFile));
const signingFile = join(directory,'cloud-invite-signing.txt');
try { await writeFile(signingFile,randomBytes(32).toString('base64url'),{flag:'wx',mode:0o600}); }
catch (error) { if (error.code!=='EEXIST') throw error; }
const signingKey = (await readFile(signingFile,'utf8')).trim();
const invitations=Object.fromEntries(Object.keys(model.names).map(role=>[role,invites.issue(signingKey,'invite','office',role)]));
writeHandout(directory,3789,invitations,origin);
const hashes = Object.fromEntries(spaces.map(space=>[space,Object.fromEntries(Object.entries(keys[space]).map(
  ([seat,key])=>[seat,createHash('sha256').update(key).digest('hex')]))]));

await mkdir(new URL('function/',deploy),{recursive:true});
await build({
  entryPoints:[fileURLToPath(new URL('relay/cloud/index.cjs',project))],
  outfile:fileURLToPath(new URL('function/index.js',deploy)),platform:'node',format:'cjs',
  target:'node20',bundle:true,external:['@cloudbase/node-sdk']
});
for (const file of ['package.json','package-lock.json']) {
  await copyFile(new URL('relay/cloud/'+file,project),new URL('function/'+file,deploy));
}
await writeFile(new URL('cloudbaserc.json',deploy),JSON.stringify({envId:config.envId,functions:[{
  name:'muse-office-relay',dir:'function',handler:'index.main',runtime:'Nodejs20.19',timeout:12,memorySize:256,
  envVariables:{MUSE_RELAY_HASHES:Buffer.from(JSON.stringify(hashes)).toString('base64url'),MUSE_RELAY_WEB_ORIGIN:origin,
    MUSE_RELAY_ENV:config.envId,MUSE_RELAY_DB_KEY:databaseKey,MUSE_RELAY_SIGNING_KEY:signingKey}
}]},null,2));
console.log('云函数发布目录已生成。');
