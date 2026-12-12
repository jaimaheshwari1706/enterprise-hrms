const mongoose = require('mongoose');
const subjectSchema = new mongoose.Schema({
  subject:{type:mongoose.Schema.Types.ObjectId,ref:'Subject',required:true},
  subjectName:{type:String,required:true,trim:true},
  examsCount:{type:Number,required:true,min:1},
  totalMarks:{type:Number,required:true,min:0},
  marksObtained:{type:Number,required:true,min:0},
  percentage:{type:Number,required:true,min:0,max:100},
  grade:{type:String,required:true,trim:true,maxlength:10},
  gradePoint:{type:Number,required:true,min:0,max:10},
},{_id:false});
const schema = new mongoose.Schema({
  student:{type:mongoose.Schema.Types.ObjectId,ref:'Student',required:true},
  academicYear:{type:mongoose.Schema.Types.ObjectId,ref:'AcademicYear',required:true},
  gradeScale:{type:mongoose.Schema.Types.ObjectId,ref:'EducationGradeScale',required:true},
  subjects:{type:[subjectSchema],default:[]},
  totalMarks:{type:Number,required:true,min:0},
  marksObtained:{type:Number,required:true,min:0},
  percentage:{type:Number,required:true,min:0,max:100},
  gpa:{type:Number,required:true,min:0,max:10},
  cgpa:{type:Number,required:true,min:0,max:10},
  overallGrade:{type:String,required:true,trim:true,maxlength:10},
  examsCount:{type:Number,required:true,min:0},
  publishedAt:{type:Date,default:null},
  status:{type:String,enum:['DRAFT','PUBLISHED'],default:'DRAFT'},
  generatedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true});
schema.index({tenantId:1,student:1,academicYear:1},{unique:true,name:'education_report_card_student_year_unique'});
schema.index({tenantId:1,academicYear:1,status:1},{name:'education_report_card_year_status'});
schema.plugin(require('./plugins/tenantScoped'));
module.exports=mongoose.model('EducationReportCard',schema);
