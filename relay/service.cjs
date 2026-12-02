const model=require('./model.cjs');
const invites=require('./cloud/invites.cjs');

function join(secret,action) {
  const invitation=invites.verify(secret,'invite',action.invite);
  if (!invitation || invitation.role!==action.seat)
    throw Object.assign(new Error('专属链接已失效或席位不匹配。'),{status:401});
  const session=invites.issue(secret,'session',invitation.space,invitation.role,invitation.expires);
  return {...invites.verify(secret,'session',session),session};
}

function handle(state,claim,action,secret) {
  const {space,role,expires,inviteExpires,session}=claim;
  if (!Object.hasOwn(model.names,role) && !Object.hasOwn(state.members || {},role))
    throw Object.assign(new Error('席位不存在，请重新打开专属入口。'),{status:401});
  const reading=action.action==='view' || action.action==='join';
  const receipt=reading?undefined:model.perform(state,role,action);
  model.recordActivity(state,role,action.action);
  let invitation;
  if (action.action==='member-add' || action.action==='member-invite') {
    const seat=action.action==='member-add'?'member-'+action.requestId:action.seat;
    invitation={seat,token:invites.issue(secret,'invite',space,seat)};
  }
  return {board:model.view(state,role),receipt,invitation,session,
    accessValidity:expires ? {sessionExpiresAt:expires*1000,inviteExpiresAt:inviteExpires ? inviteExpires*1000 : null} : undefined};
}

module.exports={join,handle};
