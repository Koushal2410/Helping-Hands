const crypto = require('node:crypto');
const types = { money: 'Money', 'monetary donation': 'Money', food: 'Food', 'food donation': 'Food', blood: 'Blood', 'blood donation': 'Blood', clothes: 'Clothes', 'clothes donation': 'Clothes' };
const donationType = v => typeof v === 'string' && Object.hasOwn(types, v.trim().toLowerCase()) ? types[v.trim().toLowerCase()] : null;
function amountPaise(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const str = String(value);
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(str)) return null;
  const [rupees, paise = ''] = str.split('.');
  const n = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  return n >= 100 && n <= 100000000 ? n : null;
}
function donorDetails(body) {
  const name = typeof body.donorName === 'string' ? body.donorName.trim() : '';
  const email = typeof body.donorEmail === 'string' ? body.donorEmail.trim().toLowerCase() : '';
  if (!name || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { donorName: name, donorEmail: email,
    phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '',
    address: typeof body.address === 'string' ? body.address.trim().slice(0, 300) : '' };
}
function validSignature(secret, body, provided) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(typeof provided === 'string' ? provided : '')) return false;
  const digest = crypto.createHmac('sha256', secret).update(body).digest();
  return crypto.timingSafeEqual(digest, Buffer.from(provided, 'hex'));
}
function matchesPayment(order, payment) {
  return !!payment && payment.order_id === order.razorpayOrderId &&
    typeof payment.id === 'string' && /^pay_[A-Za-z0-9]+$/.test(payment.id) &&
    payment.amount === (order.amountPaise ?? amountPaise(order.amount)) && payment.currency === order.currency;
}
const receipt = row => ({
  receiptId: row.receiptId || ('HH-' + String(row._id)), type: row.type, amount: row.amount,
  paymentId: row.razorpayPaymentId || null, name: row.donorName,
  status: row.status, testMode: row.status === 'test_paid',
  nonMonetary: row.status === 'requested', date: row.confirmedAt || row.createdAt
});
module.exports = { donationType, amountPaise, donorDetails, validSignature, matchesPayment, receipt };
