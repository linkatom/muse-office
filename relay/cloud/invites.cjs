const {createHmac,timingSafeEqual} = require('node:crypto');
const {names,memberIdPattern} = require('../model.cjs');

const spaces = ['office','acceptance'];
const lifetimes = {invite:14*86400,session:14*86400};
function sign(secret,data) {
  return createHmac('sha256',secret).update(data).digest('base64url');
}
function issue(secret,kind,space,role,inviteExpires) {
  const expires = Math.floor(Date.now()/1000)+lifetimes[kind];
  const body = Buffer.from(JSON.stringify({kind,space,role,expires,inviteExpires})).toString('base64url');
  return body+'.'+sign(secret,body);
}
function verify(secret,kind,token) {
  if (!secret || typeof token!=='string' || !/^[\w-]{10,240}\.[\w-]{43}$/.test(token)) return null;
  const [body,signature] = token.split('.');
  if (!timingSafeEqual(Buffer.from(signature),Buffer.from(sign(secret,body)))) return null;
  const claim = JSON.parse(Buffer.from(body,'base64url'));
  if (claim.kind!==kind || !spaces.includes(claim.space) || !(Object.hasOwn(names,claim.role) || memberIdPattern.test(claim.role)) ||
      claim.expires<=Math.floor(Date.now()/1000)) return null;
  return claim;
}

module.exports = {spaces,issue,verify};
