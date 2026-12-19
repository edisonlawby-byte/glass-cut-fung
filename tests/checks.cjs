const assert = require('node:assert/strict');
const { createHandler, hashPassword, emptyStore } = require('../lib/server');
module.exports = async function checks() {
  const results = [];
  let data = null, etag = 0, time = Date.now();
  const storage = {
    async read() { return { data: data ? structuredClone(data) : null, etag: etag || null }; },
    async write(next, expected) { if ((etag || null) !== expected) throw Object.assign(new Error('Race'),{ code:'CONFLICT' }); data=structuredClone(next); etag++; }
  };
  const env = { APP_ORIGIN:'https://fung.example.com', SESSION_SECRET:'test-only-session-key-with-at-least-32-characters', ADMIN_PASSWORD_HASH:hashPassword('admin test password'), USER_PASSWORD_HASH:hashPassword('fung test password') };
  const handler = createHandler({ storage, env, now:()=>time });
  async function call(body, cookie, origin=env.APP_ORIGIN) {
    let result; const headers={};
    await handler({ method:'POST', headers:{origin,'content-type':'application/json',cookie},body },{ setHeader(k,v){headers[k]=v;}, statusCode:200, end(value){result={status:this.statusCode,body:JSON.parse(value),headers};} });
    return result;
  }
  assert.equal((await call({action:'session'})).status,401);
  assert.equal((await call({action:'login',username:'fung',password:'wrong'})).status,401);
  assert.equal((await call({action:'login',username:'fung',password:'fung test password'},null,'https://evil.example')).status,403);
  results.push('Unauthenticated access and cross-site requests denied');
  let response=await call({action:'login',username:'fung',password:'fung test password'});
  assert.equal(response.body.admin,false); const fung=response.headers['Set-Cookie'].split(';')[0];
  assert.match(response.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);
  response=await call({action:'login',username:'admin',password:'admin test password'});
  const admin=response.headers['Set-Cookie'].split(';')[0];
  assert.equal(response.body.admin,true);
  assert.equal((await call({action:'list',collection:'ws'},fung)).status,403);
  assert.equal((await call({action:'get',path:'ws/admin'},fung)).status,403);
  assert.equal((await call({action:'save',user:'admin',state:{}},fung)).status,403);
  assert.equal((await call({action:'get',path:'bk/fung'},fung)).status,403);
  results.push('First user remains a user and cannot read or write admin data');
  const state={settings:{currency:'IDR'},order:{lines:[]},glass:[],sales:[],leftovers:[],products:[]};
  response=await call({action:'save',state,revision:0},fung); assert.equal(response.status,200);
  assert.equal((await call({action:'save',state,revision:0},fung)).status,409);
  assert.equal((await call({action:'save',state:{},revision:1},fung)).status,400);
  assert.equal((await call({action:'get',path:'ws/fung'},admin)).body.document.revision,1);
  results.push('Workspace validates input and rejects stale saves');
  time+=3600001;
  state.sales.push({id:'sale1',revenue:100,material:50,other:5});
  assert.equal((await call({action:'save',state,revision:1},fung)).status,200);
  const backups=(await call({action:'get',path:'bk/fung'},admin)).body.document.list;
  assert.ok(backups.length>=1);
  assert.equal((await call({action:'restore',user:'fung',slot:backups[0].slot,revision:2},fung)).status,403);
  assert.equal((await call({action:'restore',user:'fung',slot:backups[0].slot,revision:1},admin)).status,409);
  assert.equal((await call({action:'restore',user:'fung',slot:backups[0].slot,revision:2},admin)).status,200);
  assert.equal(data.workspaces.fung.state.sales.length,0);
  assert.equal(data.backups.fung[0].state.sales.length,1);
  results.push('Admin restore preserves the previous version and user cannot restore');
  assert.equal((await call({action:'feedback',item:{type:'idea',text:'Track blade wear please',page:'plan'}},fung)).status,200);
  const item=data.feedback.fung[0];
  assert.equal((await call({action:'feedback',id:item.id,patch:{reply:'forged'}},fung)).status,403);
  assert.equal((await call({action:'feedback',user:'fung',id:item.id,patch:{reply:'Planned',status:'planned'}},admin)).status,200);
  assert.equal(data.feedback.fung[0].reply,'Planned');
  results.push('Feedback reaches admin and only admin can reply');
  const simultaneous = await Promise.all([
    call({action:'save',user:'fung',state,revision:3},admin),
    call({action:'save',state,revision:3},fung)
  ]);
  assert.deepEqual(simultaneous.map(x=>x.status).sort(),[200,409]);
  assert.equal(data.workspaces.fung.revision,4);
  for (let i=0;i<10;i++) assert.equal((await call({action:'snapshot',user:'fung',revision:4},admin)).status,200);
  assert.equal(data.backups.fung.length,8);
  results.push('Concurrent writers cannot lose updates and backup retention is bounded');
  assert.equal((await call({action:'password',user:'fung',password:'new fung password'},admin)).status,200);
  assert.equal((await call({action:'session'},fung)).status,401);
  assert.equal((await call({action:'login',username:'fung',password:'fung test password'})).status,401);
  response=await call({action:'login',username:'fung',password:'new fung password'});
  assert.equal(response.status,200);
  const fresh=response.headers['Set-Cookie'].split(';')[0];
  assert.equal((await call({action:'password',user:'admin',password:'attacker password'},fresh)).status,403);
  assert.equal((await call({action:'password',current:'wrong',password:'another password'},fresh)).status,401);
  results.push('Admin password recovery revokes old sessions without losing data');
  const before=JSON.stringify(data.workspaces.fung);
  for(let i=0;i<9;i++) response=await call({action:'login',username:'fung',password:'wrong'});
  assert.equal(response.status,429); assert.equal(JSON.stringify(data.workspaces.fung),before);
  results.push('Persistent login throttling protects accounts');
  time+=900001;
  response=await call({action:'login',username:'fung',password:'new fung password'});
  assert.equal(response.status,200);
  const expired=response.headers['Set-Cookie'].split(';')[0];
  time+=12*3600000+1;
  assert.equal((await call({action:'session'},expired)).status,401);
  results.push('Sessions expire after twelve hours');
  const setup=createHandler({storage,env:{}}); let status;
  await setup({method:'POST',headers:{},body:{}},{setHeader(){},end(){status=this.statusCode;}});
  assert.equal(status,503); results.push('Missing configuration keeps data inaccessible');
  const provisioned = { APP_ORIGIN:env.APP_ORIGIN, SESSION_SECRET:env.SESSION_SECRET, ADMIN_PASSWORD:'fresh admin password', USER_PASSWORD:'fresh user password' };
  async function provisionCall(server,body,cookie) {
    let result; const headers={};
    await server({method:'POST',headers:{origin:env.APP_ORIGIN,'content-type':'application/json',cookie},body},{setHeader(k,v){headers[k]=v;},end(text){result={status:this.statusCode,body:JSON.parse(text),headers};}});
    return result;
  }
  const provisionedHandler=createHandler({storage,env:provisioned,now:()=>time});
  response=await provisionCall(provisionedHandler,{action:'login',username:'admin',password:'fresh admin password'});
  assert.equal(response.status,200);
  const provisionedCookie=response.headers['Set-Cookie'].split(';')[0];
  const coldStart=createHandler({storage,env:provisioned,now:()=>time});
  assert.equal((await provisionCall(coldStart,{action:'session'},provisionedCookie)).status,200);
  results.push('Vercel-provisioned password sessions survive server cold starts');
  return results;
};
