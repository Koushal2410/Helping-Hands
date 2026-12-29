import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Users, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function AdminPanel() {
  const { user } = useAuth();
  const [state, setState] = useState({ loading: true, rows: [], error: '' });
  useEffect(() => {
    let active = true;
    fetch('/api/volunteers/list', {credentials:'same-origin',signal:AbortSignal.timeout(45000)})
      .then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message || 'Unable to load volunteer registrations');return d;})
      .then(d=>{if(active)setState({loading:false,rows:d.volunteers || [],error:''});})
      .catch(e=>{if(active)setState({loading:false,rows:[],error:e.message});});
    return ()=>{active=false;};
  },[]);
  return <div className="pt-24 min-h-screen mesh-bg px-4 py-14"><div className="max-w-6xl mx-auto space-y-7">
    <div className="glass-card p-8 flex flex-col sm:flex-row gap-5 items-start sm:items-center justify-between">
      <div><div className="flex items-center gap-2 text-crimson-500 text-sm font-semibold"><ShieldCheck size={19}/> Authenticated administrator</div><h1 className="font-display text-4xl font-bold mt-2">Admin dashboard</h1><p className="text-gray-500 dark:text-gray-400 mt-2">Signed in as {user.email}</p></div>
      <Link to="/account-security" className="btn-primary flex items-center gap-2"><KeyRound size={18}/> Change password</Link>
    </div>
    <section className="glass-card p-6">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Users size={22}/> Volunteer registrations</h2>
      {state.loading ? <p className="mt-4 text-sm text-gray-500">Loading registrations…</p> : state.error ? <p role="alert" className="mt-4 text-red-500 text-sm">{state.error}</p> : state.rows.length === 0 ? <p className="mt-4 text-gray-500">No volunteer applications are currently stored by the service.</p> :
      <div className="overflow-auto mt-5"><table className="w-full text-sm text-left"><thead><tr className="border-b border-gray-300 dark:border-gray-700"><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Location</th><th className="p-3">Status</th></tr></thead><tbody>{state.rows.map(v=><tr key={v.id} className="border-b border-gray-200 dark:border-gray-800"><td className="p-3">{v.name}</td><td className="p-3">{v.email}</td><td className="p-3">{v.location}</td><td className="p-3">{v.status}</td></tr>)}</tbody></table></div>}
    </section>
  </div></div>;
}
