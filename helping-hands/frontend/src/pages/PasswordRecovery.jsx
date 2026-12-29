import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Mail, KeyRound, CheckCircle, ArrowLeft } from 'lucide-react';
import { authRequest } from '../context/AuthContext';

export default function PasswordRecovery() {
  const location = useLocation();
  const resetting = location.pathname === '/reset-password';
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const validToken = /^[a-f0-9]{64}$/.test(token);
  useEffect(() => {
    if (resetting && window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }, [resetting]);
  async function submit(e) {
    e.preventDefault(); setError('');
    if (resetting && (password !== confirmPassword || password.length < 12)) { setError('Choose matching passwords of at least 12 characters.'); return; }
    setBusy(true);
    try {
      const data = await authRequest(resetting ? '/reset-password' : '/forgot-password', resetting ? {token,password,confirmPassword} : {email});
      setMessage(data.message); setDone(true); setPassword(''); setConfirm('');
    } catch (err) { setError(err.message || 'Please try again.'); }
    finally { setBusy(false); }
  }
  return <div className="pt-24 min-h-screen mesh-bg px-4 py-12 flex items-center justify-center">
    <div className="w-full max-w-md glass-card p-8 space-y-5">
      <div className="w-14 h-14 flex items-center justify-center rounded-2xl bg-gradient-to-br from-crimson-400 to-crimson-700 shadow-xl mx-auto">{done ? <CheckCircle className="text-white"/> : resetting ? <KeyRound className="text-white"/> : <Mail className="text-white"/>}</div>
      <h1 className="font-display font-bold text-3xl text-center">{done ? (resetting ? 'Password updated' : 'Check your email') : resetting ? 'Set a new password' : 'Forgot your password?'}</h1>
      {done ? <><p role="status" className="text-sm text-gray-600 dark:text-gray-300 text-center">{message}</p>{!resetting && <p className="text-xs text-center text-gray-500">Reset links are valid for 15 minutes. If you don't receive a link, check spam or request another.</p>}</> :
        resetting && !validToken ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">This link is invalid. Request a new password reset email.</p> :
        <form onSubmit={submit} className="space-y-4">
          {!resetting ? <><p className="text-sm text-gray-600 dark:text-gray-300">Enter the email registered to your user, volunteer or admin account.</p><label className="block text-sm font-medium" htmlFor="resetEmail">Registered email</label><input id="resetEmail" type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="input-field" placeholder="you@example.com"/></> :
          <><p className="text-sm text-gray-600 dark:text-gray-300">Use a unique password of 12–128 characters. Your existing sessions will be signed out.</p><label htmlFor="newPassword" className="block text-sm font-medium">New password</label><input id="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="input-field"/><label htmlFor="confirmNewPassword" className="block text-sm font-medium">Confirm password</label><input id="confirmNewPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirm(e.target.value)} className="input-field"/></>}
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Please wait…' : resetting ? 'Update password' : 'Send reset link'}</button>
        </form>}
      {resetting && (!validToken || error) && <Link to="/forgot-password" className="block text-center text-crimson-500 text-sm">Request a fresh link</Link>}
      <div className="flex justify-center gap-4 text-sm"><Link to="/login" className="flex items-center gap-1 text-crimson-500"><ArrowLeft size={14}/> User / volunteer sign in</Link><Link to="/admin-login" className="text-crimson-500">Admin sign in</Link></div>
    </div>
  </div>;
}
