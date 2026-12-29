const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const { Volunteer } = require('../models/records');
require('../routes/auth');

test('volunteer applications persist as pending; only an authenticated admin can review, once', async t => {
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  const Account = mongoose.models.HHAccount;
  const Session = mongoose.models.HHSession;
  const volunteerId = 'a'.repeat(24);
  const adminId = 'b'.repeat(24);
  const donorId = 'c'.repeat(24);
  let row, reviews = 0;
  t.mock.method(Volunteer, 'create', async data => (row = {...data, _id: volunteerId, status:'pending'}));
  t.mock.method(Volunteer, 'countDocuments', async filter => row?.status === filter?.status ? 1 : 0);
  t.mock.method(Volunteer, 'findOneAndUpdate', async (filter, update) => {
    if (!row || row._id !== filter._id || row.status !== filter.status) return null;
    reviews++;
    row = {...row, ...update.$set};
    return row;
  });
  const crypto = require('node:crypto');
  const adminCookie = 'd'.repeat(64), userCookie = 'e'.repeat(64);
  const digest = token => crypto.createHash('sha256').update(token).digest('hex');
  t.mock.method(Session, 'findOne', async query => query.digest === digest(adminCookie)
    ? {accountId:adminId, version:0} : query.digest === digest(userCookie) ? {accountId:donorId, version:0} : null);
  t.mock.method(Account, 'findById', async id => id === adminId
    ? {_id:adminId,role:'admin',email:'admin@example.invalid',sessionVersion:0} : {_id:donorId,role:'user',email:'user@example.invalid',name:'QA applicant',sessionVersion:0});
  const app = express(); app.use(express.json()); app.use('/volunteers', require('../routes/volunteers'));
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/volunteers';
  const request = async (path, method, body, cookie) => {
    const r = await fetch(base + path, { method, headers: {'Content-Type':'application/json', ...(cookie ? {Cookie:'hh_session_v2='+cookie} : {})}, body: JSON.stringify(body) });
    return {status:r.status, data:await r.json()};
  };
  try {
    assert.equal((await request('/register','POST',{name:'Test'})).status,401);
    assert.equal((await request('/register','POST',{name:'Test'},userCookie)).status,400);
    const applied = await request('/register','POST',{name:'QA applicant',email:'qa@example.invalid',phone:'9999999999',location:'Test',availability:'flexible'},userCookie);
    assert.equal(applied.status,201);
    assert.equal(row.status,'pending');
    assert.equal(row.accountId,donorId);
    assert.equal(row.email,'user@example.invalid');
    assert.equal((await (await fetch(base+'/count')).json()).count,0);
    const patch = '/'+volunteerId+'/review';
    assert.equal((await request(patch,'PATCH',{status:'approved'})).status,401);
    assert.equal((await request(patch,'PATCH',{status:'approved'},userCookie)).status,403);
    assert.equal((await request(patch,'PATCH',{status:'invalid'},adminCookie)).status,400);
    const approved = await request(patch,'PATCH',{status:'approved'},adminCookie);
    assert.equal(approved.status,200);
    assert.equal(approved.data.volunteer.status,'approved');
    assert.equal(row.reviewedBy,adminId);
    assert.equal((await (await fetch(base+'/count')).json()).count,1);
    assert.equal((await request(patch,'PATCH',{status:'rejected'},adminCookie)).status,409);
    assert.equal(reviews,1);
  } finally {
    server.close();
    delete process.env.ADMIN_EMAIL;
  }
});
