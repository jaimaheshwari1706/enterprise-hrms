import api from './axiosInstance';
const base='/education';
export const educationFinanceApi={
  checkout:(invoiceId)=>api.post(`${base}/fees/invoices/${invoiceId}/checkout`,{}),
  generateFacilityInvoices:(payload)=>api.post(`${base}/fees/generate-facility-invoices`,payload),
  gradeScales:()=>api.get(`${base}/reports/grade-scales`),
  createGradeScale:(payload)=>api.post(`${base}/reports/grade-scales`,payload),
  generateReportCard:(payload)=>api.post(`${base}/reports/generate`,payload),
  publishReportCard:(id)=>api.patch(`${base}/reports/cards/${id}/publish`,{}),
  reportCards:(params={})=>api.get(`${base}/reports/cards`,{params}),
  invoices:()=>api.get(`${base}/fees/invoices`),
};
