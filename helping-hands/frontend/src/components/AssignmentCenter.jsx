import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ClipboardList, MapPin, RefreshCw } from 'lucide-react';

async function assignmentApi(path, method = 'GET', body) {
  const response = await fetch('/api/assignments' + path, {
    method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(45000)
  });
  let result;
  try { result = await response.json(); } catch { throw new Error('Assignment service unavailable. Please retry.'); }
  if (!response.ok || !result.success) throw new Error(result.message || 'Assignment request failed.');
  return result;
}
const empty = { applicationId: '', eventId:'', kind: 'task', category: 'food', title: '', description: '', location: '', urgency: 'medium' };
const categoryLabels = { blood: 'Blood', food: 'Food', clothes: 'Clothes', other: 'Other' };
const statusClasses = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  accepted: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  completed: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  acknowledged: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  declined: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  cancelled: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
};
const urgencyClasses = { low: 'text-gray-500', medium: 'text-amber-600 dark:text-amber-400', high: 'text-crimson-600 dark:text-crimson-400' };

function Entry({ row, admin = false, working, onAction }) {
  const isEmergency = row.kind === 'emergency';
  const disabled = !!working;
  return <article className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 space-y-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <div className="flex flex-wrap gap-2 items-center text-xs font-semibold">
          {isEmergency ? <span className="text-crimson-500 flex items-center gap-1"><Bell size={15}/> Emergency alert</span> : <span className="text-ocean-500 flex items-center gap-1"><ClipboardList size={15}/> Assignment</span>}
          <span className={urgencyClasses[row.urgency] + ' capitalize'}>{row.urgency} priority</span>
        </div>
        <h3 className="font-semibold text-lg mt-1 break-words">{row.title}</h3>
        {admin && <p className="text-sm text-gray-500">Assigned to {row.volunteerName}</p>}{row.eventTitle && <p className="text-xs text-ocean-500">Event: {row.eventTitle}</p>}
      </div>
      <span className={'rounded-full px-3 py-1 text-xs font-medium capitalize ' + (statusClasses[row.status] || '')}>{row.status}</span>
    </div>
    <div className="flex flex-wrap gap-3 text-xs text-gray-500 dark:text-gray-400">
      <span className="flex gap-1 items-center"><MapPin size={14}/>{row.location}</span>
      <span>{categoryLabels[row.category]}</span>
      <span>{new Date(row.createdAt).toLocaleString('en-IN')}</span>
    </div>
    <p className="text-sm whitespace-pre-wrap break-words">{row.description}</p>
    <div className="flex flex-wrap gap-2">
      {admin && ['pending','accepted'].includes(row.status) && <button disabled={disabled} onClick={()=>onAction(row,'cancel')} className="btn-ghost text-sm">Cancel</button>}
      {!admin && row.status === 'pending' && (isEmergency ?
        <button disabled={disabled} onClick={()=>onAction(row,'acknowledge')} className="btn-primary text-sm">Acknowledge alert</button> : <>
          <button disabled={disabled} onClick={()=>onAction(row,'accept')} className="btn-primary text-sm">Accept task</button>
          <button disabled={disabled} onClick={()=>onAction(row,'decline')} className="btn-ghost text-sm">Decline</button>
        </>)}
      {!admin && row.status === 'accepted' && <button disabled={disabled} onClick={()=>onAction(row,'complete')} className="btn-primary text-sm">Mark completed</button>}
      {working === row.id && <span role="status" className="text-xs text-gray-500 self-center">Updating…</span>}
    </div>
  </article>;
}

export function AdminAssignmentCenter({ applicationRows, events = [] }) {
  const [form,setForm] = useState(empty);
  const [eligible,setEligible] = useState([]);
  const [rows,setRows] = useState([]);
  const [query,setQuery] = useState('');
  const [loading,setLoading] = useState(true);
  const [searching,setSearching] = useState(false);
  const [sending,setSending] = useState(false);
  const [working,setWorking] = useState('');
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const requestRef = useRef(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { const d = await assignmentApi('/'); setRows(d.assignments); }
    catch(e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  const search = useCallback(async (value = '') => {
    setSearching(true);
    try {
      const d = await assignmentApi('/eligible?q=' + encodeURIComponent(value));
      setEligible(d.volunteers);
      setForm(prev => d.volunteers.some(v => v.id === prev.applicationId) ? prev : {...prev,applicationId:''});
    } catch(e) { setError(e.message); } finally { setSearching(false); }
  }, []);
  useEffect(()=>{load();},[load]);
  useEffect(()=>{search('');setQuery('');},[applicationRows,search]);
  const update = e => setForm(prev=>({...prev,[e.target.name]:e.target.value,...(e.target.name==='kind'&&e.target.value==='emergency'?{eventId:''}:{})}));
  async function submit(e) {
    e.preventDefault(); setError(''); setNotice('');
    if (!form.applicationId || sending) return;
    const signature = JSON.stringify(form);
    if (requestRef.current?.signature !== signature) requestRef.current = { signature, id: crypto.randomUUID() };
    setSending(true);
    try {
      const data = await assignmentApi('/','POST',{...form,requestId:requestRef.current.id});
      setRows(prev => [data.assignment,...prev.filter(r=>r.id!==data.assignment.id)].slice(0,100));
      setNotice(data.assignment.status==='cancelled'?'The event was cancelled; this task is closed.':form.kind==='emergency'?'Emergency alert saved to the selected volunteer’s in-app inbox.':'Task assigned to the selected volunteer.');
      setForm(empty); requestRef.current = null;
    } catch(e) { setError(e.message); }
    finally { setSending(false); }
  }
  async function cancel(row) {
    if (working || !window.confirm('Cancel this ' + (row.kind==='emergency'?'alert':'assignment') + '?')) return;
    setWorking(row.id); setError(''); setNotice('');
    try {
      const d = await assignmentApi('/'+row.id+'/cancel','PATCH',{});
      setRows(prev=>prev.map(r=>r.id===row.id?d.assignment:r)); setNotice('Cancelled.');
    } catch(e) { setError(e.message); }
    finally { setWorking(''); }
  }
  return <section className="glass-card p-6 space-y-5">
    <div>
      <h2 className="font-display text-2xl font-bold flex gap-2 items-center"><ClipboardList size={23}/> Volunteer assignments & alerts</h2>
      <p className="text-gray-500 text-sm mt-1">Select one approved, account-linked volunteer. Alerts appear in their dashboard; no emails or automatic location matching are used.</p>
    </div>
    {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-600 dark:text-green-400">{notice}</p>}
    <div className="space-y-2">
      <label htmlFor="volunteer-search" className="block text-sm font-medium">Find an approved volunteer</label>
      <div className="flex flex-wrap sm:flex-nowrap gap-2">
        <input id="volunteer-search" className="input-field" value={query} onChange={e=>setQuery(e.target.value)} maxLength={80} placeholder="Search by name, email or registered area"/>
        <button type="button" className="btn-secondary" disabled={searching} onClick={()=>{setError('');search(query);}}>{searching?'Searching…':'Search'}</button>
      </div>
      {!searching && eligible.length===0 && <p className="text-sm text-gray-500">No eligible volunteers match. Approve an application linked to a signed-in account first.</p>}
    </div>
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div><label htmlFor="assignment-volunteer" className="block text-sm font-medium mb-1">Recipient</label><select id="assignment-volunteer" name="applicationId" className="input-field" value={form.applicationId} onChange={update} required><option value="">Select volunteer</option>{eligible.map(v=><option key={v.id} value={v.id}>{v.name} · {v.location} · {v.email}</option>)}</select></div>
        <div><label htmlFor="assignment-kind" className="block text-sm font-medium mb-1">Type</label><select id="assignment-kind" name="kind" className="input-field" value={form.kind} onChange={update}><option value="task">Task assignment</option><option value="emergency">Emergency alert</option></select></div>
        {form.kind==='task' && <div><label htmlFor="assignment-event" className="block text-sm font-medium mb-1">Link to an event (optional)</label><select id="assignment-event" name="eventId" className="input-field" value={form.eventId} onChange={update}><option value="">Standalone task</option>{events.filter(e=>['upcoming','ongoing'].includes(e.status)).map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select></div>}
        <div><label htmlFor="assignment-category" className="block text-sm font-medium mb-1">Category</label><select id="assignment-category" name="category" className="input-field" value={form.category} onChange={update}>{Object.entries(categoryLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>
        <div><label htmlFor="assignment-urgency" className="block text-sm font-medium mb-1">Priority</label><select id="assignment-urgency" name="urgency" className="input-field" value={form.urgency} onChange={update}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div>
        <div><label htmlFor="assignment-title" className="block text-sm font-medium mb-1">Title</label><input id="assignment-title" name="title" className="input-field" required maxLength={120} value={form.title} onChange={update} placeholder="Food distribution assistance"/></div>
        <div><label htmlFor="assignment-location" className="block text-sm font-medium mb-1">City / area</label><input id="assignment-location" name="location" className="input-field" required maxLength={300} value={form.location} onChange={update} placeholder="Guntur, Andhra Pradesh"/></div>
      </div>
      <div><label htmlFor="assignment-description" className="block text-sm font-medium mb-1">Instructions</label><textarea id="assignment-description" name="description" className="input-field" rows={3} maxLength={1500} required value={form.description} onChange={update} placeholder="What should the volunteer do?"/><p className="text-xs text-gray-500 mt-1">Do not include patient names, phone numbers, exact home addresses, medical records, or other private information. For life-threatening emergencies, contact appropriate emergency services rather than relying on this alert.</p></div>
      <button type="submit" disabled={sending || !form.applicationId} className="btn-primary disabled:opacity-50">{sending?'Sending…':form.kind==='emergency'?'Send in-app alert':'Assign task'}</button>
    </form>
    <div className="border-t border-gray-200 dark:border-gray-700 pt-5 space-y-3">
      <div className="flex justify-between items-center"><h3 className="font-semibold">Recent assignments and alerts</h3><button type="button" disabled={loading} onClick={load} className="text-sm text-crimson-500 flex items-center gap-1"><RefreshCw size={15}/> Refresh</button></div>
      {loading?<p className="text-sm text-gray-500">Loading…</p>:rows.length===0?<p className="text-sm text-gray-500">No assignments or emergency alerts have been sent.</p>:rows.map(row=><Entry key={row.id} row={row} admin working={working} onAction={cancel}/>)}
    </div>
  </section>;
}

export function VolunteerAssignmentCenter({ role }) {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [working,setWorking] = useState('');
  const [firstLoad,setFirstLoad] = useState(true);
  const refresh = useCallback(async()=> {
    try { const result=await assignmentApi('/mine'); setData(result); setError(''); }
    catch(e) { setError(e.message); }
    finally { setFirstLoad(false); }
  }, []);
  useEffect(()=>{
    refresh();
    const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh();},30000);
    return ()=>clearInterval(timer);
  },[refresh]);
  async function respond(row,action) {
    if(working) return;
    setWorking(row.id);setError('');
    try { await assignmentApi('/'+row.id+'/respond','PATCH',{action}); await refresh(); }
    catch(e) { setError(e.message); }
    finally { setWorking(''); }
  }
  if(role === 'admin') return null;
  if(firstLoad && role!=='volunteer') return null;
  return <section className="glass-card p-6 mb-8 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-display text-2xl font-bold flex items-center gap-2"><Bell size={23}/> Volunteer inbox {data?.unread>0 && <span className="px-2 py-1 rounded-full bg-crimson-500 text-white text-xs">{data.unread} new</span>}</h2><p className="text-sm text-gray-500 mt-1">Your assigned tasks and emergency alerts. Refreshes while this dashboard is open.</p></div>
      <button onClick={refresh} className="text-sm text-crimson-500 flex items-center gap-1"><RefreshCw size={16}/> Refresh</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    {firstLoad?<p className="text-sm text-gray-500">Loading your volunteer inbox…</p>:data && (!data.application?
      <div><p className="text-sm text-gray-500 mb-3">Submit a volunteer application for review to receive tasks and alerts.</p><Link to="/volunteer" className="btn-secondary text-sm">Apply to volunteer</Link></div>:
      data.application.status!=='approved'?<p className="text-sm text-gray-500">Application status: <strong className="capitalize">{data.application.status}</strong>. {data.application.status==='pending'?'You will receive assignments after an administrator approves your application.':'Contact the team if you need help.'}</p>:
      data.assignments.length===0?<p className="text-sm text-gray-500">No assigned tasks or emergency alerts yet.</p>:
      data.assignments.map(row=><Entry row={row} key={row.id} working={working} onAction={respond}/>))}
  </section>;
}
