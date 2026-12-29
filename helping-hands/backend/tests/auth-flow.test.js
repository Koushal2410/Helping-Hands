const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const { router } = require('../routes/auth');

test('user and volunteer signup, login, session and logout with isolated in-memory persistence', async t => {
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  const Account = mongoose.models.HHAccount, Session = mongoose.models.HHSession, Rate = mongoose.models.HHAuthRate;
  const accounts = new Map(), sessions = new Map();
  let accountCounter = 0;
  t.mock.method(Account,'exists',async ({email})=> accounts.has(email));
  t.mock.method(Account,'create',async data=>{
    const account = {...data, _id:String(++accountCounter), sessionVersion:0, emailVerified:false};
    accounts.set(data.email,account); return account;
  });
  t.mock.method(Account,'findOne',({email})=>({select:async ()=>accounts.get(email)||null}));
  t.mock.method(Account,'findById',async id=>Array.from(accounts.values()).find(a=>a._id===id));
  t.mock.method(Session,'create',async session=>{sessions.set(session.digest,session); return session});
  t.mock.method(Session,'findOne',async ({digest})=>sessions.get(digest)||null);
  t.mock.method(Session,'deleteOne',async ({digest})=>{sessions.delete(digest); return {acknowledged:true}});
  t.mock.method(Rate,'findOneAndUpdate',async ()=>({count:1}));
  const app=express();app.use(express.json());app.use('/auth',router);
  const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/auth';
  const request=async(path,body,cookie)=>{
    const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
  };
  const password='qa-test-password-only';
  try {
    for(const role of ['user','volunteer']) {
      const email=role+'@example.invalid';
      const signup=await request('/signup',{role,email,name:'QA '+role,password});
      assert.equal(signup.status,201);assert.equal(signup.data.user.role,role);
      assert.ok(signup.cookie.startsWith('hh_session_v2='));
      assert.equal((await request('/me',undefined,signup.cookie)).data.user.role,role);
      assert.equal((await request('/signup',{role,email,name:'Duplicate',password})).status,409);
      assert.equal((await request('/login',{role,email,password:'incorrect'})).status,401);
      assert.equal((await request('/login',{role:'admin',email,password})).status,401);
      const login=await request('/login',{role,email,password},signup.cookie);
      assert.equal(login.status,200);
      assert.equal((await request('/me',undefined,signup.cookie)).status,401);
      assert.equal((await request('/me',undefined,login.cookie)).data.user.role,role);
      assert.equal((await request('/logout',{},login.cookie)).status,200);
      assert.equal((await request('/me',undefined,login.cookie)).status,401);
    }
    assert.equal((await request('/signup',{role:'admin',email:'attacker@example.invalid',name:'QA',password})).status,403);
    assert.equal((await request('/signup',{role:'user',email:'admin@example.invalid',name:'QA',password})).status,403);
  } finally {server.close(); delete process.env.ADMIN_EMAIL;}
});
