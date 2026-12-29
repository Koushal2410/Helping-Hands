import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Users, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AdminEventManagement } from '../../components/EventManagement';
import { AdminDonationTracking } from '../../components/DonationTracking';
import { AdminAssignmentCenter } from '../../components/AssignmentCenter';

export default function AdminPanel() {
  const { user } = useAuth();
  const [records, setRecords] = useState({ loading: true, data: [], error: '' });
  const [messages, setMessages] = useState({ loading: true, data: [], error: '' });
  const [state, setState] = useState({ loading: true, rows: [], error: '' });
  const [eventChoices,setEventChoices] = useState([]);
  const [reviewing, setReviewing] = useState('');
  const [reviewError, setReviewError] = useState('');
  async function reviewVolunteer(v, status) {
    if (reviewing || !window.confirm(`${status === 'approved' ? 'Approve' : 'Reject'} the application from ${v.name}? This records your review decision.`)) return;
    setReviewing(v.id);
    setReviewError('');
    try {
      const response = await fetch('/api/volunteers/' + encodeURIComponent(v.id) + '/review', {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }), signal: AbortSignal.timeout(45000)
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to review application.');
      setState(prev => ({ ...prev, rows: prev.rows.map(row => row.id === v.id ? { ...row, ...result.volunteer } : row) }));
    } catch (error) {
      setReviewError(error.message || 'Review failed. Refresh and try again.');
    } finally { setReviewing(''); }
  }
  useEffect(() => {
    let active = true;
    fetch('/api/volunteers/list', {credentials:'same-origin',signal:AbortSignal.timeout(45000)})
      .then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message || 'Unable to load volunteer registrations');return d;})
      .then(d=>{if(active)setState({loading:false,rows:d.volunteers || [],error:''});})
      .catch(e=>{if(active)setState({loading:false,rows:[],error:e.message});});
    const load = (path, setter) => fetch(path, { credentials: 'same-origin', signal: AbortSignal.timeout(45000) })
      .then(async r => { const data = await r.json(); if (!r.ok || !data.success) throw new Error(data.message || 'Unable to load records'); return data; })
      .then(d => { if (active) setter({ loading: false, data: d.data || [], error: '' }); })
      .catch(e => { if (active) setter({ loading: false, data: [], error: e.message }); });
    load('/api/donations', setRecords);
    load('/api/donations/messages', setMessages);
    return ()=>{active=false;};
  },[]);
  return <div className="pt-24 min-h-screen mesh-bg px-4 py-14"><div className="max-w-6xl mx-auto space-y-7">
    <div className="glass-card p-8 flex flex-col sm:flex-row gap-5 items-start sm:items-center justify-between">
      <div><div className="flex items-center gap-2 text-crimson-500 text-sm font-semibold"><ShieldCheck size={19}/> Authenticated administrator</div><h1 className="font-display text-4xl font-bold mt-2">Admin dashboard</h1><p className="text-gray-500 dark:text-gray-400 mt-2">Signed in as {user.email}</p></div>
      <Link to="/account-security" className="btn-primary flex items-center gap-2"><KeyRound size={18}/> Change password</Link>
    </div>
    <section className="glass-card p-6">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Users size={22}/> Volunteer applications</h2>
      <p className="text-sm text-gray-500 mt-1">Review each application and confirm the candidate’s details before approval. Only approved volunteers are included in the public volunteer count.</p>
      {reviewError && <p role="alert" className="mt-3 text-red-500 text-sm">{reviewError}</p>}
      {state.loading ? <p className="mt-4 text-sm text-gray-500">Loading registrations…</p> : state.error ? <p role="alert" className="mt-4 text-red-500 text-sm">{state.error}</p> : state.rows.length === 0 ? <p className="mt-4 text-gray-500">No volunteer applications are currently stored by the service.</p> :
      <div className="overflow-auto mt-5"><table className="w-full text-sm text-left"><thead><tr className="border-b border-gray-300 dark:border-gray-700"><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Location</th><th className="p-3">Status</th><th className="p-3">Review</th></tr></thead><tbody>{state.rows.map(v=><tr key={v.id} className="border-b border-gray-200 dark:border-gray-800"><td className="p-3">{v.name}<div className="text-xs text-gray-500">{v.phone}</div></td><td className="p-3">{v.email}</td><td className="p-3">{v.location}<div className="text-xs text-gray-500 capitalize">{v.availability}</div>{v.skills?.length > 0 && <div className="text-xs mt-1">{v.skills.join(', ')}</div>}{v.message && <p className="text-xs mt-1 max-w-xs whitespace-pre-wrap break-words">{v.message}</p>}</td><td className="p-3 capitalize">{v.status}{!v.accountId && <div className="text-xs text-gray-500 normal-case">Legacy: no linked account</div>}</td><td className="p-3">{v.status === 'pending' ? <div className="flex gap-2"><button type="button" disabled={!!reviewing} onClick={()=>reviewVolunteer(v,'approved')} className="px-3 py-2 rounded-lg border border-green-600 text-green-600 text-xs font-medium disabled:opacity-50">{reviewing === v.id ? 'Reviewing…' : 'Approve'}</button><button type="button" disabled={!!reviewing} onClick={()=>reviewVolunteer(v,'rejected')} className="px-3 py-2 rounded-lg border border-red-500 text-red-500 text-xs font-medium disabled:opacity-50">Reject</button></div> : <span className="text-xs text-gray-500">Reviewed{v.reviewedAt ? ' · ' + new Date(v.reviewedAt).toLocaleDateString('en-IN') : ''}</span>}</td></tr>)}</tbody></table></div>}
    </section>
    <AdminEventManagement onChange={setEventChoices}/>
    <AdminAssignmentCenter applicationRows={state.rows} events={eventChoices}/>
    {!records.loading && !records.error && <AdminDonationTracking records={records.data} onUpdated={row=>setRecords(prev=>({...prev,data:prev.data.map(d=>d.id===row.id?row:d)}))}/>}
    <section className="glass-card p-6">
      <h2 className="font-display text-2xl font-bold">Donation records</h2>
      <p className="text-gray-500 text-sm mt-1">Latest 100 records. Test payments are not real funds.</p>
      {records.loading ? <p>Loading donations…</p> : records.error ? <p role="alert" className="text-red-500 mt-3">{records.error}</p> : records.data.length === 0 ? <p className="text-gray-500 mt-3">No recorded donations or requests.</p> :
      <div className="overflow-auto mt-4"><table className="w-full text-sm text-left"><thead><tr className="border-b"><th className="p-3">Reference</th><th className="p-3">Donor</th><th className="p-3">Type</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Payment ID</th></tr></thead><tbody>
      {records.data.map(d => <tr key={d.receiptId} className="border-b border-gray-200 dark:border-gray-800"><td className="p-3">{d.receiptId}</td><td className="p-3">{d.name}<div className="text-xs text-gray-500">{d.donorEmail}<br/>{d.phone}<br/>{d.address}</div></td><td className="p-3">{d.type}</td><td className="p-3">₹{d.amount?.toLocaleString('en-IN')}</td><td className="p-3">{d.status === 'test_paid' ? 'Test payment' : d.status === 'requested' ? 'Collection requested' : d.status === 'pending' ? 'Unconfirmed' : d.status === 'legacy_unreconciled' ? 'Legacy — review required' : d.status === 'paid' ? 'Paid' : d.status}</td><td className="p-3">{d.paymentId || '—'}</td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="glass-card p-6"><h2 className="font-display text-2xl font-bold">Contact messages</h2>
      {messages.loading ? <p>Loading messages…</p> : messages.error ? <p role="alert" className="text-red-500 mt-3">{messages.error}</p> : messages.data.length === 0 ? <p className="text-gray-500 mt-3">No contact messages.</p> :
      <div className="divide-y mt-4">{messages.data.map(m => <div key={m._id} className="py-4"><p className="font-semibold">{m.subject || 'Message'} — {m.name}</p><p className="text-xs text-gray-500">{m.email} · {new Date(m.createdAt).toLocaleString('en-IN')}</p><p className="whitespace-pre-wrap break-words mt-2">{m.message}</p></div>)}</div>}
    </section>
  </div></div>;
}

