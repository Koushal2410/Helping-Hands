import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { formatEventDate, parseIST } from './EventManagement';
const labels={pending:'Awaiting coordination',scheduled:'Appointment scheduled',collected:'Collection confirmed',completed:'Completed',cancelled:'Cancelled'};
export const fulfillmentLabel=value=>labels[value||'pending']||'Awaiting coordination';
export function AdminDonationTracking({records,onUpdated}){
  const [dates,setDates]=useState({}),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const requests=records.filter(d=>d.status==='requested'&&['Blood','Food','Clothes'].includes(d.type));
  async function transition(request,status){
    if(busy)return;
    if(status==='scheduled'&&!dates[request.id]){setError('Choose a future collection appointment first.');return;}
    if(status!=='scheduled'&&!window.confirm(status==='collected'?'Confirm that the authorized collection team has verified receipt.':'Change this request to '+status+'?'))return;
    setBusy(request.id);setError('');setNotice('');
    try{
      const response=await fetch('/api/donations/'+encodeURIComponent(request.id)+'/fulfillment',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status,...(status==='scheduled'?{scheduledFor:parseIST(dates[request.id])}:{})}),signal:AbortSignal.timeout(45000)});
      let d;try{d=await response.json();}catch{throw new Error('Collection service unavailable. Please retry.');}
      if(!response.ok||!d.success)throw new Error(d.message||'Collection update failed.');
      onUpdated(d.donation);setNotice('Collection request updated.');
    }catch(e){setError(e.message);}finally{setBusy('');}
  }
  return <section className="glass-card p-6 space-y-4">
    <div><h2 className="font-display text-2xl font-bold flex items-center gap-2"><ClipboardList size={23}/> Donation collection requests</h2><p className="text-sm text-gray-500 mt-1">Coordinate in-kind donations separately from monetary payments. Confirm collection only after the receiving team verifies it.</p></div>
    {error&&<p className="text-red-500 text-sm" role="alert">{error}</p>}{notice&&<p className="text-green-600 text-sm" role="status">{notice}</p>}
    {requests.length===0?<p className="text-gray-500 text-sm">No blood, food or clothing collection requests yet.</p>:requests.map(d=>{
      const status=d.fulfillmentStatus||'pending';
      return <article className="border border-gray-200 dark:border-gray-700 p-4 rounded-xl space-y-3" key={d.id}>
        <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{d.type} request · {d.name}</h3><p className="text-xs text-gray-500">{d.receiptId}</p><p className="text-sm text-gray-500">{d.donorEmail} · {d.phone}</p><p className="text-sm text-gray-500">{d.address}</p></div><span className="text-xs bg-gray-100 dark:bg-gray-800 rounded-full px-3 py-1 h-fit">{fulfillmentLabel(status)}</span></div>
        {d.requestDetails&&<p className="text-sm whitespace-pre-wrap break-words">{d.requestDetails}</p>}
        {d.scheduledFor&&<p className="text-sm">Appointment: {formatEventDate(d.scheduledFor)} IST</p>}
        {d.type==='Blood'&&<p className="text-xs text-gray-500">Coordinate with an authorized blood collection service; this request is not medical eligibility or confirmation of blood donation.</p>}
        {['pending','scheduled'].includes(status)&&<div className="flex flex-wrap gap-2 items-end"><div><label htmlFor={'schedule-'+d.id} className="block text-xs font-medium mb-1">Appointment (IST)</label><input id={'schedule-'+d.id} type="datetime-local" className="input-field" value={dates[d.id]||''} onChange={e=>setDates(prev=>({...prev,[d.id]:e.target.value}))}/></div><button disabled={!!busy} className="btn-secondary text-sm" onClick={()=>transition(d,'scheduled')}>{status==='scheduled'?'Reschedule':'Schedule'}</button><button disabled={!!busy} className="btn-ghost text-sm" onClick={()=>transition(d,'cancelled')}>Cancel</button></div>}
        {status==='scheduled'&&<button disabled={!!busy} className="btn-primary text-sm" onClick={()=>transition(d,'collected')}>Confirm collection</button>}
        {status==='collected'&&<button disabled={!!busy} className="btn-primary text-sm" onClick={()=>transition(d,'completed')}>Mark completed</button>}
      </article>;
    })}
  </section>;
}
