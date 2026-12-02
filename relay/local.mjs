import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import model from './model.cjs';
import invites from './cloud/invites.cjs';
import service from './service.cjs';
import { writeHandout } from './handout.mjs';

const defaultDirectory=join(process.env.LOCALAPPDATA || homedir(),'MuseOfficeRelay');
const assets=new Map([['/relay/',['index.html','text/html']],['/relay/board.css',['board.css','text/css']],['/relay/board.js',['board.js','text/javascript']]]);
export function createRelay(port, directory=defaultDirectory) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(directory,'relay.sqlite'));
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS relay (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const add=db.prepare('INSERT OR IGNORE INTO relay VALUES (?,?)');
  const get=db.prepare('SELECT value FROM relay WHERE name=?');
  const put=db.prepare('UPDATE relay SET value=? WHERE name=?');
  const candidates=Object.fromEntries(Object.keys(model.names).map(role=>[role,randomBytes(32).toString('base64url')]));
  add.run('seats',JSON.stringify(candidates));
  add.run('board',JSON.stringify(model.empty()));
  add.run('invite-signing',randomBytes(32).toString('base64url'));
  const secret=get.get('invite-signing').value;
  const keys=JSON.parse(get.get('seats').value);
  const hashes=Object.fromEntries(Object.entries(keys).map(([role,key])=>[role,model.digest(key)]));
  const handout=writeHandout(directory,port,keys);
  const read=()=>JSON.parse(get.get('board').value);
  db.exec('BEGIN IMMEDIATE');
  try {
    const state=read();
    if(model.upgrade(state)) put.run(JSON.stringify(state),'board');
    db.exec('COMMIT');
  } catch(error) {db.exec('ROLLBACK');db.close();throw error;}
  async function route(req,res,pathname,readBody,sendJson) {
    if(pathname==='/relay') {res.writeHead(308,{Location:'/relay/'+(req.url.includes('?')?req.url.slice(req.url.indexOf('?')):'')}); res.end(); return;}
    const local=req.socket.remoteAddress;
    if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(local)) return sendJson(res,403,{error:'本机试用仅限本机浏览器'});
    if(pathname==='/relay/api' && req.method==='POST') {
      const action=await readBody(req,16*1024);
      if(!action || typeof action!=='object' || Array.isArray(action)) return sendJson(res,400,{error:'请求格式不正确'});
      const claim=action.action==='join'?service.join(secret,action):
        invites.verify(secret,'session',req.headers.authorization?.replace(/^Bearer /,'')) ||
        {space:'office',role:model.identify(req.headers.authorization,hashes)};
      db.exec('BEGIN IMMEDIATE');
      let response;
      try {
        const state=read();
        const before=JSON.stringify(state);
        response=service.handle(state,claim,action,secret);
        const after=JSON.stringify(state);
        if(after!==before) put.run(after,'board');
        db.exec('COMMIT');
      } catch(e) {db.exec('ROLLBACK');throw e;}
      return sendJson(res,200,response);
    }
    const asset=assets.get(pathname);
    if(!asset || req.method!=='GET') return sendJson(res,404,{error:'看板页面不存在'});
    const data=readFileSync(new URL('./public/'+asset[0],import.meta.url));
    res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'no-store',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
    res.end(data);
  }
  return {route,handout,close:()=>db.close()};
}
