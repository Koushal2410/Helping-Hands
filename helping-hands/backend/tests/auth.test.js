const test = require('node:test');
const assert = require('node:assert/strict');
const { passwordHash, matchesPassword, validPassword, emailOf } = require('../routes/auth');

test('passwords are salted, hashed and validated', async () => {
  const first = await passwordHash('example-only-long-password');
  const second = await passwordHash('example-only-long-password');
  assert.notEqual(first, second);
  assert.equal(await matchesPassword('example-only-long-password', first), true);
  assert.equal(await matchesPassword('wrong-password', first), false);
  assert.equal(await matchesPassword('wrong-password', undefined), false);
});
test('password and email validation', () => {
  assert.equal(validPassword('short'), false);
  assert.equal(validPassword('a'.repeat(129)), false);
  assert.equal(validPassword('a'.repeat(12)), true);
  assert.equal(emailOf(' TEST@Example.COM  '), 'test@example.com');
});
