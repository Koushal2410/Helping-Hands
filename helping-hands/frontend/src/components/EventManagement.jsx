import { useCallback, useEffect, useRef, useState } from 'react';
import { Calendar, MapPin, Users, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export const categories = {blood:'Blood',food:'Food',clothes:'Clothing',training:'Training',fundraiser:'Fundraiser',other:'Other'};
export const formatEventDate = value => new Date(value).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
export const parseIST = value => value ? new Date(value+':00+05:30').toISOString() : '';
export async function eventApi(path='',method='GET',body) {
  const r=await fetch('/api/events'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(45000)});
  let d;try{d=await r.json();}catch{throw new Error('Event service is unavailable. Please retry.');}
  if(!r.ok||!d.success)throw new Error(d.message||'Event request failed.');
  return d;
}
export function EventSummary({event}) {
  return <div className="space-y-2">
    <div className="flex flex-wrap justify-between items-start gap-2">
      <div><p className="text-xs text-crimson-500 font-semibold">{categories[event.category]||event.category}</p><h3 className="font-display text-lg font-bold break-words">{event.title}</h3></div>
      <span className="text-xs rounded-full px-2.5 py-1 bg-gray-100 dark:bg-gray-800 capitalize">{event.status}</span>
    </div>
    <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-wrap break-words">{event.description}</p>
    <div className="space-y-1.5 text-sm text-gray-600 dark:text-gray-400">
      <p className="flex gap-2 items-start"><Calendar size={16} className="shrink-0 mt-0.5 text-crimson-500"/>{formatEventDate(event.startsAt)} – {formatEventDate(event.endsAt)} IST</p>
      <p className="flex gap-2 items-center"><MapPin size={16} className="shrink-0 text-ocean-500"/>{event.location}</p>
      <p className="flex gap-2 items-center"><Users size={16} className="shrink-0 text-purple-500"/>{event.registered} / {event.capacity} registered{event.status==='completed'?' · '+event.attended+' attended':''}</p>
      <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden"><div className="h-full bg-crimson-500" style={{width:Math.min(100,event.registered/event.capacity*100)+'%'}}/></div>
    </div>
  </div>;
}
const empty={title:'',description:'',location:'',category:'food',startsAt:'',endsAt:'',capacity:'50'};
export function AdminEventManagement({onChange}) {
  const [form,setForm]=useState(empty),[events,setEvents]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [selected,setSelected]=useState(null),[people,setPeople]=useState([]),[peopleLoading,setPeopleLoading]=useState(false);
  const request=useRef(null);
  const refresh=useCallback(async()=>{
    setLoading(true);
    try {const d=await eventApi('/admin');setEvents(d.events);onChange?.(d.events);}catch(e){setError(e.message);}finally{setLoading(false);}
  },[onChange]);
  useEffect(()=>{refresh();},[refresh]);
  function update(e){setForm(p=>({...p,[e.target.name]:e.target.value}));}
  function replace(event){setEvents(prev=>prev.some(x=>x.id===event.id)?prev.map(x=>x.id===event.id?event:x):[event,...prev]);}
  async function create(e){
    e.preventDefault();if(busy)return;setError('');setNotice('');setBusy('create');
    try{
      const payload={...form,capacity:Number(form.capacity),startsAt:parseIST(form.startsAt),endsAt:parseIST(form.endsAt)};
      const signature=JSON.stringify(payload);
      if(request.current?.signature!==signature)request.current={signature,id:crypto.randomUUID()};
      const d=await eventApi('','POST',{...payload,requestId:request.current.id});replace(d.event);
      setForm(empty);request.current=null;setNotice('Event published. People may register on the Events page.');await refresh();
    }catch(e){setError(e.message);}finally{setBusy('');}
  }
  async function showPeople(event){
    setSelected(event.id);setPeople([]);setPeopleLoading(true);setError('');
    try{const d=await eventApi('/'+event.id+'/participants');setPeople(d.participants);}catch(e){setError(e.message);}finally{setPeopleLoading(false);}
  }
  async function setStatus(event,status){
    if(busy||!window.confirm(status==='cancelled'?'Cancel the event and its open linked volunteer tasks?':'Mark this event complete? Registration and new assignments will be closed.'))return;
    setBusy(event.id);setNotice('');setError('');
    try{const d=await eventApi('/'+event.id+'/status','PATCH',{status});replace(d.event);setNotice('Event '+status+'.');await refresh();}catch(e){setError(e.message);}finally{setBusy('');}
  }
  async function mark(event,p,attended){
    if(busy)return;setBusy(p.accountId);setError('');
    try{const d=await eventApi('/'+event.id+'/attendance','PATCH',{accountId:p.accountId,attended});replace(d.event);setPeople(prev=>prev.map(item=>item.accountId===p.accountId?{...item,attendedAt:d.attendedAt}:item));}catch(e){setError(e.message);}finally{setBusy('');}
  }
  return <section className="glass-card p-6 space-y-5">
    <div><h2 className="font-display text-2xl font-bold flex gap-2 items-center"><Calendar size={23}/> Event management</h2><p className="text-sm text-gray-500 mt-1">Publish genuine events, view registered participants, record attendance and close completed programs.</p></div>
    {error&&<p role="alert" className="text-red-500 text-sm">{error}</p>}{notice&&<p role="status" className="text-green-600 text-sm">{notice}</p>}
    <form onSubmit={create} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div><label htmlFor="event-title" className="text-sm font-medium">Event title</label><input id="event-title" name="title" className="input-field mt-1" required maxLength={120} value={form.title} onChange={update}/></div>
        <div><label htmlFor="event-category" className="text-sm font-medium">Category</label><select id="event-category" name="category" className="input-field mt-1" value={form.category} onChange={update}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
        <div><label htmlFor="event-location" className="text-sm font-medium">Public venue or meeting point</label><input id="event-location" name="location" className="input-field mt-1" required maxLength={300} value={form.location} onChange={update}/></div>
        <div><label htmlFor="event-capacity" className="text-sm font-medium">Participant capacity</label><input id="event-capacity" name="capacity" className="input-field mt-1" type="number" required min={1} max={500} step={1} value={form.capacity} onChange={update}/></div>
        <div><label htmlFor="event-start" className="text-sm font-medium">Starts (IST)</label><input id="event-start" name="startsAt" className="input-field mt-1" type="datetime-local" required value={form.startsAt} onChange={update}/></div>
        <div><label htmlFor="event-end" className="text-sm font-medium">Ends (IST)</label><input id="event-end" name="endsAt" className="input-field mt-1" type="datetime-local" required value={form.endsAt} onChange={update}/></div>
      </div>
      <div><label htmlFor="event-description" className="text-sm font-medium">Description and public instructions</label><textarea id="event-description" name="description" className="input-field mt-1" rows={3} required maxLength={1500} value={form.description} onChange={update}/><p className="text-xs text-gray-500 mt-1">Publish only confirmed venues and schedules. Do not include private beneficiary information.</p></div>
      <button disabled={!!busy} className="btn-primary">{busy==='create'?'Publishing…':'Publish event'}</button>
    </form>
    <div className="border-t border-gray-200 dark:border-gray-700 pt-5 space-y-4">
      <div className="flex justify-between"><h3 className="font-semibold">Event records</h3><button onClick={refresh} disabled={loading} className="text-crimson-500 text-sm flex gap-1 items-center"><RefreshCw size={15}/> Refresh</button></div>
      {loading?<p className="text-sm text-gray-500">Loading events…</p>:events.length===0?<p className="text-sm text-gray-500">No events have been published.</p>:events.map(event=><article key={event.id} className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-3">
        <EventSummary event={event}/>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-sm" disabled={peopleLoading} onClick={()=>showPeople(event)}>View participants</button>
          {event.status==='ended'&&<button type="button" className="btn-primary text-sm" disabled={!!busy} onClick={()=>setStatus(event,'completed')}>Mark completed</button>}
          {['upcoming','ongoing','ended'].includes(event.status)&&<button type="button" className="btn-ghost text-sm" disabled={!!busy} onClick={()=>setStatus(event,'cancelled')}>Cancel event</button>}
        </div>
        {selected===event.id&&<div className="border-t pt-3 space-y-2"><h4 className="text-sm font-semibold">Participants</h4>{peopleLoading?<p className="text-sm text-gray-500">Loading participants…</p>:people.length===0?<p className="text-sm text-gray-500">No participants registered.</p>:people.map(p=><div key={p.accountId} className="flex flex-wrap justify-between items-center gap-2 p-2 rounded-lg bg-gray-50 dark:bg-gray-900"><div><p className="text-sm font-medium">{p.name}</p><p className="text-xs text-gray-500">{p.email}</p><p className="text-xs text-gray-500">{p.attendedAt?'Attendance confirmed':'Not marked attended'}</p></div>{event.status!=='upcoming'&&event.status!=='cancelled'&&<button className="btn-ghost text-xs" disabled={!!busy} onClick={()=>mark(event,p,!p.attendedAt)}>{p.attendedAt?'Undo attendance':'Mark attended'}</button>}</div>)}</div>}
      </article>)}
    </div>
  </section>;
}
export function MyEvents(){
  const [events,setEvents]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{eventApi('/mine').then(d=>setEvents(d.events)).catch(e=>setError(e.message)).finally(()=>setLoading(false));},[]);
  return <section className="glass-card p-6 mb-8 space-y-3">
    <div className="flex flex-wrap justify-between gap-2"><h2 className="font-display text-xl font-bold flex gap-2 items-center"><Calendar size={21}/> My event registrations</h2><Link to="/events" className="text-crimson-500 text-sm font-medium">Browse events</Link></div>
    {error&&<p role="alert" className="text-sm text-red-500">{error}</p>}
    {loading?<p className="text-sm text-gray-500">Loading events…</p>:events.length===0?<p className="text-sm text-gray-500">You have not registered for an event yet.</p>:events.map(e=><div key={e.id} className="p-4 rounded-xl border border-gray-200 dark:border-gray-700"><EventSummary event={e}/><p className="text-sm font-medium mt-2">{e.attendedByMe?'Attendance confirmed':'Registered — attendance not yet confirmed'}</p></div>)}
  </section>;
}
