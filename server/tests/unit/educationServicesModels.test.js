const mongoose = require('mongoose');
const {
  GuardianStudentLink, EducationFeeInvoice, EducationFeePayment, EducationExam, EducationExamResult,
} = require('../../src/models');
const oid = () => new mongoose.Types.ObjectId();
function namedIndex(Model, name) { return Model.schema.indexes().find(([, options]) => options.name === name); }

describe('Phase 6 education service schemas', () => {
  it('enforces one guardian link per parent and student', () => {
    const index = namedIndex(GuardianStudentLink, 'guardian_student_link_unique');
    expect(index[1].unique).toBe(true);
    expect(index[0]).toEqual({ tenantId: 1, parentUser: 1, student: 1 });
  });

  it('requires a positive invoice total and at least one line item', () => {
    const invoice = new EducationFeeInvoice({
      invoiceNumber: 'INV-001', student: oid(), academicYear: oid(), campus: oid(),
      lines: [], totalAmount: 0, dueDate: new Date(), createdBy: oid(),
    });
    const error = invoice.validateSync();
    expect(error.errors.lines).toBeDefined();
    expect(error.errors.totalAmount).toBeDefined();
  });

  it('requires valid school cohort fields on an exam', () => {
    const exam = new EducationExam({
      title: 'Unit Test', academicYear: oid(), campus: oid(), subject: oid(), level: 'SCHOOL',
      examDate: new Date(), totalMarks: 50, passingMarks: 60, createdBy: oid(),
    });
    const error = exam.validateSync();
    expect(error.errors.level).toBeDefined();
    expect(error.errors.passingMarks).toBeDefined();
  });

  it('enforces one result per student per exam', () => {
    const index = namedIndex(EducationExamResult, 'education_exam_student_result_unique');
    expect(index[1].unique).toBe(true);
    expect(index[0]).toEqual({ tenantId: 1, exam: 1, student: 1 });
  });

  it('stores payment method and positive amount constraints', () => {
    const payment = new EducationFeePayment({ invoice: oid(), student: oid(), amount: 0, method: 'CASH', receivedBy: oid() });
    expect(payment.validateSync().errors.amount).toBeDefined();
  });
});
