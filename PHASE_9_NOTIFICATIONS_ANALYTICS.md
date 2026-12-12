# Phase 9 — Notifications, Communication & Institution Analytics

Phase 9 extends the Phase 8 source package with reusable notification preferences and email delivery, automated fee and attendance reminders, event-driven parent/student notifications, and an institution-level education analytics dashboard. It does not change the HRMS employee attendance/payroll calculations or the Education QR attendance lifecycle.

## 1. Notification and communication centre

### In-app notifications

- Extends the existing notification feed with Education, Fees, Attendance, Exam and Facility categories.
- Existing Leave, Employee, Payroll and General categories remain supported. Transport assignment, library issue/return and hostel allocation events now use the FACILITY category and notify both linked parent and student login accounts.
- Notifications can be filtered by category; mark-as-read, mark-all-read, user ownership and tenant scoping remain in place.
- Notification events support an optional tenant/user-scoped `dedupeKey`, enforced by a unique partial index so scheduled retries do not create duplicate feed records.
- The header notification bell shows the new categories with matching icons.

### Preferences

- New page: `/notification-preferences`.
- Users can opt into email delivery, select which notification categories may be emailed, turn fee reminders and low-attendance alerts on/off, and set their own attendance alert threshold (40–95% in the UI, 1–100% at the API/model boundary).
- Preferences are stored per tenant and user in `NotificationPreference`.
- In-app notification records remain enabled; the page controls email delivery and Education reminder behavior, not the in-app feed.

### Email delivery

- Uses the existing SMTP/Nodemailer service and the existing backend SMTP configuration; no new email provider or npm package is added.
- Email is opt-in (`emailEnabled=false` by default) and category-filtered (`emailTypes`). Existing HRMS leave and payroll event emails now use this same preference-aware notification path, avoiding duplicate sends and applying the user's selected categories consistently.
- Event-driven notices are sent when an invoice is generated, a manual or verified Razorpay payment is recorded, exam results are published (only students with a result row), a report card is published, or a transport/library/hostel action affects a student.
- Email delivery status is tracked on the notification (`PENDING`, `SENDING`, `SENT`, `FAILED`, `SKIPPED`).
- The service atomically claims pending emails before sending to avoid duplicate sends from concurrent routine calls.
- If SMTP is not configured, the in-app notification is still saved and email status becomes `SKIPPED`.
- If SMTP throws an error, email status becomes `FAILED`; that failed delivery is visible in the database for operational review.
- Email markup escapes notification text and creates a portal URL from the configured `CLIENT_URL` and internal notification link.

**Delivery semantics:** in-app notification records are deduplicated. SMTP delivery is at-least-once across a process crash in the narrow case where the SMTP server accepted the email but the service stopped before saving `SENT`. The tenant worker recovers stale `SENDING` attempts after 15 minutes and drains up to 100 pending email notifications per tenant sweep. Email failures are recorded as `FAILED` and are not automatically retried without a later explicit retry path or a fresh event.

## 2. Automated fee and attendance reminders

A background worker starts after the API has connected to MongoDB. It runs once after a 90-second startup delay and then every six hours.

### Fee reminders

- Finds `UNPAID` and `PARTIAL` Education invoices due within the next three days or overdue by no more than 365 days.
- Sends in-app reminders to the active student login and active linked parent logins.
- Due-date reminders are deduplicated by invoice and due date.
- Overdue reminders are deduplicated per invoice and ISO week.
- Honors each recipient's `feeRemindersEnabled` preference.
- Does not make payment collection or invoice status changes.

### Low-attendance alerts

- Uses records from published Education attendance sessions in the last 30 days.
- Excludes `EXCUSED` and `MEDICAL` records from the denominator.
- Counts `PRESENT`, `LATE` and `ON_DUTY` as attended.
- Compares the percentage with each recipient's configured threshold; default is 75%.
- Sends in-app alerts to the active student login and active linked parent logins.
- Deduplicates by student and ISO week.
- Honors each recipient's `attendanceAlertsEnabled` preference.

### Worker safety

- Processes active tenants to drain pending email notifications; the fee and attendance reminder jobs run only for SCHOOL/COLLEGE tenants with the EDUCATION product.
- Enters tenant context before querying or writing tenant-scoped models.
- Uses `EducationReminderRun` as a per-tenant distributed lease, so simultaneous API replicas do not run the same tenant sweep together.
- Refreshes the lease every five minutes while a tenant sweep is active; the lock expires after 20 minutes without a heartbeat.
- Processes up to 1,000 due invoices and 2,500 attendance-student aggregates per tenant sweep. The per-tenant lease persists each cursor and continues from it on the next six-hour sweep, so larger tenants are processed in bounded batches rather than repeatedly selecting only the first page. Dedupe keys make a repeated batch safe after an interrupted run.
- The scheduler also drains pending email notifications for active HRMS and Education tenants after recovering stale sends. The scheduler uses Node timers and MongoDB. There is no separate Redis/BullMQ dependency or SMS daemon.

## 3. Institution analytics dashboard

New page: `/education/analytics`, visible to `SUPER_ADMIN`, `INSTITUTION_ADMIN` and `PRINCIPAL` roles.

### Metrics shown

- Active students, active faculty, current academic-year enrollments and published examinations.
- Attendance percentage based on published sessions in the recent 14-day window.
- Fee billed, collected, outstanding and collection percentage for the selected academic year (or all years when no year is selected).
- Payment trend for the last six months.
- Enrollment distribution by SCHOOL/COLLEGE level.
- Attendance trend by published session in the recent 14-day window. Each data point represents a session, not an institution-wide daily rollup.
- Facility utilization: active transport routes/assignments, library titles/copies/available copies/issued loans, and hostel room capacity/occupied/available beds.

The page loads data from `GET /api/education/analytics?academicYear=<id>`. The academic-year query parameter is optional; without it, the current academic year is selected when one exists.

## 4. New models and schema updates

| Model | Collection | Purpose |
|---|---|---|
| `NotificationPreference` | `notificationpreferences` | Per-tenant user email and Education alert preferences |
| `EducationReminderRun` | `educationreminderruns` | Per-tenant distributed reminder-worker lease and last completion time |

Both models use the tenant-scoped Mongoose plugin, are registered in `models/index.js`, included in the tenant lookup allowlist and included in tenant-data migration.

`Notification` now supports the additional categories, per-user event deduplication keys and email delivery status fields. The Notification collection was already part of the tenant-data migration model list; the Phase 9 migration adds/validates its new indexes.

## 5. API endpoints

### Notifications

- `GET /api/notifications?page=&limit=&unreadOnly=&type=` — existing authenticated feed, now available to both HRMS and Education tenant members.
- `PATCH /api/notifications/:id/read` — mark one of the current user's notifications as read.
- `PATCH /api/notifications/read-all` — mark all of the current user's notifications as read.
- `GET /api/notifications/preferences` — get the current user's preferences (defaults if no preference document exists).
- `PATCH /api/notifications/preferences` — update the current user's own preferences.

Example preference body:

```json
{
  "emailEnabled": true,
  "emailTypes": ["FEES", "ATTENDANCE", "EXAM"],
  "feeRemindersEnabled": true,
  "attendanceAlertsEnabled": true,
  "lowAttendanceThreshold": 75
}
```

### Institution analytics

- `GET /api/education/analytics` — current academic year by default.
- `GET /api/education/analytics?academicYear=<id>` — specific academic year.

No endpoint can choose a tenant from a user-supplied query parameter; tenant context is resolved from the authenticated tenant membership.

## 6. Configuration

No new environment variable or npm dependency is required.

Email delivery reuses these existing backend values:

```env
EMAIL_ENABLED=true
SMTP_HOST=your-smtp-host
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
EMAIL_FROM=Institution Portal <no-reply@example.com>
CLIENT_URL=https://your-frontend.example.com
```

Do not put SMTP credentials in the frontend environment or source control. In production, use the institution/operator-approved SMTP credentials and verify sender-domain configuration.

## 7. Migration and rollout

From `server/`:

```bash
npm ci
npm run migrate:tenant-data
# Review dry-run output and take a verified backup.
npm run migrate:tenant-data:execute
npm run migrate:tenant-data:verify-strict
```

Run the migration in staging first. Keep `SINGLE_TENANT_MODE` and existing Phase 1B release gates unchanged. The new Notification dedupe index and two new tenant-scoped collections must be present before enabling the reminder worker in production.

Run tests/builds in an environment with dependencies installed:

```bash
cd server && npm test && npm run lint
cd ../client && npm test && npm run build
```

Recommended staging checks:

1. Log in as an Education parent and student; verify they see only their own notification feed/preferences.
2. Verify a corporate HRMS user still receives the existing leave and payroll notifications.
3. Set SMTP disabled; confirm the in-app event is saved with `emailStatus=SKIPPED`.
4. Enable SMTP and opt a test parent into the FEES category; verify one email is sent for a due invoice event.
5. Trigger the reminder sweep on two API replicas; verify only one lease owner processes each tenant.
6. Replay a reminder sweep; verify the dedupe key prevents duplicate in-app notification records.
7. Set an attendance threshold higher/lower; verify only users below their own thresholds are notified.
8. Verify overdue invoices more than 365 days old are not picked up by this reminder sweep.
9. Compare analytics invoice/payment totals against the underlying tenant's ledger and attendance rates against published session records.
10. Verify users without institution admin roles cannot open the analytics route or call its API.

## 8. Verification status in delivered workspace

Performed:

- `node --check` across backend source and test JavaScript files.
- TypeScript `transpileModule` parsing across all frontend `.js`/`.jsx` files.
- Relative import resolution across server source/tests and client source.
- Cross-check that both new models are registered, tenant-scoped and included in migration.
- ZIP integrity check.

Not run in this workspace:

- Jest, ESLint/Oxlint, Vite production build, SMTP live delivery or live MongoDB integration because the extracted workspace has no installed `node_modules`, no running MongoDB service and no SMTP credentials. These remain staging release gates; static syntax checks do not prove background scheduling or delivery behavior.

## 9. Explicit exclusions

SMS/WhatsApp provider integration, push notifications, WebSockets/realtime feed, per-institution SMTP accounts, delivery receipts/open tracking, configurable reminder cadence UI, retry dashboard/manual retry, message templates management, scheduled PDF attachments, exportable analytics, campus/class/department drilldowns, HOD analytics scoping, data warehouse/BI connectors, predictive analytics and attendance trend institution-wide daily rollups are not included.

SMS is not simulated. Add a provider (for example, an institution-approved SMS gateway) only after selecting credentials, templates, consent/opt-out requirements and delivery/retry policy.
