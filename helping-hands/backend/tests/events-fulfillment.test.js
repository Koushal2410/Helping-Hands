const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const express=require('express');
const mongoose=require('mongoose');
const {Event}=require('../models/event');
const {Assignment}=require('../models/assignment');
const {Donation}=require('../models/records');
const auth=require('../routes/auth');
const ids={admin:'a'.repeat(24),one:'b'.repeat(24),two:'c'.repeat(24),paid:'e'.repeat(24)};
const accounts=[{_id:ids.admin,role:'admin',name:'QA Admin',email:'admin@example.invalid',sessionVersion:0,emailVerified:true},
  {_id:ids.one,role:'user',name:'QA One',email:'one@example.invalid',sessionVersion:0,emailVerified:false},
  {_id:ids.two,role:'volunteer',name:'QA Two',email:'two@example.invalid',sessionVersion:0,emailVerified:false}];
const cookies=accounts.map((_,i)=>String(i+4).repeat(64));
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const query=value=>({then(resolve,reject){return Promise.resolve(value).then(resolve,reject);},select(){return this;},sort(){return this;},limit(){return this;},lean:async()=>value});
function mockAuth(t){
  process.env.ADMIN_EMAIL=accounts[0].email;
  const A=mongoose.models.HHAccount,S=mongoose.models.HHSession;
  t.mock.method(S,'findOne',async({digest:d})=>{const i=cookies.findIndex(c=>digest(c)===d);return i<0?null:{accountId:accounts[i]._id,version:0};});
  t.mock.method(A,'findById',id=>query(accounts.find(a=>a._id===id)||null));
  t.mock.method(A,'find',filter=>query(accounts.filter(a=>filter._id.$in.includes(a._id))));
}
async function appServer(app){
  const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  return {server,request:async(path,method='GET',body,cookie)=>{
    const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:'hh_session_v2='+cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json()};
  }};
}
test('event publishing, capacity, duplicate registration, attendance, lifecycle and private attendee list',async t=>{
  mockAuth(t);const events=[];let cancelledTasks=0;let checkedCapacity=false;
  const match=(e,f={})=>Object.entries(f).every(([k,v])=>{
    if(k==='$expr'){checkedCapacity=true;assert.deepEqual(v,{$lt:[{$size:{$ifNull:['$participants',[]]}},'$capacity']});return e.participants.length<e.capacity;}
    if(k==='participants.accountId')return typeof v==='object'&&'$ne'in v?!e.participants.some(p=>p.accountId===v.$ne):e.participants.some(p=>p.accountId===v);
    if(v&&typeof v==='object'&&'$in'in v)return v.$in.includes(e[k]);
    if(v&&typeof v==='object'&&'$gt'in v)return e[k]>v.$gt;
    if(v&&typeof v==='object'&&'$lte'in v)return e[k]<=v.$lte;
    return e[k]===v;
  });
  t.mock.method(Event,'find',f=>query(events.filter(e=>match(e,f))));
  t.mock.method(Event,'findOne',f=>query(events.find(e=>match(e,f))||null));
  t.mock.method(Event,'findById',id=>query(events.find(e=>e._id===id)||null));
  t.mock.method(Event,'create',async data=>{let row={...data,_id:String(events.length+1).repeat(24),status:'published',participants:[]};events.push(row);return row;});
  t.mock.method(Event,'findOneAndUpdate',async(f,u)=>{
    const e=events.find(row=>match(row,f));if(!e)return null;
    if(u.$push)e.participants.push(u.$push.participants);
    if(u.$pull)e.participants=e.participants.filter(p=>p.accountId!==u.$pull.participants.accountId);
    for(const [k,v]of Object.entries(u.$set||{})){
      if(k.startsWith('participants.$.'))e.participants.find(p=>p.accountId===f['participants.accountId'])[k.split('.').at(-1)]=v;
      else e[k]=v;
    }
    if(u.$unset)delete e.participants.find(p=>p.accountId===f['participants.accountId']).attendedAt;
    return e;
  });
  t.mock.method(Assignment,'updateMany',async(filter,update)=>{assert.deepEqual(filter.status.$in,['pending','accepted']);assert.equal(update.$set.status,'cancelled');cancelledTasks++;return {modifiedCount:1};});
  const app=express();app.use(express.json());app.use('/events',require('../routes/events'));const {server,request}=await appServer(app);
  const draft={requestId:crypto.randomUUID(),title:'QA test event',description:'Test only',location:'Guntur',category:'food',capacity:1,startsAt:new Date(Date.now()+3600000).toISOString(),endsAt:new Date(Date.now()+7200000).toISOString()};
  try{
    assert.equal((await request('/events','POST',draft,cookies[1])).status,403);
    assert.equal((await request('/events','POST',{...draft,capacity:501},cookies[0])).status,400);
    const created=await request('/events','POST',draft,cookies[0]);assert.equal(created.status,201);
    assert.equal((await request('/events','POST',draft,cookies[0])).status,200);assert.equal(events.length,1);
    const id=created.data.event.id;
    assert.equal((await request('/events/'+id+'/register','POST',{})).status,401);
    assert.equal((await request('/events/'+id+'/register','POST',{},cookies[1])).status,200);
    assert.equal((await request('/events/'+id+'/register','POST',{},cookies[1])).status,200);assert.equal(events[0].participants.length,1);assert.ok(checkedCapacity);
    assert.equal((await request('/events/'+id+'/register','POST',{},cookies[2])).status,409);
    const pub=(await request('/events')).data.events[0];assert.equal(pub.registered,1);assert.equal(pub.participants,undefined);
    assert.equal((await request('/events/'+id+'/participants','GET',undefined,cookies[2])).status,403);
    assert.equal((await request('/events/'+id+'/participants','GET',undefined,cookies[0])).data.participants[0].accountId,ids.one);
    assert.equal((await request('/events/'+id+'/register','DELETE',undefined,cookies[1])).status,200);
    assert.equal((await request('/events/'+id+'/register','POST',{},cookies[2])).status,200);
    assert.equal((await request('/events/'+id+'/attendance','PATCH',{accountId:ids.two,attended:true},cookies[0])).status,409);
    events[0].startsAt=new Date(Date.now()-1000);
    assert.equal((await request('/events/'+id+'/attendance','PATCH',{accountId:ids.two,attended:true},cookies[2])).status,403);
    assert.equal((await request('/events/'+id+'/attendance','PATCH',{accountId:ids.two,attended:true},cookies[0])).data.event.attended,1);
    assert.equal((await request('/events/mine','GET',undefined,cookies[2])).data.events[0].attendedByMe,true);
    assert.equal((await request('/events/'+id+'/status','PATCH',{status:'completed'},cookies[0])).status,409);
    events[0].endsAt=new Date(Date.now()-100);
    assert.equal((await request('/events/'+id+'/status','PATCH',{status:'completed'},cookies[0])).data.event.status,'completed');
    const e2=await request('/events','POST',{...draft,requestId:crypto.randomUUID()},cookies[0]);
    assert.equal((await request('/events/'+e2.data.event.id+'/status','PATCH',{status:'cancelled'},cookies[0])).status,200);assert.equal(cancelledTasks,1);
  }finally{server.close();delete process.env.ADMIN_EMAIL;}
});

test('in-kind donation requests are account-linked, idempotent and separately fulfilled; paid donations cannot be edited',async t=>{
  mockAuth(t);
  const rows=[{_id:ids.paid,type:'Money',amount:50,amountPaise:5000,status:'paid',gatewayMode:'live'}];
  t.mock.method(Donation,'findOne',async f=>rows.find(r=>r.collectionRequestId===f.collectionRequestId)||null);
  t.mock.method(Donation,'create',async data=>{const row={...data,_id:'f'.repeat(24),receiptId:'HH-request',createdAt:new Date()};rows.push(row);return row;});
  t.mock.method(Donation,'findOneAndUpdate',async(f,u)=>{
    let row=rows.find(r=>r._id===f._id&&r.status===f.status&&r.amount===0&&r.amountPaise===0&&!r.gatewayMode&&f.type.$in.includes(r.type)&&
      f.$or.some(x=>x.fulfillmentStatus.$in?.includes(r.fulfillmentStatus)||(x.fulfillmentStatus.$exists===false&&!r.fulfillmentStatus)));
    return row?Object.assign(row,u.$set):null;
  });
  let captured;
  t.mock.method(mongoose.connection,'collection',name=>{assert.equal(name,'donations');return {find:(f)=>{captured=f;return {sort(){return this;},limit(){return this;},toArray:async()=>rows.filter(r=>r.donorAccountId===f.$or[0].donorAccountId)};}};});
  const app=express();app.use(express.json());app.use('/donations',require('../routes/donations'));app.use('/auth',auth.router);const {server,request}=await appServer(app);
  try{
    const offer={requestId:crypto.randomUUID(),type:'food',amount:0,donorEmail:'spoof@example.invalid',donorName:'Spoof',phone:'9999999999',address:'Guntur',requestDetails:'QA only'};
    assert.equal((await request('/donations/record','POST',offer)).status,401);
    assert.equal((await request('/donations/record','POST',{...offer,type:'money'},cookies[1])).status,400);
    assert.equal((await request('/donations/record','POST',{...offer,amount:1},cookies[1])).status,400);
    const created=await request('/donations/record','POST',offer,cookies[1]);assert.equal(created.status,201);assert.equal(created.data.fulfillmentStatus,'pending');
    assert.equal(rows[1].donorAccountId,ids.one);assert.equal(rows[1].donorEmail,accounts[1].email);assert.equal(rows[1].status,'requested');
    assert.equal((await request('/donations/record','POST',offer,cookies[1])).status,200);assert.equal(rows.length,2);
    assert.equal((await request('/donations/record','POST',offer,cookies[2])).status,409);
    const mine=await request('/auth/donation-history','GET',undefined,cookies[1]);
    assert.equal(mine.data.verificationRequired,true);assert.equal(mine.data.donations.length,1);assert.equal(captured.$or.length,1);
    assert.equal((await request('/auth/donation-history','GET',undefined,cookies[2])).data.donations.length,0);
    const path='/donations/'+rows[1]._id+'/fulfillment';
    assert.equal((await request(path,'PATCH',{status:'completed'},cookies[1])).status,403);
    assert.equal((await request(path,'PATCH',{status:'completed'},cookies[0])).status,409);
    const scheduledFor=new Date(Date.now()+3600000).toISOString();
    assert.equal((await request('/donations/'+ids.paid+'/fulfillment','PATCH',{status:'scheduled',scheduledFor},cookies[0])).status,409);
    assert.equal((await request(path,'PATCH',{status:'scheduled',scheduledFor},cookies[0])).data.donation.fulfillmentStatus,'scheduled');
    assert.equal((await request(path,'PATCH',{status:'collected'},cookies[0])).data.donation.fulfillmentStatus,'collected');
    assert.equal((await request(path,'PATCH',{status:'completed'},cookies[0])).data.donation.fulfillmentStatus,'completed');
    assert.equal((await request(path,'PATCH',{status:'cancelled'},cookies[0])).status,409);
    assert.equal(rows[1].status,'requested');assert.equal(rows[0].status,'paid');
  }finally{server.close();delete process.env.ADMIN_EMAIL;}
});
