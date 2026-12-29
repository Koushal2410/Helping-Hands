const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const Razorpay = require('razorpay');
const { Donation } = require('../models/records');
const { amountPaise, validSignature, matchesPayment } = require('../services/paymentIntegrity');

test('strict amount parsing and payment matching', () => {
  for (const x of [undefined, null, '', '1e4', 'NaN', 0, -1, 0.99, 1.001, {}, [], '1000001']) assert.equal(amountPaise(x), null);
  assert.equal(amountPaise('1.01'), 101);
  assert.equal(amountPaise(1000000), 100000000);
  const order = { razorpayOrderId: 'order_A', amountPaise: 101, currency: 'INR' };
  const payment = { id: 'pay_A', order_id: 'order_A', amount: 101, currency: 'INR' };
  assert.equal(matchesPayment(order, payment), true);
  assert.equal(matchesPayment(order, { ...payment, amount: 100 }), false);
  assert.equal(matchesPayment(order, { ...payment, order_id: 'order_B' }), false);
  assert.equal(matchesPayment(order, { ...payment, currency: 'USD' }), false);
  const sig = crypto.createHmac('sha256', 'test-only-secret').update('order_A|pay_A').digest('hex');
  assert.equal(validSignature('test-only-secret', 'order_A|pay_A', sig), true);
  assert.equal(validSignature('test-only-secret', 'order_A|pay_B', sig), false);
  assert.equal(validSignature('test-only-secret', 'order_A|pay_A', 'wrong'), false);
});

const post = async (url, path, body) => {
  const r = await fetch(url + path, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
};
test('payment routes fail closed; public record cannot create paid donations', async () => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  const app = express(); app.use(express.json());
  app.use('/payments', require('../routes/payments'));
  app.use('/donations', require('../routes/donations'));
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await post(url, '/payments/create-order', {amount: 20, donationType:'money', donorName:'Test', donorEmail:'test@example.invalid'})).status, 503);
    assert.equal((await post(url, '/payments/create-order', {amount: 'oops', donationType:'money', donorName:'Test', donorEmail:'test@example.invalid'})).status, 400);
    assert.equal((await post(url, '/payments/verify', {razorpay_order_id:'order_demo_123', razorpay_payment_id:'pay_demo_123'})).status, 400);
    assert.equal((await post(url, '/payments/verify', {razorpay_order_id:'order_A', razorpay_payment_id:'pay_A'})).status, 503);
    assert.equal((await post(url, '/donations/record', {type:'money', amount:20, paymentId:'pay_A', donorName:'Test', donorEmail:'test@example.invalid'})).status, 401);
    assert.equal((await post(url, '/donations/record', {type:'blood', amount:0, donorName:'Test', donorEmail:'test@example.invalid'})).status, 401);
    assert.equal((await fetch(url + '/donations')).status, 401);
    assert.equal((await fetch(url + '/donations/messages')).status, 401);
  } finally { server.close(); }
});

test('captured gateway payment is persisted once, and test payments stay separate', async t => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_ExampleOnly';
  process.env.RAZORPAY_KEY_SECRET = 'example-only-test-key';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'example-webhook-secret';
  let row, writes = 0, fetched = 0;
  let payment = { id: 'pay_ABC', order_id: 'order_ABC', amount: 1234, currency: 'INR', status: 'authorized' };
  t.mock.method(Razorpay.prototype, 'addResources', function () {
    this.orders = { create: async data => ({ id: 'order_ABC', amount: data.amount, currency: data.currency }) };
    this.payments = { fetch: async () => { fetched++; return payment; } };
  });
  t.mock.method(Donation, 'create', async data => { row = { ...data, _id: 'example', receiptId: 'HH-example', createdAt: new Date() }; return row; });
  t.mock.method(Donation, 'findOne', async query => {
    if (!row || Object.keys(query).some(k => row[k] !== query[k])) return null;
    return row;
  });
  t.mock.method(Donation, 'findOneAndUpdate', async (query, update) => {
    if (!row || Object.keys(query).some(k => row[k] !== query[k])) return null;
    writes++; row = {...row, ...update.$set}; return row;
  });
  const app = express(); app.use(express.json({verify(req,res,buffer){req.rawBody=Buffer.from(buffer);}}));
  app.use('/payments', require('../routes/payments'));
  const server=app.listen(0); await new Promise(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  try {
    const order = await post(url,'/payments/create-order',{ amount:12.34, donationType:'food', donorName:'Example', donorEmail:'Test@Example.invalid' });
    assert.equal(order.status,201); assert.equal(row.amountPaise,1234); assert.equal(row.status,'pending'); assert.equal(row.donorEmail,'test@example.invalid');
    const sig=crypto.createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update('order_ABC|pay_ABC').digest('hex');
    const input={razorpay_order_id:'order_ABC',razorpay_payment_id:'pay_ABC',razorpay_signature:sig};
    assert.equal((await post(url,'/payments/verify',{...input,razorpay_signature:'0'.repeat(64)})).status,400);
    assert.equal(fetched,0);
    assert.equal((await post(url,'/payments/verify',input)).status,202);
    assert.equal(row.status,'pending');
    payment={...payment,status:'captured',amount:1200};
    assert.equal((await post(url,'/payments/verify',input)).status,400);
    assert.equal(writes,0);
    payment={...payment,amount:1234};
    const first=await post(url,'/payments/verify',input);
    assert.equal(first.status,200); assert.equal(first.data.status,'test_paid'); assert.equal(first.data.testMode,true); assert.equal(first.data.amount,12.34);
    const retry=await post(url,'/payments/verify',input);
    assert.equal(retry.data.receiptId,first.data.receiptId); assert.equal(writes,1);
    const raw=JSON.stringify({event:'payment.captured',payload:{payment:{entity:payment}}});
    const valid=crypto.createHmac('sha256',process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex');
    const hook=async signature=> fetch(url+'/payments/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-razorpay-signature':signature},body:raw});
    assert.equal((await hook('0'.repeat(64))).status,400);
    assert.equal((await hook(valid)).status,200); assert.equal(writes,1);
  } finally { server.close(); delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; delete process.env.RAZORPAY_WEBHOOK_SECRET; }
});

