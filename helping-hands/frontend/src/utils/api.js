import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const message = err.response?.data?.message || 'Something went wrong';
    return Promise.reject(new Error(message));
  }
);

export default api;

// Payment helpers
export const createOrder = (data) => api.post('/payments/create-order', data);
export const verifyPayment = (data) => api.post('/payments/verify', data);
export const cancelPayment = (data) => api.post('/payments/cancel', data);
export const getPaymentMode = () => api.get('/payments/mode');
export const getStats = () => api.get('/payments/donations-stats');
export const getDonation = (id) => api.get(`/donations/${encodeURIComponent(id)}`);

// Volunteer
export const registerVolunteer = (data) => api.post('/volunteers/register', data);

// Contact
export const sendContact = (data) => api.post('/contact/send', data);
