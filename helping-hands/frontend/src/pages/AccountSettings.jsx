import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AccountSettings() {
  const { user, changePassword } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', password: '', confirmPassword: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); setError(''); setMessage('');
    if (form.password !== form.confirmPassword || form.password.length < 12) { setError('Choose matching passwords of 12–128 characters.'); return; }
    setBusy(true);
    try { await changePassword(form); setMessage('Password updated. Other sessions have been signed out.'); setForm({currentPassword:'',password:'',confirmPassword:''}); }
    catch(e) { setError(e.message); } finally {setBusy(false);}
  }
  return <div className="pt-24 min-h-screen mesh-bg py-12 px-4 flex justify-center items-center"><div className="glass-card p-8 max-w-md w-full space-y-5">
    <h1 className="font-display font-bold text-3xl">Account security</h1>
    <p className="text-gray-600 dark:text-gray-300 text-sm">{user.email} · {user.role}</p>
    <form onSubmit={submit} className="space-y-4">
      {[['currentPassword','Current password'],['password','New password (12–128 characters)'],['confirmPassword','Confirm new password']].map(([key,label])=><div key={key}><label htmlFor={key} className="block text-sm font-medium mb-1">{label}</label><input id={key} required type="password" maxLength={128} minLength={key === 'currentPassword' ? undefined : 12} className="input-field" autoComplete={key === 'currentPassword' ? 'current-password':'new-password'} value={form[key]} onChange={e=>setForm(p=>({...p,[key]:e.target.value}))}/></div>)}
      {message && <p role="status" className="text-green-600 dark:text-green-400 text-sm">{message}</p>}
      {error && <p role="alert" className="text-red-600 dark:text-red-400 text-sm">{error}</p>}
      <button disabled={busy} className="btn-primary w-full">{busy?'Updating…':'Change password'}</button>
    </form>
    <Link className="text-crimson-500 text-sm" to="/forgot-password">Forgot current password? Reset by email</Link>
  </div></div>;
}
