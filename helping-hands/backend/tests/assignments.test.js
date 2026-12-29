const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const { Volunteer } = require('../models/records');
const { Assignment } = require('../models/assignment');
require('../routes/auth');

test('approved, linked volunteers receive only their own tasks and alerts; state transitions are atomic and retries idempotent', async t => {
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  const Account = mongoose.models.HHAccount, Session = mongoose.models.HHSession;
  const ids = {admin:'a'.repeat(24), first:'b'.repeat(24), other:'c'.repeat(24), pending:'d'.repeat(24), app1:'1'.repeat(24), app2:'2'.repeat(24), app3:'3'.repeat(24)};
  const accounts = [
    {_id:ids.admin, name:'Admin',email:'admin@example.invalid',role:'admin',sessionVersion:0},
    {_id:ids.first,name:'Volunteer one',email:'first@example.invalid',role:'volunteer',sessionVersion:0},
    {_id:ids.other,name:'Volunteer two',email:'second@example.invalid',role:'user',sessionVersion:0},
    {_id:ids.pending,name:'Pending',email:'pending@example.invalid',role:'volunteer',sessionVersion:0}
  ];
  const cookies = accounts.map((a,i)=>String(i+4).repeat(64));
  const digest=token=>crypto.createHash('sha256').update(token).digest('hex');
  const apps=[{_id:ids.app1,accountId:ids.first,status:'approved',name:'Volunteer one',location:'Guntur'},
    {_id:ids.app2,accountId:ids.other,status:'approved',name:'Volunteer two',location:'Guntur'},
    {_id:ids.app3,accountId:ids.pending,status:'pending',name:'Pending',location:'Guntur'}];
  const matches=(row,filter)=>Object.entries(filter||{}).every(([key,val])=>{
    if (val && typeof val==='object' && '$exists' in val) return (row[key]!==undefined)===val.$exists;
    if (val && typeof val==='object' && '$in' in val) return val.$in.includes(row[key]);
    return row[key]===val;
  });
  const query = value => ({ then(resolve,reject){return Promise.resolve(value).then(resolve,reject);},select(){return this;},sort(){return this;},limit(){return this;},lean:async()=>value });
  t.mock.method(Session,'findOne',async ({digest:d})=>{const i=cookies.findIndex(c=>digest(c)===d);return i===-1?null:{accountId:accounts[i]._id,version:0};});
  t.mock.method(Account,'findById',id=>query(accounts.find(a=>a._id===id)||null));
  t.mock.method(Volunteer,'findOne',filter=>query(apps.find(a=>matches(a,filter))||null));
  t.mock.method(Volunteer,'find',filter=>query(apps.filter(a=>matches(a,filter))));
  const records=[];
  t.mock.method(Assignment,'findOne',async filter=>records.find(r=>matches(r,filter))||null);
  t.mock.method(Assignment,'find',filter=>query(records.filter(r=>matches(r,filter))));
  t.mock.method(Assignment,'countDocuments',async filter=>records.filter(r=>matches(r,filter)).length);
  t.mock.method(Assignment,'create',async data=>{const row={...data,_id:String(records.length+5).repeat(24),status:'pending',createdAt:new Date()};records.push(row);return row;});
  t.mock.method(Assignment,'findOneAndUpdate',async (filter,update)=>{const row=records.find(r=>matches(r,filter));return row?Object.assign(row,update.$set):null;});
  const app=express();app.use(express.json());app.use('/assignments',require('../routes/assignments'));
  const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/assignments';
  const request=async(path,method,body,cookie)=>{
    const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:'hh_session_v2='+cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json()};
  };
  try {
    assert.equal((await request('/eligible','GET',undefined,cookies[1])).status,403);
    assert.equal((await request('/eligible','GET',undefined,cookies[0])).data.volunteers.length,2);
    const task={requestId:crypto.randomUUID(),applicationId:ids.app1,kind:'task',category:'food',urgency:'medium',title:'Test task',description:'QA only',location:'Guntur'};
    assert.equal((await request('/','POST',task)).status,401);
    assert.equal((await request('/','POST',task,cookies[1])).status,403);
    assert.equal((await request('/','POST',{...task,applicationId:ids.app3},cookies[0])).status,409);
    const posted=await request('/','POST',task,cookies[0]);
    assert.equal(posted.status,201);
    assert.equal(records[0].accountId,ids.first);
    assert.equal((await request('/','POST',task,cookies[0])).status,200);
    assert.equal(records.length,1);
    assert.equal((await request('/','POST',{...task,title:'Changed'},cookies[0])).status,409);
    const mine=await request('/mine','GET',undefined,cookies[1]);
    assert.equal(mine.data.unread,1);
    assert.equal(mine.data.assignments.length,1);
    assert.equal(mine.data.assignments[0].accountId,undefined);
    assert.equal((await request('/mine','GET',undefined,cookies[2])).data.assignments.length,0);
    assert.equal((await request('/mine','GET',undefined,cookies[3])).data.assignments.length,0);
    const path='/'+posted.data.assignment.id+'/respond';
    assert.equal((await request(path,'PATCH',{action:'accept'},cookies[2])).status,409);
    assert.equal((await request(path,'PATCH',{action:'complete'},cookies[1])).status,409);
    assert.equal((await request(path,'PATCH',{action:'accept'},cookies[1])).data.assignment.status,'accepted');
    assert.equal((await request(path,'PATCH',{action:'complete'},cookies[1])).data.assignment.status,'completed');
    assert.equal((await request(path,'PATCH',{action:'decline'},cookies[1])).status,409);
    const alert=await request('/','POST',{...task,requestId:crypto.randomUUID(),kind:'emergency',urgency:'high'},cookies[0]);
    const alertPath='/'+alert.data.assignment.id+'/respond';
    assert.equal((await request(alertPath,'PATCH',{action:'accept'},cookies[1])).status,409);
    assert.equal((await request(alertPath,'PATCH',{action:'acknowledge'},cookies[1])).data.assignment.status,'acknowledged');
    const second=await request('/','POST',{...task,applicationId:ids.app2,requestId:crypto.randomUUID()},cookies[0]);
    const cancel='/'+second.data.assignment.id+'/cancel';
    assert.equal((await request(cancel,'PATCH',{},cookies[2])).status,403);
    assert.equal((await request(cancel,'PATCH',{},cookies[0])).data.assignment.status,'cancelled');
    assert.equal((await request('/mine','GET',undefined,cookies[1])).data.unread,0);
    assert.equal((await request('/','GET',undefined,cookies[2])).status,403);
  } finally {server.close();delete process.env.ADMIN_EMAIL;}
});
