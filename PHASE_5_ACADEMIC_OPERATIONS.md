# Phase 5 — Academic Operations, Timetable & Attendance Insights

Phase 5 extends the Phase 4 Education Attendance Engine. It adds a weekly academic timetable, attendance percentage reporting, a low-attendance watchlist, and a reviewed correction-request workflow. The existing HRMS employee attendance system and Phase 4 QR/session lifecycle remain separate and unchanged.

## 1. Included scope

### Weekly timetable

- Repeating weekly timetable entries for School and College tenants.
- Day of week uses `0 = Sunday` through `6 = Saturday`.
- Time is stored as minutes after midnight, avoiding date/time string comparisons.
- Entries are scoped to an academic year, campus, cohort, faculty, subject, effective date range, and optional room.
- School entries require class + section. College entries require program + semester.
- Creation and reactivation reject overlaps for:
  - the same faculty member (across campuses and overlapping academic-year date ranges),
  - the same class/section or program/semester in the same academic year,
  - the same room on the same campus.
- Timetable creation is available to institution administrators and College HODs; HOD records are restricted to their linked department.
- Faculty see their own timetable. Students see the timetable for their active enrollment in the current/latest academic year.

This is a recurring timetable display and conflict checker. It does not automatically create attendance sessions, handle substitute faculty, calculate holidays, or implement room capacity.

### Attendance insights and low-attendance watchlist

- Reports use only `PUBLISHED` Education attendance sessions.
- Institution administrators see the institution-wide report.
- HODs are restricted to programs in their own department.
- Faculty see records for sessions they taught.
- A linked Student account sees only its own attendance summary.
- The UI supports an adjustable threshold (defaults to 75%). The threshold is a report filter, not a saved institution policy.

**Calculation used in this phase:**

`Attendance % = (PRESENT + LATE + ON_DUTY) / (all published records − EXCUSED − MEDICAL) × 100`

`ABSENT` remains in the denominator. `EXCUSED` and `MEDICAL` are excluded from the denominator. Students with no eligible sessions have a null percentage. Average attendance is the unweighted mean of the reported students' percentages.

The low-attendance watchlist is computed at request time. Phase 5 does not send background email, SMS, push, or parent notifications and does not persist a threshold as tenant policy.

### Attendance correction requests

- Students can request a correction only for their own attendance record.
- Faculty can request a correction only for a session assigned to them; HODs are restricted to their own department.
- Requests are allowed only after the attendance session is `CLOSED` or `PUBLISHED`.
- A reason (5–500 characters) and requested status are required.
- One pending correction request per attendance record is enforced by a partial unique index.
- Institution administrators and department-scoped HODs can approve or reject pending requests.
- Approval updates the attendance record and stores `previousStatus`, `correctedAt`, `correctedBy`, and reason in the record's correction metadata. Rejection leaves the attendance record unchanged.
- The request and review are audit logged.

Attendance is not changed when a student submits a request. It changes only after approval.

## 2. New models

| Model | Collection | Purpose |
|---|---|---|
| `EducationTimetableEntry` | `educationtimetableentries` | Weekly class/lecture timetable with conflict detection |
| `AttendanceCorrectionRequest` | `attendancecorrectionrequests` | Pending/approved/rejected attendance correction workflow |

Both models use the existing tenant-scoped Mongoose plugin. They are registered in `models/index.js`, added to the tenant aggregation lookup allowlist, and included in the tenant-data migration model list so their collections and indexes are created during the standard migration.

## 3. API endpoints

All endpoints are under `/api/education`.

### Timetable — `ACADEMIC_MANAGEMENT`

- `GET /timetable?academicYear=&dayOfWeek=` — list timetable entries for the caller's authorized scope.
- `POST /timetable` — create an entry. Requires administrator or College HOD role and an active `FacultyAssignment`.
- `PATCH /timetable/:id/status` — activate/deactivate an entry. Reactivation reruns the conflict checks.

Example create body for a School:

```json
{
  "academicYear": "<academic-year-id>",
  "campus": "<campus-id>",
  "faculty": "<faculty-id>",
  "subject": "<subject-id>",
  "schoolClass": "<class-id>",
  "section": "<section-id>",
  "dayOfWeek": 1,
  "startTime": "09:00",
  "endTime": "10:00",
  "room": "ROOM-204",
  "effectiveFrom": "2026-06-01",
  "effectiveUntil": "2027-03-31"
}
```

For a College body, use `program` and `semester` instead of `schoolClass` and `section`.

### Attendance insights — `ACADEMIC_MANAGEMENT` + `ATTENDANCE`

- `GET /attendance/reports?academicYear=&minimumPercentage=75&includeAll=true`
  - `academicYear` is optional; the current academic year is selected, or the latest configured year if no year is current.
  - `minimumPercentage` defaults to 75 and is validated between 1 and 100.
  - Without `includeAll=true`, the response rows contain below-threshold or null-percentage entries. With it, all computed rows are returned.
  - Response includes `sessionCount`, `studentCount`, `lowAttendanceCount`, `averageAttendance`, report rows, and the calculation description.

### Attendance correction requests — `ACADEMIC_MANAGEMENT` + `ATTENDANCE`

- `GET /attendance/correction-requests?status=PENDING`
- `POST /attendance/records/:recordId/correction-requests`
- `PATCH /attendance/correction-requests/:id/review`

Request body:

```json
{
  "requestedStatus": "PRESENT",
  "reason": "The student attended the class; the scan failed because the device was offline."
}
```

Review body:

```json
{
  "decision": "APPROVE",
  "reviewNote": "Verified against the class register."
}
```

## 4. Frontend

New page: `/education/operations` — **Timetable & insights** in the Education sidebar.

It contains three tabs:

- **Timetable:** institution administrators and College HODs can add/deactivate entries; faculty and students can view their authorized weekly timetable.
- **Attendance insights:** view the published-session attendance report and adjust the display threshold.
- **Corrections:** students can submit requests from their attendance history; administrators/HODs can approve or reject pending requests.

The Phase 4 `/education/attendance` route is now reachable by the Faculty, Class Teacher, Attendance Operator and linked Student roles already supported by its page/API, rather than being restricted to institution administrators at the route layer.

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
- TypeScript `transpileModule` syntax parsing across frontend `.js`/`.jsx` files.
- Relative import resolution checks across server source/tests and client source.
- Cross-check that both new models are registered, tenant-scoped, and included in the migration model list.
- Added unit tests for timetable time parsing, half-open overlap semantics, and attendance-percentage denominator handling.

Not run in this workspace:

- Jest tests, ESLint/Oxlint, Vite production build, or MongoDB integration execution because this extracted workspace has no installed `node_modules` or running MongoDB service. Those remain staging release gates; static syntax checks do not prove runtime behavior.

## 7. Not included

Parent login/invitations, guardian-to-student account linking, parent notifications, automated email/SMS/push alerts, saved attendance policy configuration, attendance correction self-withdrawal, automatic session generation from timetable, substitute teachers, holidays, timetable exports, exams, fees, transport, library, hostel, GPS/device anti-proxy checks, and biometrics remain outside Phase 5.
