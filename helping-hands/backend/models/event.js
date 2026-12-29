const mongoose = require('mongoose');
const { Schema } = mongoose;
const text = max => ({ type:String, required:true, trim:true, maxlength:max });
const participant = new Schema({
  accountId:{type:Schema.Types.ObjectId,required:true},
  registeredAt:{type:Date,required:true},
  attendedAt:Date,
  attendanceBy:{type:Schema.Types.ObjectId,select:false}
},{_id:false});
const schema = new Schema({
  requestId:{...text(36),unique:true,immutable:true},
  title:text(120), description:text(1500), location:text(300),
  category:{type:String,enum:['blood','food','clothes','training','fundraiser','other'],required:true},
  startsAt:{type:Date,required:true}, endsAt:{type:Date,required:true},
  capacity:{type:Number,required:true,min:1,max:500,validate:Number.isInteger},
  status:{type:String,enum:['published','completed','cancelled'],default:'published'},
  participants:{type:[participant],default:[],validate:v=>v.length<=500},
  createdBy:{type:Schema.Types.ObjectId,required:true,immutable:true,select:false},
  completedAt:Date,cancelledAt:Date
},{timestamps:true,collection:'hhevents'});
schema.index({status:1,startsAt:1});
schema.index({'participants.accountId':1,startsAt:-1});
const Event=mongoose.model('HHEvent',schema);
module.exports={Event,initializeEvents:()=>Event.init()};
