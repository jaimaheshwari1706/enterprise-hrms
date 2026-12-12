const {
  facilityInvoiceGenerate, gradeScaleCreate, reportCardGenerate, reportCardQuery,
} = require('../../src/validations/education.validation');

const id = '507f1f77bcf86cd799439011';
const bands = [
  { grade: 'F', minPercentage: 0, maxPercentage: 39.99, gradePoint: 0 },
  { grade: 'D', minPercentage: 40, maxPercentage: 49.99, gradePoint: 4 },
  { grade: 'C', minPercentage: 50, maxPercentage: 59.99, gradePoint: 5 },
  { grade: 'B', minPercentage: 60, maxPercentage: 69.99, gradePoint: 6 },
  { grade: 'B+', minPercentage: 70, maxPercentage: 79.99, gradePoint: 7 },
  { grade: 'A', minPercentage: 80, maxPercentage: 89.99, gradePoint: 8 },
  { grade: 'A+', minPercentage: 90, maxPercentage: 100, gradePoint: 10 },
];

describe('education finance and report validation', () => {
  it('accepts a valid monthly facility billing request', () => {
    expect(facilityInvoiceGenerate.safeParse({ academicYear: id, month: '2026-11', dueDate: '2026-11-30' }).success).toBe(true);
  });
  it('rejects an invalid billing month', () => {
    expect(facilityInvoiceGenerate.safeParse({ academicYear: id, month: '2026-13', dueDate: '2026-11-30' }).success).toBe(false);
  });
  it('accepts a full grading scale', () => {
    expect(gradeScaleCreate.safeParse({ name: 'Standard', code: 'STD', isDefault: true, bands }).success).toBe(true);
  });
  it('rejects malformed grade bands', () => {
    expect(gradeScaleCreate.safeParse({ name: 'Standard', code: 'STD', bands: [{ grade: 'A', minPercentage: 0, maxPercentage: 100, gradePoint: 11 }] }).success).toBe(false);
  });
  it('accepts report card generation and list filters', () => {
    expect(reportCardGenerate.safeParse({ student: id, academicYear: id }).success).toBe(true);
    expect(reportCardQuery.safeParse({ student: id, academicYear: id }).success).toBe(true);
  });
});
