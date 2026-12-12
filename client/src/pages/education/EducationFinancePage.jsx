import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { CreditCard, FileText, GraduationCap, RefreshCw, Wallet } from 'lucide-react';
import { educationFinanceApi as api } from '../../api/educationFinanceApi';
import { educationApi } from '../../api/educationApi';
import { Card, PageHeader } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

const ADMINS=['SUPER_ADMIN','INSTITUTION_ADMIN','PRINCIPAL'];
const input='w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const label='mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';
const defaultBands=[
 {grade:'F',minPercentage:0,maxPercentage:39.99,gradePoint:0},
 {grade:'D',minPercentage:40,maxPercentage:49.99,gradePoint:4},
 {grade:'C',minPercentage:50,maxPercentage:59.99,gradePoint:5},
 {grade:'B',minPercentage:60,maxPercentage:69.99,gradePoint:6},
 {grade:'B+',minPercentage:70,maxPercentage:79.99,gradePoint:7},
 {grade:'A',minPercentage:80,maxPercentage:89.99,gradePoint:8},
 {grade:'A+',minPercentage:90,maxPercentage:100,gradePoint:10},
];
function Field({title,children}){return <label className="block"><span className={label}>{title}</span>{children}</label>}
function money(v){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v||0))}
function person(s){return [s?.firstName,s?.lastName].filter(Boolean).join(' ')||s?.admissionNo||'Student'}
async function loadRazorpayScript(){
 if(window.Razorpay)return true;
 return new Promise((resolve)=>{const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.onload=()=>resolve(true);script.onerror=()=>resolve(false);document.body.appendChild(script);});
}
export default function EducationFinancePage(){
 const user=useSelector(s=>s.auth.user);const role=user?.role;const admin=ADMINS.includes(role);const canManage=admin;const isParent=role==='PARENT';const {showToast}=useToast();
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const [invoices,setInvoices]=useState([]);const [cards,setCards]=useState([]);const [scales,setScales]=useState([]);const [students,setStudents]=useState([]);const [years,setYears]=useState([]);
 const [billing,setBilling]=useState({academicYear:'',month:new Date().toISOString().slice(0,7),dueDate:new Date(Date.now()+14*86400000).toISOString().slice(0,10)});
 const [scaleForm,setScaleForm]=useState({name:'Standard 10-point grading',code:'STD-10',isDefault:true,bands:JSON.stringify(defaultBands,null,2)});
 const [reportForm,setReportForm]=useState({student:'',academicYear:''});
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const [inv,rep]=await Promise.all([(['PARENT','STUDENT',...ADMINS].includes(role)?api.invoices():Promise.resolve({data:{data:[]}})),api.reportCards()]);
   setInvoices(inv.data.data||[]);setCards(rep.data.data||[]);
   if(canManage){
    const [sc,st,yr]=await Promise.all([api.gradeScales(),educationApi.list('/students',{limit:300}),educationApi.list('/academic-years',{limit:100})]);
    const scaleRows=sc.data.data||[];const studentRows=st.data.data||[];const yearRows=yr.data.data||[];
    setScales(scaleRows);setStudents(studentRows);setYears(yearRows);
    const current=yearRows.find(x=>x.status==='CURRENT')||yearRows[0];
    setBilling(f=>({...f,academicYear:f.academicYear||current?._id||''}));
    setReportForm(f=>({...f,student:f.student||studentRows[0]?._id||'',academicYear:f.academicYear||current?._id||''}));
   }
  }catch(e){setError(getApiErrorMessage(e,'Unable to load finance and reports.'));}
  finally{setLoading(false);}
 },[canManage,role]);
 useEffect(()=>{load();},[load]);
 const run=async(fn,msg)=>{setBusy(true);try{await fn();showToast(msg,'success');await load();}catch(e){showToast(getApiErrorMessage(e,'Action failed.'),'error');}finally{setBusy(false);}};
 const pay=async(invoice)=>{
  setBusy(true);
  try{
   const scriptReady=await loadRazorpayScript();if(!scriptReady)throw new Error('Unable to load Razorpay Checkout. Check your network and retry.');
   const response=await api.checkout(invoice._id);const order=response.data.data;
   const checkout=new window.Razorpay({
    key:order.keyId,amount:order.amount,currency:order.currency,name:'Institution Fee Payment',
    description:`Fee invoice ${order.invoiceNumber}`,order_id:order.orderId,
    notes:{invoiceId:order.invoiceId},
    handler:()=>{showToast('Payment submitted. The invoice will update after the server verifies the payment webhook.','info');load();},
    modal:{ondismiss:()=>showToast('Checkout closed. No payment confirmation was recorded by this screen.','info')},
    theme:{color:'#2563eb'},
   });
   checkout.on('payment.failed',(event)=>showToast(event?.error?.description||'Payment failed. Please retry.','error'));
   checkout.open();
  }catch(e){showToast(getApiErrorMessage(e,'Unable to start checkout.'),'error');}
  finally{setBusy(false);}
 };
 const generateBilling=e=>{e.preventDefault();run(()=>api.generateFacilityInvoices(billing),'Facility invoices generated. Existing invoices were skipped.');};
 const saveScale=e=>{e.preventDefault();let bands;try{bands=JSON.parse(scaleForm.bands);}catch{showToast('Grade bands must be valid JSON.','error');return;}run(()=>api.createGradeScale({...scaleForm,bands}),'Grading scale saved.');};
 const generateCard=e=>{e.preventDefault();run(()=>api.generateReportCard(reportForm),'Report card generated as draft.');};
 const studentName=x=>person(x);
 return <div className="space-y-6">
  <PageHeader title="Finance & academic reports" description="Online fee payments, facility billing, grading scales and report cards." actions={<button onClick={load} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw size={15}/> Refresh</button>}/>
  {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
  {loading?<Card><div className="p-6 text-sm text-slate-500">Loading finance and reports…</div></Card>:<>
   {admin&&<Card><form onSubmit={generateBilling} className="grid gap-3 p-4 md:grid-cols-4">
    <div className="md:col-span-4 flex items-center gap-2 font-semibold"><Wallet size={18}/> Generate monthly facility invoices</div>
    <Field title="Academic year"><select className={input} required value={billing.academicYear} onChange={e=>setBilling({...billing,academicYear:e.target.value})}>{years.map(x=><option key={x._id} value={x._id}>{x.name}</option>)}</select></Field>
    <Field title="Billing month"><input type="month" required className={input} value={billing.month} onChange={e=>setBilling({...billing,month:e.target.value})}/></Field>
    <Field title="Due date"><input type="date" required className={input} value={billing.dueDate} onChange={e=>setBilling({...billing,dueDate:e.target.value})}/></Field>
    <div className="flex items-end"><button disabled={busy} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Generate invoices</button></div>
    <p className="text-xs text-slate-500 md:col-span-4">Uses active transport and hostel assignments for the selected month. Existing invoice numbers are skipped to make repeated runs idempotent.</p>
   </form></Card>}
   {canManage&&<div className="grid gap-4 xl:grid-cols-2">
    <Card><form onSubmit={saveScale} className="space-y-3 p-4">
     <h3 className="flex items-center gap-2 font-semibold"><GraduationCap size={18}/> Configure grading scale</h3>
     <Field title="Scale name"><input className={input} required value={scaleForm.name} onChange={e=>setScaleForm({...scaleForm,name:e.target.value})}/></Field>
     <Field title="Scale code"><input className={input} required value={scaleForm.code} onChange={e=>setScaleForm({...scaleForm,code:e.target.value})}/></Field>
     <Field title="Grade bands (JSON)"><textarea rows={9} className={`${input} font-mono text-xs`} value={scaleForm.bands} onChange={e=>setScaleForm({...scaleForm,bands:e.target.value})}/></Field>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scaleForm.isDefault} onChange={e=>setScaleForm({...scaleForm,isDefault:e.target.checked})}/> Set as default scale</label>
     <button disabled={busy} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save grading scale</button>
     <p className="text-xs text-slate-500">The bands must cover 0–100 without overlaps or gaps. Confirm the grade policy with the institution before setting a default.</p>
    </form></Card>
    <Card><form onSubmit={generateCard} className="space-y-3 p-4">
     <h3 className="flex items-center gap-2 font-semibold"><FileText size={18}/> Generate student report card</h3>
     <Field title="Student"><select required className={input} value={reportForm.student} onChange={e=>setReportForm({...reportForm,student:e.target.value})}>{students.map(x=><option key={x._id} value={x._id}>{studentName(x)} · {x.admissionNo}</option>)}</select></Field>
     <Field title="Academic year"><select required className={input} value={reportForm.academicYear} onChange={e=>setReportForm({...reportForm,academicYear:e.target.value})}>{years.map(x=><option key={x._id} value={x._id}>{x.name}</option>)}</select></Field>
     <p className="text-xs text-slate-500">Only published exam results are included. GPA is the simple average of configured subject grade points; CGPA is the unweighted average of published annual GPAs; the report remains a draft until an authorized reviewer publishes it.</p>
     <button disabled={busy||!scales.length} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Generate draft report</button>
     {!scales.length&&<p className="text-xs text-amber-700">Create a grading scale first.</p>}
    </form></Card>
   </div>}
   <Card><div className="p-4"><h3 className="mb-3 flex items-center gap-2 font-semibold"><CreditCard size={18}/> Fee invoices</h3>
    {invoices.length?<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-2">Invoice</th><th>Student</th><th>Total</th><th>Balance</th><th>Status</th><th>Due</th><th/></tr></thead><tbody>{invoices.map(x=><tr key={x._id} className="border-b last:border-0"><td className="py-3 font-medium">{x.invoiceNumber}</td><td>{studentName(x.student)}</td><td>{money(x.totalAmount)}</td><td>{money(x.totalAmount-x.paidAmount)}</td><td>{x.status}</td><td>{new Date(x.dueDate).toLocaleDateString()}</td><td>{['PARENT','STUDENT'].includes(role)&&!['PAID','VOID'].includes(x.status)&&<button disabled={busy} onClick={()=>pay(x)} className="rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">Pay online</button>}</td></tr>)}</tbody></table></div>:<p className="text-sm text-slate-500">No fee invoices available.</p>}
   </div></Card>
   <Card><div className="p-4"><h3 className="mb-3 flex items-center gap-2 font-semibold"><FileText size={18}/> Report cards</h3>
    {cards.length?<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-2">Student</th><th>Academic year</th><th>Percentage</th><th>GPA</th><th>CGPA</th><th>Grade</th><th>Status</th><th/></tr></thead><tbody>{cards.map(x=><tr key={x._id} className="border-b last:border-0"><td className="py-3">{studentName(x.student)}</td><td>{x.academicYear?.name}</td><td>{x.percentage}%</td><td>{Number(x.gpa||0).toFixed(2)}</td><td>{Number(x.cgpa||0).toFixed(2)}</td><td>{x.overallGrade}</td><td>{x.status}</td><td>{canManage&&x.status==='DRAFT'&&<button disabled={busy} onClick={()=>run(()=>api.publishReportCard(x._id),'Report card published.')} className="rounded-lg border px-3 py-1.5 text-xs">Publish</button>}</td></tr>)}</tbody></table></div>:<p className="text-sm text-slate-500">No report cards available yet.</p>}
   </div></Card>
  </>}
 </div>;
}
