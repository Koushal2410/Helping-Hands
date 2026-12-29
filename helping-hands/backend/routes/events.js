const express=require('express');
const mongoose=require('mongoose');
const {Event}=require('../models/event');
const {Assignment}=require('../models/assignment');
const {authenticated,adminOnly}=require('./auth');
const router=express.Router();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const fail=(res,status,message)=>res.status(status).json({success:false,message});
const isId=x=>typeof x==='string'&&/^[a-f0-9]{24}$/i.test(x);
const isUuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const text=(v,max)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():null;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v):null;
const same=(a,b)=>String(a)===String(b);
const state=(e,now=Date.now())=>e.status==='published'?(new Date(e.endsAt).getTime()<=now?'ended':new Date(e.startsAt).getTime()<=now?'ongoing':'upcoming'):e.status;
const view=e=>({id:String(e._id),title:e.title,description:e.description,location:e.location,category:e.category,
  startsAt:e.startsAt,endsAt:e.endsAt,capacity:e.capacity,status:state(e),registered:e.participants?.length||0,
  attended:(e.participants||[]).filter(p=>p.attendedAt).length});
const mine=(e,accountId)=>{const p=e.participants?.find(x=>same(x.accountId,accountId));return {...view(e),registeredByMe:!!p,attendedByMe:!!p?.attendedAt};};
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
// Public output never includes account IDs or attendee details.
router.get('/',wrap(async(req,res)=>{
  const rows=await Event.find().sort({startsAt:-1}).limit(100).lean();
  res.json({success:true,events:rows.map(view)});
}));
router.get('/mine',authenticated,wrap(async(req,res)=>{
  const rows=await Event.find({'participants.accountId':req.account._id}).sort({startsAt:-1}).limit(100).lean();
  res.json({success:true,events:rows.map(row=>mine(row,req.account._id))});
}));
router.get('/admin',authenticated,adminOnly,wrap(async(req,res)=>{
  const rows=await Event.find().sort({startsAt:-1}).limit(100).lean();
  res.json({success:true,events:rows.map(view)});
}));
router.get('/:id/participants',authenticated,adminOnly,wrap(async(req,res)=>{
  if(!isId(req.params.id))return fail(res,400,'Invalid event.');
  const row=await Event.findById(req.params.id).lean();
  if(!row)return fail(res,404,'Event not found.');
  const list=row.participants||[];
  const accounts=await mongoose.models.HHAccount.find({_id:{$in:list.map(p=>p.accountId)}}).select('name email').lean();
  const byId=new Map(accounts.map(a=>[String(a._id),a]));
  res.json({success:true,participants:list.map(p=>({accountId:String(p.accountId),name:byId.get(String(p.accountId))?.name||'Account unavailable',email:byId.get(String(p.accountId))?.email||'',registeredAt:p.registeredAt,attendedAt:p.attendedAt}))});
}));
router.post('/',authenticated,adminOnly,wrap(async(req,res)=>{
  const {requestId,category,capacity}=req.body||{};
  const startsAt=date(req.body?.startsAt),endsAt=date(req.body?.endsAt);
  const title=text(req.body?.title,120),description=text(req.body?.description,1500),location=text(req.body?.location,300);
  if(!isUuid(requestId)||!title||!description||!location||!['blood','food','clothes','training','fundraiser','other'].includes(category)||!Number.isInteger(capacity)||capacity<1||capacity>500||!startsAt||!endsAt||endsAt<=startsAt)return fail(res,400,'Enter valid event details, dates and capacity (1–500).');
  const data={requestId,title,description,location,category,capacity,startsAt,endsAt,createdBy:req.account._id};
  const matches=row=>same(row.createdBy,req.account._id)&&['title','description','location','category','capacity'].every(k=>row[k]===data[k])&&new Date(row.startsAt).getTime()===startsAt.getTime()&&new Date(row.endsAt).getTime()===endsAt.getTime();
  const old=await Event.findOne({requestId}).select('+createdBy');
  if(old)return matches(old)?res.json({success:true,event:view(old)}):fail(res,409,'Request identifier already used. Refresh and try again.');
  if(startsAt<=new Date())return fail(res,400,'The event start must be in the future.');
  try{
    res.status(201).json({success:true,event:view(await Event.create(data))});
  }catch(error){
    if(error.code!==11000)throw error;
    const existing=await Event.findOne({requestId}).select('+createdBy');
    if(!existing||!matches(existing))return fail(res,409,'Event request conflict.');
    res.json({success:true,event:view(existing)});
  }
}));
router.post('/:id/register',authenticated,wrap(async(req,res)=>{
  if(!isId(req.params.id))return fail(res,400,'Invalid event.');
  const now=new Date();
  // Capacity and one registration per account are checked atomically.
  const row=await Event.findOneAndUpdate({_id:req.params.id,status:'published',startsAt:{$gt:now},
    'participants.accountId':{$ne:req.account._id},$expr:{$lt:[{$size:{$ifNull:['$participants',[]]}},'$capacity']}},
    {$push:{participants:{accountId:req.account._id,registeredAt:now}}},{new:true,runValidators:true});
  if(row)return res.json({success:true,event:mine(row,req.account._id)});
  const existing=await Event.findById(req.params.id);
  if(existing?.status==='published'&&existing.startsAt>now&&existing.participants.some(p=>same(p.accountId,req.account._id)))return res.json({success:true,event:mine(existing,req.account._id)});
  return fail(res,409,'Registration is closed, the event is full, or it no longer exists.');
}));
router.delete('/:id/register',authenticated,wrap(async(req,res)=>{
  if(!isId(req.params.id))return fail(res,400,'Invalid event.');
  const row=await Event.findOneAndUpdate({_id:req.params.id,status:'published',startsAt:{$gt:new Date()},'participants.accountId':req.account._id},
    {$pull:{participants:{accountId:req.account._id}}},{new:true,runValidators:true});
  if(!row)return fail(res,409,'Registration is unavailable or the event has started.');
  res.json({success:true,event:mine(row,req.account._id)});
}));
router.patch('/:id/attendance',authenticated,adminOnly,wrap(async(req,res)=>{
  const {accountId,attended}=req.body||{};
  if(!isId(req.params.id)||!isId(accountId)||typeof attended!=='boolean')return fail(res,400,'Invalid attendance update.');
  const now=new Date();
  const update=attended?{$set:{'participants.$.attendedAt':now,'participants.$.attendanceBy':req.account._id}}:
    {$unset:{'participants.$.attendedAt':1},$set:{'participants.$.attendanceBy':req.account._id}};
  const row=await Event.findOneAndUpdate({_id:req.params.id,status:{$in:['published','completed']},startsAt:{$lte:now},'participants.accountId':accountId},
    update,{new:true,runValidators:true});
  if(!row)return fail(res,409,'Attendance can only be recorded for a registered attendee after the event starts.');
  res.json({success:true,event:view(row),attendedAt:row.participants.find(p=>same(p.accountId,accountId))?.attendedAt||null});
}));
router.patch('/:id/status',authenticated,adminOnly,wrap(async(req,res)=>{
  const {status}=req.body||{};
  if(!isId(req.params.id)||!['completed','cancelled'].includes(status))return fail(res,400,'Invalid event status.');
  const now=new Date();
  const filter={_id:req.params.id,status:'published',...(status==='completed'?{endsAt:{$lte:now}}:{})};
  let row=await Event.findOneAndUpdate(filter,{$set:{status,[status==='completed'?'completedAt':'cancelledAt']:now}},{new:true,runValidators:true});
  if(!row){row=await Event.findOne({_id:req.params.id,status});if(!row)return fail(res,409,'Event cannot be closed yet or is already closed.');}
  // Closing a cancelled event is idempotent; retry also repairs task cancellation.
  if(status==='cancelled')await Assignment.updateMany({eventId:row._id,status:{$in:['pending','accepted']}},{$set:{status:'cancelled',cancelledAt:now}});
  res.json({success:true,event:view(row)});
}));
module.exports=router;
