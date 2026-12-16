import { useState } from 'react';
import toast from 'react-hot-toast';
import { createOrder, verifyPayment, cancelPayment } from '../utils/api';

export function usePayment() {
  const [loading, setLoading] = useState(false);

  const initiatePayment = async ({ amount, donationType, donorName, donorEmail, items, onSuccess, onFailure }) => {
    setLoading(true);
    let donationId;
    try {
      const result = await createOrder({ amount, donationType, donorName, donorEmail, items });
      const { order, key } = result;
      donationId = result.donationId;

      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout did not load. Please refresh and try again.');
      }

      const options = {
        key,
        amount: order.amount,
        currency: order.currency,
        name: 'Helping Hands',
        description: `${donationType} Donation`,
        order_id: order.id,
        prefill: { name: donorName, email: donorEmail },
        theme: { color: '#e11d48' },
        handler: async (response) => {
          try {
            const verified = await verifyPayment({
              donationId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });
            if (!verified.success || verified.status !== 'paid') {
              throw new Error('Payment is not yet confirmed as captured.');
            }
            toast.success('Payment verified. Thank you for your donation!');
            onSuccess?.({
              donationId,
              receiptId: verified.receiptId,
              paymentId: verified.paymentId || response.razorpay_payment_id,
              amount,
              donationType
            });
          } catch (error) {
            toast.error(error.message || 'We could not verify the payment. Please contact support before paying again.');
            onFailure?.();
          }
        },
        modal: {
          ondismiss: async () => {
            try { await cancelPayment({ donationId }); } catch { /* Webhook may still confirm a captured payment. */ }
            toast('Checkout closed. If you completed payment, wait for confirmation.');
            onFailure?.();
          }
        }
      };

      // Razorpay test-mode QR codes cannot be paid using real UPI apps.
      // Hide UPI only in sandbox checkout; live payment methods remain unchanged.
      if (typeof key === 'string' && key.startsWith('rzp_test_')) {
        options.config = {
          display: {
            hide: [{ method: 'upi' }]
          }
        };
      }

      const checkout = new window.Razorpay(options);
      checkout.on('payment.failed', () => {
        toast.error('Payment failed. You can retry after checking your bank or UPI app.');
        onFailure?.();
      });
      checkout.open();
    } catch (error) {
      toast.error(error.message || 'Unable to start payment');
      onFailure?.();
    } finally {
      setLoading(false);
    }
  };

  return { initiatePayment, loading };
}
