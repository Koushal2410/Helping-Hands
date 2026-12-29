import { useEffect, useState } from 'react';
import { Calendar, Filter } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { categories, eventApi, EventSummary } from '../components/EventManagement';
const filters=['all','upcoming','ongoing','ended','completed','cancelled',...Object.keys(categories)];
export default function Events(){
  const {user,checking}=useAuth();
  const [events,setEvents]=useState([]),[mine,setMine]=useState([]),[filter,setFilter]=useState('all'),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{let active=true;eventApi().then(d=>{if(active)setEvents(d.events);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
  useEffect(()=>{let active=true;setMine([]);if(user)eventApi('/mine').then(d=>{if(active)setMine(d.events);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[user?.id]);
  const registered=id=>mine.some(e=>e.id===id);
  async function registration(event,remove){
    if(busy||!user)return;setBusy(event.id);setError('');setNotice('');
    try{const d=await eventApi('/'+event.id+'/register',remove?'DELETE':'POST',remove?undefined:{});
      setEvents(prev=>prev.map(e=>e.id===event.id?d.event:e));
      setMine(prev=>remove?prev.filter(e=>e.id!==event.id):[d.event,...prev.filter(e=>e.id!==event.id)]);
      setNotice(remove?'Your registration was cancelled.':'Registration confirmed. View it in your dashboard.');
    }catch(e){setError(e.message);}finally{setBusy('');}
  }
  const shown=events.filter(e=>filter==='all'||e.status===filter||e.category===filter);
  return <div className="pt-20 min-h-screen bg-white dark:bg-gray-950">
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <header className="text-center mb-10"><h1 className="section-title">Join Our Social Drives</h1><p className="section-subtitle mx-auto mt-3">Explore confirmed Helping Hands events and register to participate.</p></header>
      <div className="flex flex-wrap gap-2 justify-center mb-8"><Filter size={17} className="text-gray-400 self-center"/>{filters.map(f=><button key={f} onClick={()=>setFilter(f)} className={'px-3 py-2 rounded-xl text-sm font-medium capitalize '+(f===filter?'bg-crimson-500 text-white':'bg-gray-100 dark:bg-gray-800')}>{categories[f]||f}</button>)}</div>
      {error&&<p role="alert" className="text-red-500 text-center mb-5">{error}</p>}{notice&&<p role="status" className="text-green-600 text-center mb-5">{notice}</p>}
      {loading?<p className="text-center text-gray-500">Loading events…</p>:shown.length===0?<div className="glass-card p-12 text-center"><Calendar size={42} className="mx-auto text-crimson-400 mb-4"/><h2 className="font-display font-bold text-xl">{events.length?'No matching events':'No events announced yet'}</h2><p className="text-sm text-gray-500 mt-2">{events.length?'Choose another filter.':'Check back for upcoming verified events and volunteer programs.'}</p></div>:
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">{shown.map(e=><article key={e.id} className="glass-card p-6 flex flex-col gap-4"><EventSummary event={e}/><div className="mt-auto">
        {e.status==='upcoming'?checking?<p className="text-sm text-gray-500">Checking session…</p>:!user?<Link to="/login" className="btn-primary block text-center text-sm">Sign in to register</Link>:registered(e.id)?<button className="btn-ghost w-full text-sm" disabled={!!busy} onClick={()=>registration(e,true)}>Cancel my registration</button>:<button className="btn-primary w-full text-sm disabled:opacity-50" disabled={!!busy||e.registered>=e.capacity} onClick={()=>registration(e,false)}>{e.registered>=e.capacity?'Event full':busy===e.id?'Registering…':'Register now'}</button>:<p className="text-sm text-gray-500">{registered(e.id)?'You registered for this event.':'Registration closed.'}</p>}
      </div></article>)}</div>}
    </div>
  </div>;
}
