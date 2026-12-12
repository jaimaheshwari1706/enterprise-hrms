# Phase 7 — Institution Facilities

Phase 7 extends the Phase 6 Education module with transport operations, library circulation, and hostel room/allocation management. It preserves the existing HRMS employee attendance/payroll modules and the Phase 4 education QR attendance engine.

## 1. Delivered functionality

### Transport management
- Create transport routes with unique route code, campus, vehicle number, driver contact, capacity, and stops.
- Assign active students to a route stop.
- Enforce student/route campus match, active student/route status, route-stop membership, one active transport assignment per student, and route capacity.
- Parent/student accounts can view only transport assignments belonging to linked student profiles.
- Institution administrators can end an active assignment.

### Library management
- Maintain book catalogue with unique accession number, ISBN, author, publisher, category, campus, total copies, and available copies.
- Issue books to active students on the same campus.
- Enforce available-copy count and due date.
- Return an issued book and restore available-copy count.
- Parent/student accounts can view only loans for linked student profiles.
- In-app notifications are sent to linked parent accounts on issue and return.

### Hostel management
- Create hostel rooms by campus, hostel, room number, type, capacity, and monthly fee.
- Allocate active students to active rooms on the same campus.
- Enforce one active hostel allocation per student and room capacity.
- Display occupied and available beds.
- Parent/student accounts can view only allocations belonging to linked student profiles.
- Institution administrators can end an active allocation.
- In-app notification is sent to linked parent accounts after an allocation.

## 2. New models

| Model | Collection | Purpose |
|---|---|---|
| `EducationTransportRoute` | `educationtransportroutes` | Route, vehicle, driver, stops and capacity |
| `EducationTransportAssignment` | `educationtransportassignments` | Student route/stop assignment |
| `EducationLibraryBook` | `educationlibrarybooks` | Book catalogue and copy inventory |
| `EducationLibraryLoan` | `educationlibraryloans` | Book issue/return history |
| `EducationHostelRoom` | `educationhostelrooms` | Hostel room inventory |
| `EducationHostelAllocation` | `educationhostelallocations` | Student room allocation history |

All six models use the existing tenant-scoped Mongoose plugin, are registered in `models/index.js`, included in the tenant lookup allowlist, and added to the standard tenant-data migration model list.

## 3. API endpoints

All endpoints are under `/api/education/facilities` and require the existing Education `ACADEMIC_MANAGEMENT` entitlement.

### Transport
- `GET /transport/routes` — institution administrators list routes.
- `POST /transport/routes` — create route.
- `GET /transport/assignments` — administrators list all; parent/student responses are automatically scoped to linked student profiles.
- `POST /transport/assignments` — assign a student to a route stop.
- `PATCH /transport/assignments/:id/end` — end an assignment.

### Library
- `GET /library/books?campus=&search=` — list active books.
- `POST /library/books` — add book inventory.
- `GET /library/loans?student=&status=` — administrators list all; parent/student responses are automatically scoped.
- `POST /library/loans` — issue a book.
- `PATCH /library/loans/:id/return` — return an issued book.

### Hostel
- `GET /hostel/rooms?campus=&status=` — list rooms with occupied/available counts.
- `POST /hostel/rooms` — create room.
- `GET /hostel/allocations?student=&status=` — administrators list all; parent/student responses are automatically scoped.
- `POST /hostel/allocations` — allocate room to a student.
- `PATCH /hostel/allocations/:id/end` — end allocation.

## 4. Frontend

New page: `/education/facilities` — **Transport, library & hostel**.
- Institution administrators can create routes, assign transport, add books, issue/return books, create hostel rooms, allocate rooms and end assignments.
- Students and linked parents can view only their own transport assignments, library loans and hostel allocations.
- Book catalogue and hostel room occupancy are visible to authenticated Education facility users.
- Page is added to the Education sidebar navigation.

## 5. Data integrity and access controls
- All facility models are tenant-scoped.
- Capacity-changing operations use the existing tenant lock to serialize assignment, issue and allocation decisions.
- Transport assignment validates campus and stop membership.
- Library issue validates campus and available copies; return only accepts an active loan.
- Hostel allocation validates campus, student uniqueness and room capacity.
- Parent/student list APIs derive student scope from the authenticated membership or active guardian link. A client-supplied student ID cannot widen that scope.
- Parent notifications are in-app only and use the existing tenant-scoped Notification collection.

## 6. Migration and rollout

No new environment variable or package dependency is required.

From `server/`:

```bash
npm ci
npm run migrate:tenant-data
# Review dry-run output and take a verified backup.
npm run migrate:tenant-data:execute
npm run migrate:tenant-data:verify-strict
```

Run the migration in staging first. Retain all existing Phase 1B release gates and keep `SINGLE_TENANT_MODE` enabled until the approved multi-tenant rollout process is complete.

Run tests/builds in an environment with dependencies installed:

```bash
cd server && npm test && npm run lint
cd ../client && npm test && npm run build
```

## 7. Verification status in the delivered workspace

Performed:
- `node --check` across backend source and test JavaScript files.
- TypeScript `transpileModule` syntax parsing across all frontend `.js`/`.jsx` files: 137 files, zero syntax errors.
- Relative import resolution across server source/tests and client source: 327 files, zero unresolved relative imports.
- Cross-check that all six new models are registered, tenant-scoped, and included in migration model registration.
- ZIP integrity check.

Not run:
- Jest tests, ESLint/Oxlint, Vite production build, or live MongoDB integration because this workspace does not have installed `node_modules` or a running MongoDB server. These remain staging release gates; static syntax checks are not runtime proof.

## 8. Explicit exclusions

Phase 7 does not include online payment gateway integration, payment webhooks, refunds, automatic transport/hostel fee invoicing, route GPS/live tracking, driver mobile app, student bus boarding QR, library fines/renewals/reservations/lost-book settlement, hostel mess/warden workflows, room-change workflow, email/SMS/push notifications, PDF receipts, or report-card PDF generation.

Online payment processing is intentionally not enabled without a selected provider, merchant credentials, webhook secret, and verified reconciliation requirements. Do not treat manual fee ledger entries from Phase 6 as payment-gateway confirmations.
