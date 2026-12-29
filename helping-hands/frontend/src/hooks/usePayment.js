import { useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { createOrder, verifyPayment } from '../utils/api';

const storageKey = 'hh_pending_payment_v1';
export function usePayment() {
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey)) || null; } catch { return null; }
  });
  const busy = useRef(false);
  function savePending(value) {
    setPending(value);
    try { if (value) sessionStorage.setItem(storageKey, JSON.stringify(value)); else sessionStorage.removeItem(storageKey); } catch {}
  }
  async function verify(response, onSuccess) {
    savePending(response);
    try {
      const data = await verifyPayment(response);
      if (!data.success) throw new Error(data.message || 'Awaiting payment confirmation.');
      savePending(null);
      toast.success(data.testMode ? 'Test payment verified. No real donation was made.' : 'Donation payment verified.');
      onSuccess?.(data);
    } catch (err) {
      toast.error(err.message + ' Do not pay again; use Retry verification.');
    }
  }
  async function retryVerification(onSuccess) {
    if (!pending || busy.current) return;
    busy.current = true;
    setLoading(true);
    try { await verify(pending, onSuccess); } finally { busy.current = false; setLoading(false); }
  }
  async function initiatePayment({ amount, donationType, donorName, donorEmail, phone, address, onSuccess }) {
    if (busy.current || pending) return;
    if (typeof window.Razorpay !== 'function') {
      toast.error('Secure checkout could not load. Check your connection and refresh. No payment was taken.');
      return;
    }
    busy.current = true;
    setLoading(true);
    const finish = () => { busy.current = false; setLoading(false); };
    try {
      const res = await createOrder({ amount, donationType, donorName, donorEmail, phone, address });
      const { order, key, mode } = res;
      if (mode === 'test') toast('Test checkout only. Do not use real payment details.');
      const rzp = new window.Razorpay({
        key, amount: order.amount, currency: order.currency, order_id: order.id,
        name: 'Helping Hands', description: (mode === 'test' ? 'TEST — ' : '') + donationType,
        prefill: { name: donorName, email: donorEmail },
        theme: { color: '#e11d48' },
        handler: async response => {
          try {
            await verify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            }, onSuccess);
          } finally { finish(); }
        },
        modal: { ondismiss: () => { toast('Checkout closed. Check your payment app before retrying.'); finish(); } }
      });
      rzp.on('payment.failed', () => toast.error('Payment was not completed. Check the checkout status before retrying.'));
      rzp.open();
    } catch (error) {
      toast.error(error.message || 'Unable to start payment.');
      finish();
    }
  }
  return { initiatePayment, retryVerification, loading, pending };
}
