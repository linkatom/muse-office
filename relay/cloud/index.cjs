const cloudbase = require('@cloudbase/node-sdk');
const model = require('../model.cjs');
const invites = require('./invites.cjs');
const service = require('../service.cjs');

const spaces = JSON.parse(Buffer.from(process.env.MUSE_RELAY_HASHES || 'e30','base64url').toString('utf8'));
const signingKey = process.env.MUSE_RELAY_SIGNING_KEY;
const webOrigin = process.env.MUSE_RELAY_WEB_ORIGIN;
const collectionName = 'muse_office_relay';
let repository;

function collection() {
  repository ||= cloudbase.init({env:process.env.MUSE_RELAY_ENV,timeout:5000,accessKey:process.env.MUSE_RELAY_DB_KEY}).rdb();
  return repository.from(collectionName);
}

async function read(id) {
  const {data,error} = await collection().select('id,revision,state').eq('id',id).limit(1);
  if (error) throw error;
  return data[0];
}

async function getOrCreate(id) {
  const existing = await read(id);
  if (existing) return existing;
  const seed = {id,revision:0,state:model.empty()};
  const {error} = await collection().upsert(seed,{onConflict:'id',ignoreDuplicates:true});
  if (error) throw error;
  return await read(id);
}

function authenticate(headers) {
  const session = invites.verify(signingKey,'session',headers.authorization?.replace(/^Bearer /,''));
  if (session) return session;
  for (const space of invites.spaces) {
    if (!spaces[space]) continue;
    try { return {space,role:model.identify(headers.authorization,spaces[space])}; }
    catch (error) { if (error.status!==401) throw error; }
  }
  throw Object.assign(new Error('席位登录已失效，请用有效的线上专属链接重新进入。'),{status:401});
}

exports.main = async (event) => {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key,value])=>[key.toLowerCase(),value]));
  const origin = headers.origin;
  const cors = origin === webOrigin ? {
    'Access-Control-Allow-Origin':webOrigin,
    'Access-Control-Allow-Headers':'Authorization, Content-Type',
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Max-Age':'600',
    'Vary':'Origin'
  } : {};
  const reply = (statusCode,data) => ({statusCode,isBase64Encoded:false,headers:{
    ...cors,'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'
  },body:data===undefined?'':JSON.stringify(data)});
  if (origin && origin !== webOrigin) return reply(403,{error:'请从工作室看板打开。'});
  if (event.httpMethod === 'OPTIONS') return reply(204);
  if (event.httpMethod !== 'POST') return reply(405,{error:'请从协作看板发起请求。'});

  try {
    const body = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body;
    if (typeof body !== 'string' || Buffer.byteLength(body)>16384) return reply(400,{error:'请求格式或长度有误。'});
    let action;
    try { action=JSON.parse(body); } catch { return reply(400,{error:'请求格式有误。'}); }
    if (!action || typeof action!=='object' || Array.isArray(action)) return reply(400,{error:'请求格式有误。'});
    const claim=action.action==='join'?service.join(signingKey,action):authenticate(headers);
    const {space}=claim;
    for (let attempt=0; attempt<4; attempt++) {
      const record=await getOrCreate(space);
      const state=record.state;
      const before=JSON.stringify(state);
      const result=service.handle(state,claim,action,signingKey);
      if (JSON.stringify(state)===before) return reply(200,result);
      const {data,error}=await collection().update({revision:record.revision+1,state})
        .eq('id',space).eq('revision',record.revision).select('id');
      if (error) throw error;
      if (data.length===1) return reply(200,result);
    }
    return reply(409,{error:'其他席位同时更新了看板，请刷新后重试。'});
  } catch (error) {
    if (error.status) return reply(error.status,{error:error.message});
    console.error('看板数据库请求失败',error.code || error.name,error.message);
    return reply(503,{error:'看板服务暂时不可用，请稍后刷新。'});
  }
};
