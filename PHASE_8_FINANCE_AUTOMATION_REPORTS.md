# Phase 8 — Finance Automation & Academic Reports

Phase 8 extends the Phase 7 Education facilities layer. It adds an online fee-payment integration foundation, repeatable monthly transport/hostel billing, configurable grading scales, and student report cards with GPA/CGPA summaries.

The existing HRMS payroll and employee attendance modules remain unchanged.

## 1. Online fee payment — Razorpay

### Included

- Server-side Razorpay Orders API integration using Node's built-in `fetch`; no new npm dependency is required.
- Student/parent users can initiate checkout only for an invoice visible to their linked student profile.
- Amount is calculated from the server-side invoice outstanding balance and converted to paise.
- The Razorpay `key_id` is returned for Checkout; the API secret and webhook secret never leave the server.
- Checkout orders are persisted in `EducationPaymentOrder`.
- One pending order is reused for an invoice to avoid parallel open checkout orders.
- Offline/manual payment recording is blocked while an online order is pending, preventing concurrent double collection.
- `/api/webhooks/razorpay` verifies `X-Razorpay-Signature` using HMAC-SHA256 against the exact raw request body.
- `payment.captured` is reconciled to the matching tenant invoice. Payment order state, provider payment ID, event ID, payment ledger entry, invoice paid amount and invoice status are updated idempotently.
- `payment.failed` is recorded without marking the invoice paid.
- Duplicate webhook deliveries do not credit the invoice twice.

### Configuration

Set all three values in the backend environment:

```env
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxx
RAZORPAY_KEY_SECRET=your_server_side_key_secret
RAZORPAY_WEBHOOK_SECRET=your_distinct_webhook_secret
```

Never place `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET` in the frontend environment, source control, logs or client responses.

In the Razorpay Dashboard, use Test Mode first and configure a public HTTPS webhook URL:

```text
https://YOUR_API_HOST/api/webhooks/razorpay
```

Subscribe to `payment.captured` and `payment.failed`. Configure the webhook secret to match `RAZORPAY_WEBHOOK_SECRET`. The endpoint is public by design but verifies the signed raw body before processing. The Express JSON parser preserves the original raw body for this check.

**Payment state is webhook-authoritative.** The Checkout browser callback only tells the user that checkout returned; it never marks an invoice paid. The invoice updates only after the server validates and processes a Razorpay capture webhook.

### Important payment limitations

- This is a Razorpay Orders + Checkout integration, not a subscription or recurring debit integration.
- No refund, chargeback, dispute, settlement reconciliation, partial payment, payment-link, payment cancellation, or payment gateway failover workflow is included.
- A created Razorpay Order remains reusable if the user closes Checkout; the same order is returned on retry. If the order is in a pending state, offline/manual payment recording is intentionally blocked until a provider failure or capture is received.
- The app currently uses one configured Razorpay merchant account across tenants. Per-institution merchant accounts, split settlements and platform commissions are not included.
- Live credentials must be configured by the institution/operator. No real credentials are included in this package.

## 2. Automated facility fee billing

- Admins can generate monthly invoices for students with active transport assignments and/or hostel allocations overlapping the selected month.
- Transport line items use the assigned route fee; hostel line items use the room's monthly fee.
- Both charges can be combined into one invoice per student and month.
- Students must have an active enrollment in the selected academic year.
- Invoice number is deterministic (`FAC-YYYYMM-<student ObjectId>`), so repeated generation runs skip an existing invoice instead of duplicating it.
- Month must overlap the selected academic year.
- The due date is supplied by the administrator.

This is a full-month charge when an active assignment overlaps any part of the selected month; pro-rating, tax, discount, scholarship, late fee, concessions and accounting export are not included.

## 3. Configurable grade scales and report cards

### Grade scales

- Admins create tenant-specific grade scales with grade label, minimum/maximum percentage and grade point (0–10).
- A scale must cover the complete 0–100 percentage range with contiguous 0.01 percentage-point bands and no overlap.
- An institution can select one active default scale.
- Report card generation uses the selected scale or the active default scale.

The included UI starts with an editable example scale. It is not an institutional grading recommendation; the institution must confirm and configure its official policy.

### Report cards

- Generate a draft report card for a student and academic year using only published exam results.
- Exam marks are aggregated per subject using total marks as the weighting basis.
- Subject percentage maps to the configured grade and grade point.
- Annual GPA is the simple average of subject grade points (equal subject weighting).
- CGPA is the unweighted average of the current annual GPA and other published annual report-card GPAs for that student.
- Authorized institution admins/HODs publish report cards. Students and linked parents can view only published report cards.
- HOD access is restricted to the HOD's College department. Student and parent access is scoped to their own profile/active guardian links.

**GPA/CGPA policy note:** GPA/CGPA formulas vary by institution. This phase uses equal subject weighting for GPA and an unweighted average across published annual GPAs for CGPA. It does not model course credits, semester weighting, grade-point normalization rules, failed-subject carry-forward, or institution-specific CGPA rules. Confirm the policy before publishing official transcripts.

## 4. New models

| Model | Collection | Purpose |
|---|---|---|
| `EducationPaymentOrder` | `educationpaymentorders` | Tenant-scoped Razorpay order and webhook reconciliation state |
| `EducationGradeScale` | `educationgradescales` | Institution-defined percentage-to-grade/point bands |
| `EducationReportCard` | `educationreportcards` | Generated student annual results snapshot, GPA and CGPA |

All three models use the tenant-scoped Mongoose plugin, are registered in `models/index.js`, added to the tenant lookup allowlist and included in tenant-data migration.

`EducationFeePayment` now accepts `RAZORPAY` as a payment method and allows `receivedBy=null` for a verified provider webhook payment. Existing manual payment methods remain unchanged.

## 5. API endpoints

All protected endpoints are under `/api/education` and require the existing Education `ACADEMIC_MANAGEMENT` entitlement.

### Online payments

- `POST /fees/invoices/:id/checkout` — linked student/parent creates or reuses a Razorpay order for the outstanding invoice balance.
- `POST /api/webhooks/razorpay` — public provider webhook; HMAC signature is mandatory and verified.

### Facility billing

- `POST /fees/generate-facility-invoices` — institution admin generates monthly transport/hostel invoices.

Request:

```json
{
  "academicYear": "<academic-year-id>",
  "month": "2026-11",
  "dueDate": "2026-11-30"
}
```

### Grade scales and report cards

- `GET /reports/grade-scales` — admin/HOD lists active scales.
- `POST /reports/grade-scales` — institution admin creates a scale.
- `POST /reports/generate` — admin/HOD generates a draft report card.
- `PATCH /reports/cards/:id/publish` — admin/HOD publishes a report card.
- `GET /reports/cards?student=&academicYear=` — admins/HOD list scoped cards; students/parents see only their own published cards.

## 6. Frontend

New page: `/education/finance` — **Finance & academic reports**.

- Parent/student: see visible fee invoices, initiate Razorpay Checkout when configured, and view published report cards.
- Institution admin: generate monthly facility invoices, configure grading scales, generate draft report cards and publish drafts.
- HOD: view report cards limited to their College department.
- Online checkout completion message explicitly says the invoice updates only after the verified server webhook is processed.

The page is linked from the Education sidebar.

## 7. Migration and rollout

No new npm dependency is required. Configure Razorpay credentials only in the backend environment.

From `server/`:

```bash
npm ci
npm run migrate:tenant-data
# Review dry-run output and take a verified backup.
npm run migrate:tenant-data:execute
npm run migrate:tenant-data:verify-strict
```

Run the migration in staging first. Retain the Phase 1B release gates and keep `SINGLE_TENANT_MODE` enabled until the approved multi-tenant rollout process is complete.

For payment staging:

1. Configure Razorpay Test Mode credentials and a separate webhook secret.
2. Configure the public HTTPS webhook endpoint and the `payment.captured` and `payment.failed` events.
3. Create a test invoice and initiate checkout as its linked student/parent.
4. Verify that closing Checkout does not mark the invoice paid.
5. Complete a test payment and confirm the signed webhook changes the invoice exactly once.
6. Replay the same webhook and verify the invoice/payment ledger is not credited twice.
7. Send a tampered payload or wrong signature and confirm it is rejected.
8. Test a failed payment and verify the invoice remains outstanding.
9. Verify that manual payment recording is blocked while a provider order remains pending.
10. Do not enable live credentials until webhook delivery, reconciliation, duplicate-event handling and refund operations have an approved operational runbook.

Run tests/builds in an environment with dependencies installed:

```bash
cd server && npm test && npm run lint
cd ../client && npm test && npm run build
```

## 8. Verification status in delivered workspace

Performed:

- `node --check` across backend source and test JavaScript files.
- TypeScript `transpileModule` syntax parsing across all frontend `.js`/`.jsx` files.
- Relative import resolution checks across server source/tests and client source.
- Cross-check that all three new models are registered, tenant-scoped and included in migration.
- ZIP integrity check.

Not run in this workspace:

- Jest tests, ESLint/Oxlint, Vite production build, Razorpay test transaction/webhook delivery, or live MongoDB integration because the extracted workspace has no installed `node_modules`, no running MongoDB service and no Razorpay merchant credentials. These remain mandatory staging release gates; static syntax checks do not prove runtime or payment settlement behavior.

## 9. Not included

Report-card PDF export, official transcript generation, institution-specific credit-weighted CGPA, course credit management, exam retakes/revaluation, refunds, disputes/chargebacks, settlement reconciliation, automated reminder email/SMS, payment links/subscriptions, per-institution Razorpay merchant accounts, split settlements, recurring subscriptions, fee concessions/scholarships, tax/GST invoices, pro-rated facility charges, accounting exports and live payment credentials remain outside this phase.

## 10. External integration references

- Razorpay Orders API: https://razorpay.com/docs/api/orders/create/
- Razorpay webhook validation: https://razorpay.com/docs/webhooks/validate-test/
- Razorpay payment webhook events: https://razorpay.com/docs/webhooks/payments/

These references describe the provider's external contract; this package has not been tested against a live or test merchant account.
