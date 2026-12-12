# Phase 6 — Parent Portal, Fee Ledger & Examinations

Phase 6 extends the Phase 5 Academic Operations layer. It adds controlled parent-to-student access, fee invoices and offline payment recording, examination scheduling/status, marks entry, and published result visibility. It does not modify the separate HRMS employee attendance/payroll flows or the Phase 4 QR session lifecycle.

## 1. Included scope

### Parent / guardian access

- Institution administrators can link a parent login to a student only when the student's saved `guardian.email` matches an existing active global `User.email`.
- If that login has no membership in the institution, an active `PARENT` tenant membership is created with source `ADMIN`.
- An existing non-parent or inactive membership is never silently changed or reactivated.
- Parent-to-student access is stored in `GuardianStudentLink`, with active/revoked status and audit events.
- Parents can view only linked children, fee invoices/payments for those children, published exams/results for their active enrollment cohorts, and a performance summary for a linked child.
- Revoking the guardian link immediately removes the parent’s student-scoped access on subsequent API requests.

**Important:** this phase does not create parent accounts, issue passwords, send invitations, or perform email OTP verification. The parent login must already exist through the institution’s approved account onboarding process.

### Fee ledger

- Institution administrators and principals can create student fee invoices.
- Each invoice has a unique invoice number, academic year, campus, line items, total, due date, paid amount and status (`UNPAID`, `PARTIAL`, `PAID`, `VOID`).
- Invoice totals are calculated by the server from line items; the client cannot set the total or paid amount.
- Institution administrators can record offline payments with method (`CASH`, `BANK_TRANSFER`, `UPI`, `CHEQUE`, `CARD`, `OTHER`), reference and receipt date.
- Payment amount cannot exceed the outstanding balance.
- Invoice balance/status updates are serialized using the existing tenant lock.
- Parents and linked students can read their own visible invoices and payment history.

**Important:** this is a ledger, not an online payment gateway. No Razorpay/Stripe/UPI intent integration, refund, reversal, receipt PDF, late-fee policy, concession, scholarship, installment schedule, or accounting export is included. Recorded payments are not deleted or edited through the API.

### Examinations and results

- School exams require class + section; College exams require program + semester.
- Exam subject, academic year, campus, cohort, section/program, date range and faculty assignment are validated.
- Exam lifecycle: `SCHEDULED` → `COMPLETED` → `PUBLISHED`, with `CANCELLED` as a terminal administrative status.
- Faculty can create exams only for an active assignment matching the exact subject, academic year and cohort.
- Faculty can enter marks only for exams in their active assignment scope.
- Marks cannot exceed the exam's total marks; a student must have an active enrollment in the exam cohort.
- One result per student per exam is enforced by a unique tenant-scoped index; saving an existing result updates it.
- Parents and students can view results only after the exam is `PUBLISHED`.
- HOD list, status and result access is restricted to the HOD's own College department.

**Important:** automatic grade bands, GPA/CGPA calculation, report-card PDFs, exam seating, invigilator allocation, question papers, revaluation, supplementary exams, and transcript generation are not included.

## 2. New models

| Model | Collection | Purpose |
|---|---|---|
| `GuardianStudentLink` | `guardianstudentlinks` | Parent login to student profile access mapping |
| `EducationFeeInvoice` | `educationfeeinvoices` | Student fee invoices and balances |
| `EducationFeePayment` | `educationfeepayments` | Immutable recorded payment entries |
| `EducationExam` | `educationexams` | School/College exam schedule and publication status |
| `EducationExamResult` | `educationexamresults` | Student marks, grade and remarks per exam |

All five models use the existing tenant-scoped Mongoose plugin. They are registered in `models/index.js`, added to the tenant aggregation lookup allowlist, and included in the standard tenant-data migration model list.

## 3. API endpoints

All endpoints are under `/api/education` and require the existing Education `ACADEMIC_MANAGEMENT` entitlement.

### Parent access

- `POST /students/:studentId/guardian-link` — administrator links the existing guardian login using the saved guardian email.
- `DELETE /guardian-links/:id` — administrator revokes the link.
- `GET /parent/children` — parent lists linked children.
- `GET /parent/children/:studentId/performance` — parent performance summary. This endpoint additionally requires the Education `ATTENDANCE` entitlement because it includes attendance percentage.

### Fees

- `GET /fees/invoices?student=&academicYear=` — administrator may filter; parent/student results are automatically scoped to their linked profile(s).
- `POST /fees/invoices` — administrator creates an invoice.

Example:

```json
{
  "invoiceNumber": "FEE-2026-0001",
  "student": "<student-id>",
  "academicYear": "<academic-year-id>",
  "campus": "<campus-id>",
  "lines": [
    { "title": "Tuition fee", "amount": 25000 },
    { "title": "Library fee", "amount": 1000 }
  ],
  "dueDate": "2026-12-15",
  "notes": "Term 1"
}
```

- `GET /fees/payments?invoice=` — administrator may filter; parent/student results are automatically scoped.
- `POST /fees/invoices/:id/payments` — administrator records an offline payment.

Example:

```json
{
  "amount": 5000,
  "method": "UPI",
  "reference": "UPI-REF-12345",
  "notes": "First installment"
}
```

### Examinations

- `GET /exams?academicYear=` — authorized administrators, HODs, faculty, students and parents list exams in their allowed scope.
- `POST /exams` — administrator, HOD or assigned faculty creates an exam.
- `PATCH /exams/:id/status` — administrator/HOD completes, publishes or cancels an exam.
- `GET /exams/:id/students` — staff can list active students enrolled in the exam cohort for marks entry.
- `GET /exams/:id/results` — staff can view authorized results; parents/students see only their own result after publication.
- `PUT /exams/:id/results` — administrator, HOD or assigned faculty upserts a result.

School exam create body uses `schoolClass` and `section`; College exam create body uses `program` and `semester`.

## 4. Frontend

New page: `/education/services` — **Parent, fees & exams**.

- Parent: select a linked child, view attendance percentage (when Attendance entitlement is enabled), published results, fee invoices and balances.
- Student: view own fee invoices/payments and published examinations/results.
- Institution administrator: create invoices, record offline payments, and link an existing parent login.
- Administrator/HOD/faculty: create exams, move them to completed/published states, and enter marks for completed exams.
- The page is exposed through the Education sidebar and dashboard quick links for supported roles.

## 5. Migration and rollout

No new environment variable or package dependency is required.

From `server/`:

```bash
npm ci
npm run migrate:tenant-data
# Review dry-run output and take a verified backup.
npm run migrate:tenant-data:execute
npm run migrate:tenant-data:verify-strict
```

Run the migration against a staging database first. Keep `SINGLE_TENANT_MODE` enabled and retain all Phase 1B deployment/release gates. New collections are included in the same tenant-data migration; do not manually assign `tenantId` from a client request.

Run tests/builds in an environment with dependencies installed:

```bash
cd server && npm test && npm run lint
cd ../client && npm test && npm run build
```

## 6. Verification status in the delivered workspace

Performed:

- `node --check` across backend source and test JavaScript files.
- TypeScript `transpileModule` syntax parsing across all frontend `.js`/`.jsx` files.
- Relative import resolution checks across server source/tests and client source.
- Cross-check that all five new models are registered, tenant-scoped, and included in the migration model list.
- Added unit tests for guardian-link uniqueness, invoice line/total validation, exam cohort and passing-mark validation, payment amount validation, and result uniqueness.
- ZIP integrity check.

Not run in this workspace:

- Jest tests, ESLint/Oxlint, Vite production build, or MongoDB integration execution because the extracted workspace has no installed `node_modules` or running MongoDB service. Those remain staging release gates; static syntax checks do not prove runtime behavior.

## 7. Not included

Parent account invitation/registration, email/OTP verification, online payment gateway, refunds/reversals, fee discounts/concessions, late fees, receipts, accounting exports, automated parent notifications, grade/GPA calculation, report-card PDFs, exam seating/invigilation, revaluation, supplementary exams, transcripts, timetable-driven exam scheduling, and transport/library/hostel remain outside Phase 6.
