const crypto = require('node:crypto');
const { Resend } = require('resend');
const TEST_SENDER = /^(?:[^<>]*<)?onboarding@resend\.dev>?$/i;
const normalize = value => (value || '').trim().toLowerCase();

function recoveryMode(env = process.env) {
  const from = (env.RESET_FROM_EMAIL || '').trim();
  if (!env.RESEND_API_KEY || !from || !env.RESET_TEMPLATE_ID) return 'unconfigured';
  if (TEST_SENDER.test(from)) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalize(env.RESET_TEST_RECIPIENT)) ? 'test' : 'unconfigured';
  }
  return 'live';
}

function canSendTo(email, env = process.env) {
  const mode = recoveryMode(env);
  return mode === 'live' || (mode === 'test' && normalize(email) === normalize(env.RESET_TEST_RECIPIENT));
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function retryDelay(headers, attempt) {
  const value = headers?.['retry-after'];
  if (value != null) {
    const seconds = Number(value);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
    if (Number.isFinite(ms)) return Math.max(500 * 2 ** attempt, ms);
  }
  return 500 * 2 ** attempt;
}

async function deliverReset(email, token, { env = process.env, client, sleep = wait } = {}) {
  if (!canSendTo(email, env) || !/^[a-f0-9]{64}$/.test(token)) throw new Error('Password reset email unavailable');
  const resend = client || new Resend(env.RESEND_API_KEY);
  // URL fragment keeps the reset token out of initial HTTP requests.
  const link = 'https://helping-hands-tawny.vercel.app/reset-password#token=' + token;
  const payload = {
    from: env.RESET_FROM_EMAIL,
    to: [email],
    subject: 'Reset your Helping Hands password',
    template: {
      id: env.RESET_TEMPLATE_ID,
      variables: { RESET_LINK: ' ' + link }
    }
  };
  // Retrying a request must not produce multiple emails.
  const idempotencyKey = 'password-reset/' + crypto.createHash('sha256').update(token).digest('hex');
  for (let attempt = 0; attempt < 3; attempt++) {
    let result;
    try {
      result = await resend.emails.send(payload, { idempotencyKey, signal: AbortSignal.timeout(12000) });
    } catch { result = { error: {} }; }
    if (result?.data?.id && !result.error) return result.data.id;
    const status = result?.error?.statusCode;
    const transient = !status || status === 429 || status >= 500;
    const delay = retryDelay(result?.headers, attempt);
    if (!transient || attempt === 2 || delay > 30000)
      throw new Error(status ? 'Email delivery HTTP ' + status : 'Email delivery unavailable');
    await sleep(delay);
  }
}

module.exports = { recoveryMode, canSendTo, deliverReset };
