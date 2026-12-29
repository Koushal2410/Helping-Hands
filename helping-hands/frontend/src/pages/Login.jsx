import { useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { Heart, Shield, Mail, Lock, Eye, EyeOff, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';

export default function Login({ admin = false }) {
  const [params] = useSearchParams();
  const [signupMode, setSignupMode] = useState(!admin && params.get('mode') === 'signup');
  const [role, setRole] = useState(params.get('role') === 'volunteer' ? 'volunteer' : 'user');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { login, signup } = useAuth();
  const navigate = useNavigate();
  const update = e => setForm(p => ({ ...p, [e.target.name]: e.target.value }));
  async function submit(e) {
    e.preventDefault(); setError('');
    if (signupMode && (form.password.length < 12 || form.password !== form.confirm)) {
      setError('Choose a password of at least 12 characters and confirm it.'); return;
    }
    setBusy(true);
    try {
      const user = signupMode
        ? await signup({ email: form.email, name: form.name, phone: form.phone, password: form.password, role })
        : await login({ email: form.email, password: form.password, role: admin ? 'admin' : role });
      toast.success('Welcome, ' + user.name + '!');
      navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    } catch (e) { setError(e.message || 'Please try again.'); }
    finally { setBusy(false); }
  }
  return (
    <div className="pt-24 min-h-screen mesh-bg flex items-center justify-center px-4 py-12">
      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <div className="text-center mb-7">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-crimson-400 to-crimson-700 shadow-xl shadow-crimson-500/30 flex items-center justify-center mx-auto mb-4">
            {admin ? <Shield className="w-8 h-8 text-white" /> : <Heart className="w-8 h-8 text-white fill-white" />}
          </div>
          <h1 className="font-display font-bold text-3xl text-gray-900 dark:text-white">{admin ? 'Administrator sign in' : 'Welcome to Helping Hands'}</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-2">{admin ? 'Sign in with your administrator email.' : 'Connect. Care. Change.'}</p>
        </div>
        {!admin && <div className="glass-card p-1 flex rounded-2xl mb-5">
          {[false,true].map(mode => <button key={String(mode)} type="button" onClick={() => {setSignupMode(mode);setError('');}} className={'flex-1 py-3 rounded-xl text-sm font-semibold ' + (signupMode === mode ? 'bg-crimson-500 text-white shadow-lg' : 'text-gray-600 dark:text-gray-300')}>{mode ? 'Create account' : 'Sign in'}</button>)}
        </div>}
        <form onSubmit={submit} className="glass-card p-7 space-y-4">
          {!admin && signupMode && <>
            <div><label htmlFor="role" className="block text-sm font-medium mb-1">Account type</label>
              <select id="role" value={role} onChange={e=>setRole(e.target.value)} className="input-field"><option value="user">User / Donor</option><option value="volunteer">Volunteer</option></select></div>
            <div><label htmlFor="name" className="block text-sm font-medium mb-1">Full name</label><input id="name" name="name" autoComplete="name" required maxLength={120} value={form.name} onChange={update} className="input-field" /></div>
            <div><label htmlFor="phone" className="block text-sm font-medium mb-1">Phone (optional)</label><input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={30} value={form.phone} onChange={update} className="input-field" /></div>
          </>}
          <div><label htmlFor="email" className="block text-sm font-medium mb-1">Email address</label><div className="relative"><Mail className="absolute top-3.5 left-3 w-4 h-4 text-gray-400"/><input required id="email" type="email" name="email" autoComplete="username" maxLength={254} value={form.email} onChange={update} className="input-field pl-10" placeholder="you@example.com" /></div></div>
          <div><label htmlFor="password" className="block text-sm font-medium mb-1">Password {signupMode ? '(12–128 characters)' : ''}</label><div className="relative"><Lock className="absolute top-3.5 left-3 w-4 h-4 text-gray-400"/><input required id="password" name="password" type={show ? 'text':'password'} autoComplete={signupMode ? 'new-password':'current-password'} minLength={signupMode ? 12 : undefined} maxLength={128} value={form.password} onChange={update} className="input-field pl-10 pr-11"/><button aria-label={show ? 'Hide password':'Show password'} type="button" onClick={()=>setShow(!show)} className="absolute top-3 right-3 text-gray-500">{show ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div></div>
          {signupMode && <div><label htmlFor="confirm" className="block text-sm font-medium mb-1">Confirm password</label><input id="confirm" type="password" name="confirm" autoComplete="new-password" required minLength={12} maxLength={128} value={form.confirm} onChange={update} className="input-field"/></div>}
          {!signupMode && <div className="text-right"><Link to={'/forgot-password' + (admin ? '?admin=1' : '')} className="text-sm font-medium text-crimson-500 hover:underline">Forgot password?</Link></div>}
          {error && <p role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 flex justify-center gap-2 items-center">{busy ? 'Please wait…' : signupMode ? 'Create account' : 'Sign in'}</button>
          <div className="text-center text-sm"><Link to={admin ? '/login' : '/admin-login'} className="text-crimson-500 hover:underline">{admin ? 'User / volunteer sign in' : 'Administrator sign in'}</Link></div>
        </form>
      </motion.div>
    </div>
  );
}
