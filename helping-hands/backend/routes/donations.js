const express = require('express');
const { Donation, Contact } = require('../models/records');
const { donationType, donorDetails, receipt } = require('../services/paymentIntegrity');
const { authenticated, adminOnly } = require('./auth');
const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const fail=(res,status,message)=>res.status(status).json({success:false,message});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const idOk=x=>typeof x==='string'&&/^[a-f0-9]{24}$/i.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))?new Date(x):null;
const requestInfo=row=>row.status==='requested'?{fulfillmentStatus:row.fulfillmentStatus||'pending',scheduledFor:row.scheduledFor,fulfillmentUpdatedAt:row.fulfillmentUpdatedAt,requestDetails:row.requestDetails}:{};
const viewAdmin=row=>({...receipt(row),id:String(row._id),status:!row.gatewayMode&&row.status!=='requested'?'legacy_unreconciled':row.status,donorEmail:row.donorEmail,phone:row.phone,address:row.address,...requestInfo(row)});

// Account-linked in-kind requests are not monetary donations and never create a paid record.
// A stable request ID lets a donor retry safely even if the response was lost.
const createRequest = wrap(async (req, res) => {
  const body = req.body || {};
  const type = donationType(body.type);
  const donor = donorDetails({...body,donorName:req.account.name,donorEmail:req.account.email});
  const details=typeof body.requestDetails==='string'?body.requestDetails.trim():'';
  if (!['Blood','Food','Clothes'].includes(type)||!donor||body.paymentId||body.amount!==0||!uuid(body.requestId)||!details||details.length>800)
    return fail(res,400,'Submit a valid blood, food or clothes collection request. Monetary donations use checkout.');
  if(!donor.phone||!donor.address)return fail(res,400,'Phone and city/area are required for coordination.');
  const match=row=>String(row.donorAccountId)===String(req.account._id)&&row.type===type&&row.requestDetails===details&&row.phone===donor.phone&&row.address===donor.address&&row.status==='requested';
  const existing=await Donation.findOne({collectionRequestId:body.requestId});
  if(existing)return match(existing)?res.json({success:true,...receipt(existing),...requestInfo(existing)}):fail(res,409,'Request identifier conflict. Please start a new request.');
  try{
    const row=await Donation.create({...donor,donorAccountId:req.account._id,collectionRequestId:body.requestId,requestDetails:details,type,amount:0,amountPaise:0,status:'requested',fulfillmentStatus:'pending'});
    res.status(201).json({success:true,...receipt(row),...requestInfo(row)});
  }catch(error){
    if(error.code!==11000)throw error;
    const row=await Donation.findOne({collectionRequestId:body.requestId});
    if(!row||!match(row))return fail(res,409,'Request identifier conflict.');
    res.json({success:true,...receipt(row),...requestInfo(row)});
  }
});
router.post('/record', authenticated, createRequest);
router.post('/', authenticated, createRequest);
router.get('/', authenticated, adminOnly, wrap(async (req, res) => {
  res.set('Cache-Control','no-store');
  const data=await Donation.find({status:{$in:['paid','test_paid','requested','pending','failed','cancelled','order_failed']}}).sort({createdAt:-1}).limit(100).lean();
  res.json({success:true,count:data.length,data:data.map(viewAdmin)});
}));
router.get('/messages', authenticated, adminOnly, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await Contact.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, data });
}));
router.patch('/:id/fulfillment',authenticated,adminOnly,wrap(async(req,res)=>{
  const {status}=req.body||{};
  if(!idOk(req.params.id)||!['scheduled','collected','completed','cancelled'].includes(status))return fail(res,400,'Invalid collection status.');
  const allowed={scheduled:['pending','scheduled'],collected:['scheduled'],completed:['collected'],cancelled:['pending','scheduled']}[status];
  const filter={_id:req.params.id,status:'requested',amount:0,amountPaise:0,type:{$in:['Blood','Food','Clothes']},gatewayMode:{$exists:false}};
  filter.$or=[{fulfillmentStatus:{$in:allowed}},...(allowed.includes('pending')?[{fulfillmentStatus:{$exists:false}}]:[])];
  const update={fulfillmentStatus:status,fulfillmentUpdatedAt:new Date(),fulfillmentUpdatedBy:req.account._id};
  if(status==='scheduled'){
    const scheduledFor=date(req.body.scheduledFor);
    if(!scheduledFor||scheduledFor<=new Date())return fail(res,400,'Select a future collection appointment.');
    update.scheduledFor=scheduledFor;
  }
  const row=await Donation.findOneAndUpdate(filter,{$set:update},{new:true,runValidators:true});
  if(!row)return fail(res,409,'Collection request is unavailable or that transition is not allowed.');
  res.json({success:true,donation:viewAdmin(row)});
}));
module.exports=router;
