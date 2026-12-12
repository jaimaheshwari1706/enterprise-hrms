# Phase 4 — Education Attendance Engine

This phase adds session-based student attendance for School and College tenants. It remains separate from the existing HRMS employee check-in/check-out engine.

## 1. Product prerequisites

Education routes require an active `EDUCATION` entitlement with both features enabled:

- `ACADEMIC_MANAGEMENT`
- `ATTENDANCE`

The tenant must be `ACTIVE`, have type `SCHOOL` or `COLLEGE`, and the user must have an active tenant membership. OrgBuilder's Education package/feature mapping must include `ATTENDANCE`; otherwise attendance APIs return `FEATURE_NOT_ENTITLED`.

Set `EDUCATION_QR_SECRET` to a cryptographically random secret of at least 32 characters in every Node environment. Dynamic QR tokens use a domain-separated HMAC-derived signing key. Do not reuse a publicly exposed or development secret.

## 2. Attendance data models

| Model / collection | Purpose | Important constraints |
|---|---|---|
| `FacultyAssignment` | Faculty-to-subject/class/program assignment | Tenant-scoped; validates School vs College structure; unique assignment scope |
| `EducationAttendanceSession` | One class/lecture attendance event | Tenant-scoped; explicit lifecycle and QR challenge state |
| `EducationAttendanceRecord` | One student's result in one session | Unique `(tenantId, session, student)`; statuses are `PRESENT`, `ABSENT`, `LATE`, `EXCUSED`, `MEDICAL`, `ON_DUTY` |
| `StudentQrCredential` | Static School ID-card QR credential | Stores only SHA-256 token hash; one active credential per student; supports revocation/rotation |

All four models are registered in `models/index.js`, the tenant-scoped aggregation lookup allowlist, and `migrateTenantData.js`. The tenant-data migration therefore creates their collections/indexes and assigns the default tenant to any pre-existing rows (normally these collections will be empty on first rollout).

## 3. School workflow — static ID-card QR

1. Configure campus, academic year, class, section and class subjects.
2. Create faculty profiles and assign faculty to the relevant class/section/subject.
3. Register students and enroll them into the academic year/class/section.
4. Institution administrator issues a student QR credential. The raw random token is returned once; only its hash is stored. The QR can be printed on the student's ID card.
5. Faculty/admin creates an `ID_CARD_QR` session and opens it.
6. Faculty scans the student's ID-card QR with a camera that supports the browser `BarcodeDetector` API, or pastes the token as a fallback.
7. Server validates the active credential, student status, active enrollment and session state, then records attendance.
8. Closing the session marks all still-unmarked enrolled students `ABSENT`; existing manual/QR records are not overwritten. An administrator can publish the closed session.

Rotating/reissuing a student's credential revokes the previous token immediately. The raw credential cannot be retrieved later.

## 4. College workflow — rotating Dynamic QR

1. Configure campus, academic year, department, program and semester subjects.
2. Create faculty profiles and link the faculty login to its `TenantMembership.faculty` profile.
3. Create faculty assignments for the subject/program/semester.
4. Create and open a `DYNAMIC_QR` lecture session.
5. Faculty generates the current QR. The signed token expires after 30 seconds; the faculty display refreshes it every 25 seconds while open.
6. Student signs in with a `STUDENT` membership linked to the correct `Student` profile, scans the QR with a supported camera, or pastes the token.
7. Server verifies signature, audience, issuer, tenant, expiry, currently active challenge, session state and enrollment. A unique session/student index prevents duplicate attendance.

### Linking an existing student login

`POST /api/education/students/:studentId/link-account` links an existing global `User` to the Student profile. The Student email and User email must match. This does not create a new login or send an invitation; student invitation/password setup remains a separate portal/onboarding feature. Suspended/removed memberships are never silently reactivated by this endpoint.

## 5. Session lifecycle and APIs

All endpoints are under `/api/education` and require `ACADEMIC_MANAGEMENT`; attendance endpoints additionally require `ATTENDANCE`.

### Faculty assignments

- `GET /attendance/assignments`
- `POST /attendance/assignments`
- `PATCH /attendance/assignments/:id/status`

### Sessions

- `GET /attendance/sessions`
- `POST /attendance/sessions`
- `POST /attendance/sessions/:id/open`
- `POST /attendance/sessions/:id/close`
- `POST /attendance/sessions/:id/publish`
- `GET /attendance/sessions/:id/records`
- `POST /attendance/sessions/:id/manual`
- `POST /attendance/sessions/:id/dynamic-qr`

### Student QR and scanning

- `POST /students/:studentId/link-account`
- `POST /students/:studentId/qr-credential` — issue/rotate School ID-card QR
- `DELETE /students/:studentId/qr-credential` — revoke School ID-card QR
- `POST /attendance/scan/id-card` — faculty/admin scans a School credential
- `POST /attendance/scan/dynamic` — linked Student account scans College QR
- `GET /attendance/me/history` — linked Student attendance history

QR scan endpoints have a dedicated rate limiter. Session mutations/scans use a per-session database lock with an expiry lease so concurrent scans and session close operations do not race. The unique attendance-record index is a second duplicate guard.

## 6. Authorization and privacy

- Institution administrators can manage assignments, issue/revoke student ID QR, create sessions and publish attendance.
- Faculty can operate only sessions for which they are assigned.
- HOD access is restricted to programs in their linked faculty department.
- A linked Student can scan only for their own student profile and only when enrolled in the session's class/subject.
- Faculty do not receive an institution-wide student directory from this phase; session roster is exposed only for a session they can access.
- Student history is limited to the authenticated membership's linked Student record.
- All models use tenant-scoped query middleware. `tenantId` is server-assigned and immutable.

A rotating QR is not a complete anti-proxy mechanism: a student can still share a currently visible code during its short validity window. GPS/device proximity checks, anomaly detection and parent notifications are future hardening features, not claimed as implemented here.

## 7. Frontend

The Education sidebar adds Attendance. The page provides:

- Faculty assignment management.
- Session creation/open/close/publish.
- Session roster, summary and manual marking.
- Student ID-card credential issue and QR rendering for School.
- Rotating QR display for College.
- Browser camera scanning through `BarcodeDetector`, with paste-token fallback.
- Student scan/history view for linked Student accounts.

The QR encoder is vendored as browser-side source with its license/notice under `client/src/vendor/qrcode`; no external QR image service receives attendance tokens.

Camera scanning requires HTTPS (or localhost) and browser camera permission. Browsers without `BarcodeDetector` can use the paste-token fallback.

## 8. Migration and setup

Install dependencies from the existing lockfiles:

```bash
cd server && npm ci
cd ../client && npm ci
```

Configure `EDUCATION_QR_SECRET` in `server/.env` (minimum 32 random characters). Preserve existing JWT/OrgBuilder secrets.

Run tenant data migration against a staging database first:

```bash
cd server
npm run migrate:tenant-data
# Review dry-run output and take a verified backup.
npm run migrate:tenant-data:execute
npm run migrate:tenant-data:verify-strict
```

Do not disable `SINGLE_TENANT_MODE` or onboard a second tenant as part of this phase. Phase 1B staging/production release gates remain mandatory.

## 9. Verification status in the delivered workspace

Performed:

- `node --check` for all backend source and test JavaScript files.
- TypeScript `transpileModule` syntax parsing for all frontend `.js`/`.jsx` files.
- Local import resolution checks.
- QR encoder smoke tests with both static credential-length payloads and dynamic JWT-length payloads.
- Static check that the four new models are present in the model registry, tenant-scoped collection allowlist and tenant-data migration model list.

Not run in this workspace:

- Jest unit/integration tests (project `node_modules` unavailable).
- MongoDB integration execution (MongoDB binary unavailable/network download unavailable).
- ESLint and Vite production build (project dependencies/native binding unavailable).

New tests are included in `server/tests/unit/educationAttendanceModels.test.js` and `server/tests/integration/educationAttendance.test.js`. Run the complete commands in staging before deployment:

```bash
cd server && npm test && npm run lint
cd ../client && npm test && npm run build
```

## 10. Not included

This phase does not implement a timetable scheduler, parent portal/invitations, student self-registration, fees, exams, transport, library, hostel, GPS/device verification, attendance percentage policy, low-attendance alerts, or biometric attendance. Those are separate follow-on features.
