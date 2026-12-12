const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  invoice:{type:mongoose.Schema.Types.ObjectId,ref:'EducationFeeInvoice',required:true},
  student:{type:mongoose.Schema.Types.ObjectId,ref:'Student',required:true},
  provider:{type:String,enum:['RAZORPAY'],required:true,default:'RAZORPAY'},
  providerOrderId:{type:String,required:true,trim:true},
  providerPaymentId:{type:String,trim:true,default:''},
  amountPaise:{type:Number,required:true,min:1},
  currency:{type:String,required:true,default:'INR'},
  status:{type:String,enum:['CREATED','CAPTURED','FAILED','EXPIRED'],default:'CREATED'},
  capturedAt:{type:Date,default:null},
  failureReason:{type:String,trim:true,maxlength:300,default:''},
  webhookEventIds:{type:[String],default:[]},
},{timestamps:true});
schema.index({tenantId:1,providerOrderId:1},{unique:true,name:'education_payment_order_provider_unique'});
schema.index({tenantId:1,invoice:1,status:1},{name:'education_payment_order_invoice_status'});
schema.index({tenantId:1,providerPaymentId:1},{unique:true,partialFilterExpression:{providerPaymentId:{$type:'string',$gt:''}},name:'education_payment_order_payment_unique'});
schema.plugin(require('./plugins/tenantScoped'));
module.exports=mongoose.model('EducationPaymentOrder',schema);
