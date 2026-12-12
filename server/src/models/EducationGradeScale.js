const mongoose = require('mongoose');
const bandSchema = new mongoose.Schema({
  grade:{type:String,required:true,trim:true,maxlength:10},
  minPercentage:{type:Number,required:true,min:0,max:100},
  maxPercentage:{type:Number,required:true,min:0,max:100},
  gradePoint:{type:Number,required:true,min:0,max:10},
},{_id:false});
const schema = new mongoose.Schema({
  name:{type:String,required:true,trim:true,maxlength:100},
  code:{type:String,required:true,trim:true,uppercase:true,maxlength:24},
  bands:{type:[bandSchema],required:true,validate:v=>v.length>0},
  isDefault:{type:Boolean,default:false},
  status:{type:String,enum:['ACTIVE','INACTIVE'],default:'ACTIVE'},
  createdBy:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true});
schema.pre('validate',function(next){
  const sorted=[...(this.bands||[])].sort((a,b)=>a.minPercentage-b.minPercentage);
  for(let i=0;i<sorted.length;i++){
    if(sorted[i].minPercentage>sorted[i].maxPercentage){this.invalidate('bands','Grade band minimum cannot exceed maximum');break;}
    if(i && Math.abs(sorted[i].minPercentage - (sorted[i-1].maxPercentage + 0.01)) > 0.001){this.invalidate('bands','Grade bands must be contiguous in 0.01 percentage-point increments without overlap');break;}
  }
  if(sorted.length && (sorted[0].minPercentage!==0 || sorted[sorted.length-1].maxPercentage!==100)) this.invalidate('bands','Grade bands must cover the full 0–100 percentage range');
  next();
});
schema.index({tenantId:1,code:1},{unique:true,name:'education_grade_scale_code_unique'});
schema.index({tenantId:1,isDefault:1},{unique:true,partialFilterExpression:{isDefault:true,status:'ACTIVE'},name:'education_grade_scale_single_default'});
schema.plugin(require('./plugins/tenantScoped'));
module.exports=mongoose.model('EducationGradeScale',schema);
