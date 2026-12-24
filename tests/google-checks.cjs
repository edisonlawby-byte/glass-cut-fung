const assert=require('node:assert/strict');
const {createHandler}=require('../lib/server');
module.exports=async function(){
 let data=null,etag=0;
 const storage={async read(){return {data:data?structuredClone(data):null,etag:etag||null};},async write(next,expected){if((etag||null)!==expected)throw Object.assign(Error('Conflict'),{code:'CONFLICT'});data=structuredClone(next);etag++;}};
 const env={APP_ORIGIN:'https://fung.example.com',ADMIN_EMAIL:'edisonlawby@gmail.com',GOOGLE_CLIENT_ID:'test-client',SESSION_SECRET:'test-secret-with-at-least-thirty-two-characters'};
 const handler=createHandler({storage,env,verifyGoogle:async token=>{if(token==='forged')throw Error('Invalid');return JSON.parse(token);}});
 async function call(body,cookie,origin=env.APP_ORIGIN){let output;const headers={};await handler({method:'POST',headers:{origin,'content-type':'application/json',cookie},body},{setHeader(k,v){headers[k]=v;},end(text){output={status:this.statusCode,body:JSON.parse(text),headers};}});return output;}
 async function login(email,sub){const c=await call({action:'googleConfig'});return call({action:'googleLogin',credential:JSON.stringify({email,sub,email_verified:true,nonce:c.body.nonce,name:'Test'})},c.headers['Set-Cookie'].split(';')[0]);}
 assert.equal((await call({action:'session'})).status,401);
 assert.equal((await call({action:'googleConfig'},null,'https://evil.example')).status,403);
 let r=await login('friend@gmail.com','200');assert.equal(r.body.pending,true);assert.ok(!data.bindings.admin);
 r=await login(env.ADMIN_EMAIL,'100');assert.equal(r.body.admin,true);const admin=r.headers['Set-Cookie'][0].split(';')[0];
 assert.equal((await call({action:'approve',sub:'200'},admin)).status,200);
 r=await login('friend@gmail.com','200');const user=r.headers['Set-Cookie'][0].split(';')[0];assert.equal(r.body.admin,false);
 assert.equal((await call({action:'get',path:'ws/admin'},user)).status,403);
 assert.equal((await call({action:'approve',sub:'200'},user)).status,403);
 assert.equal((await login(env.ADMIN_EMAIL,'999')).status,403);
 assert.equal((await login('stranger@gmail.com','300')).body.pending,true);
 assert.equal((await call({action:'approve',sub:'300'},admin)).status,409);
 const c=await call({action:'googleConfig'}),cookie=c.headers['Set-Cookie'].split(';')[0];
 assert.equal((await call({action:'googleLogin',credential:'forged'},cookie)).status,401);
 const state={settings:{},order:{lines:[]},glass:[],sales:[],leftovers:[],products:[]};
 assert.equal((await call({action:'save',state,revision:0},user)).status,200);
 const race=await Promise.all([call({action:'save',state,revision:1},user),call({action:'save',state,revision:1},user)]);
 assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
 assert.equal((await call({action:'save',state:{},revision:2},user)).status,400);
 assert.equal((await call({action:'feedback',item:{type:'idea',text:'Please add blade costs'}},user)).status,200);
 const item=data.feedback.fung[0];assert.equal((await call({action:'feedback',user:'fung',id:item.id,patch:{reply:'Planned'}},admin)).status,200);
 for(let i=0;i<10;i++)assert.equal((await call({action:'snapshot',user:'fung',revision:2},admin)).status,200);
 assert.equal(data.backups.fung.length,8);
 const slot=data.backups.fung[0].slot;
 assert.equal((await call({action:'restore',slot,revision:2},user)).status,403);
 assert.equal((await call({action:'restore',user:'fung',slot,revision:2},admin)).status,200);
 return ['Google identity','Registration approval','Account separation','Concurrent saves','Backups and feedback'];
};
