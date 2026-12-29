const test = require('node:test');
const assert = require('node:assert/strict');
const { recoveryMode, canSendTo, deliverReset } = require('../services/resetEmail');
const env = { RESEND_API_KEY: 'test-only', RESET_FROM_EMAIL: 'Helping Hands <onboarding@resend.dev>', RESET_TEMPLATE_ID: 'template-test', RESET_TEST_RECIPIENT: 'verified@example.com' };
const token = 'a'.repeat(64);

test('test sending is restricted and incomplete configurations fail closed', () => {
  assert.equal(recoveryMode(env), 'test');
  assert.equal(canSendTo('VERIFIED@example.com', env), true);
  assert.equal(canSendTo('other@example.com', env), false);
  assert.equal(recoveryMode({...env, RESET_TEST_RECIPIENT: ''}), 'unconfigured');
  assert.equal(recoveryMode({...env, RESET_TEMPLATE_ID: ''}), 'unconfigured');
  assert.equal(recoveryMode({...env, RESET_FROM_EMAIL: 'Helping Hands <reset@example.com>'}), 'live');
});

test('SDK template and bounded idempotent retry', async () => {
  const calls = [], delays = [];
  const client = { emails: { send: async (...args) => {
    calls.push(args);
    return calls.length === 1 ? { error: { statusCode: 429 }, headers: {'retry-after': '2'} } : { data: { id: 'test-id' }, error: null };
  }}};
  assert.equal(await deliverReset('verified@example.com', token, {env, client, sleep: async ms => delays.push(ms)}), 'test-id');
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [2000]);
  assert.deepEqual(calls[0][0], calls[1][0]);
  assert.equal(calls[0][0].template.id, 'template-test');
  assert.equal(calls[0][0].template.variables.RESET_LINK.trim(), 'https://helping-hands-tawny.vercel.app/reset-password#token=' + token);
  assert.equal(calls[0][1].idempotencyKey, calls[1][1].idempotencyKey);
  assert.ok(!calls[0][1].idempotencyKey.includes(token));
});

test('rejects unauthorized test targets and does not retry permanent errors', async () => {
  let calls = 0;
  const client = { emails: { send: async () => { calls++; return {error: {statusCode: 403}}; } }};
  await assert.rejects(deliverReset('other@example.com', token, {env, client}));
  assert.equal(calls, 0);
  await assert.rejects(deliverReset('verified@example.com', token, {env, client}), /HTTP 403/);
  assert.equal(calls, 1);
});
