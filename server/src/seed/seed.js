// Seeds a complete, realistic demo dataset so the app looks fully alive
// right after setup: 5 Managers, 13 Employees,
// departments/designations, ~2 weeks of attendance history, a mix of leave
// requests, 2 months of payroll, and a few notifications.
//
// This is destructive: it clears existing data in the collections it seeds
// before inserting fresh demo data, so don't run it against a database you
// care about.
//
// Usage: npm run seed
require('dotenv').config();
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const seedSafety = require('./seedSafety');
const { hashPassword } = require('../utils/password');
const { startOfDay: businessDay, addDays } = require('../utils/dateHelpers');
const { computePayroll } = require('../utils/payrollCalculations');
const { buildCalendar } = require('../utils/workingDays');
const {
  User,
  Employee,
  Organization,
  Department,
  Designation,
  Attendance,
  LeaveType,
  LeaveRequest,
  Approval,
  Salary,
  Payroll,
  Notification,
  AuditLog,
  RefreshToken,
  TenantMembership,
  Counter,
} = require('../models');

const { ensureDefaultTenantForSetup, ensureMembership } = require('../services/membershipService');
const { runWithTenant } = require('../utils/tenantScope');

function createDisposableCredential() {
  return randomBytes(32).toString('base64url');
}

// Day keys must match what the API writes (UTC midnight of the business
// calendar day, see utils/dateHelpers) or the dashboard's "today" queries
// won't find the seeded rows on a machine whose local zone differs.
function startOfDay(date) {
  return businessDay(date);
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[randomInt(0, arr.length - 1)];
}

async function run({
  environment = process.env,
  credentialGenerator = createDisposableCredential,
  database = mongoose,
  confirmTarget,
  memoryServerFactory,
} = {}) {
  const target = await seedSafety.authorizeTarget({ operation: 'bulk-seed', environment, confirmTarget });
  const connection = await seedSafety.openAuthorizedDatabase(target, database, { memoryServerFactory });
  let seedError = null;
  try {
  console.log(`[seed] Connected to authorized ${connection.mode} database (${connection.databaseName}). Clearing seeded collections...`);

  const tenant = await ensureDefaultTenantForSetup('Nimbus Technologies Pvt. Ltd.');
  await Promise.all([
    User.deleteMany({}),
    RefreshToken.deleteMany({}),
    TenantMembership.deleteMany({}),
  ]);
  await runWithTenant(tenant._id, async () => {
    await Promise.all([
      Employee.deleteMany({}),
      Organization.deleteMany({}),
      Department.deleteMany({}),
      Designation.deleteMany({}),
      Attendance.deleteMany({}),
      LeaveType.deleteMany({}),
      LeaveRequest.deleteMany({}),
      Approval.deleteMany({}),
      Salary.deleteMany({}),
      Payroll.deleteMany({}),
      Notification.deleteMany({}),
      AuditLog.deleteMany({}),
      Counter.deleteMany({}),
    ]);
  // ---------------------------------------------------------------------
  // Organization
  // ---------------------------------------------------------------------
  const organization = await Organization.create({
    name: 'Nimbus Technologies Pvt. Ltd.',
    email: 'hello@nimbustech.example',
    phone: '+91 22 4000 5000',
    address: '4th Floor, Orion Business Park, Mumbai, India',
    country: 'India',
    timezone: 'Asia/Kolkata',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    // A few public holidays around the current date so leave counting and
    // the dashboard "holiday" note have something to show.
    holidays: [
      { date: businessDay(addDays(businessDay(new Date()), 12)), name: 'Founders Day' },
      { date: new Date(Date.UTC(new Date().getUTCFullYear(), 0, 26)), name: 'Republic Day' },
      { date: new Date(Date.UTC(new Date().getUTCFullYear(), 7, 15)), name: 'Independence Day' },
      { date: new Date(Date.UTC(new Date().getUTCFullYear(), 9, 2)), name: 'Gandhi Jayanti' },
    ],
    officeStartTime: '09:30',
    officeEndTime: '18:30',
    payrollPolicy: { proRataBasis: 'calendar', deductUnpaidLeave: true },
  });
  console.log('[seed] Created organization:', organization.name);

  // ---------------------------------------------------------------------
  // Departments
  // ---------------------------------------------------------------------
  const departmentDefs = [
    { name: 'Engineering', code: 'ENG', description: 'Product engineering and platform teams' },
    { name: 'Sales', code: 'SALES', description: 'New business and account management' },
    { name: 'Marketing', code: 'MKT', description: 'Brand, content, and growth marketing' },
    { name: 'Finance', code: 'FIN', description: 'Accounting, payroll, and financial planning' },
    { name: 'Human Resources', code: 'HR', description: 'People operations and talent' },
  ];
  const departments = {};
  for (const def of departmentDefs) {
    departments[def.code] = await Department.create(def);
  }
  console.log('[seed] Created', departmentDefs.length, 'departments');

  // ---------------------------------------------------------------------
  // Designations
  // ---------------------------------------------------------------------
  const designationDefs = [
    { name: 'Software Engineer', code: 'SE', department: 'ENG' },
    { name: 'Senior Software Engineer', code: 'SSE', department: 'ENG' },
    { name: 'Engineering Manager', code: 'EM', department: 'ENG' },
    { name: 'Sales Executive', code: 'SLE', department: 'SALES' },
    { name: 'Sales Manager', code: 'SLM', department: 'SALES' },
    { name: 'Marketing Specialist', code: 'MKS', department: 'MKT' },
    { name: 'Marketing Manager', code: 'MKM', department: 'MKT' },
    { name: 'Accountant', code: 'ACC', department: 'FIN' },
    { name: 'Finance Manager', code: 'FM', department: 'FIN' },
    { name: 'HR Executive', code: 'HRE', department: 'HR' },
    { name: 'HR Manager', code: 'HRM', department: 'HR' },
  ];
  const designations = {};
  for (const def of designationDefs) {
    designations[def.code] = await Designation.create({
      name: def.name,
      code: def.code,
      department: departments[def.department]._id,
    });
  }
  console.log('[seed] Created', designationDefs.length, 'designations');

  // ---------------------------------------------------------------------
  // Leave types
  // ---------------------------------------------------------------------
  const leaveTypeDefs = [
    { name: 'Casual Leave', defaultDaysPerYear: 12, description: 'For short personal needs' },
    { name: 'Sick Leave', defaultDaysPerYear: 10, description: 'For illness or medical needs' },
    { name: 'Paid Leave', defaultDaysPerYear: 15, description: 'Planned time off, deducted from annual allowance' },
    { name: 'Loss of Pay', defaultDaysPerYear: 30, description: 'Unpaid leave once other balances are used up', isPaid: false },
  ];
  const leaveTypes = [];
  for (const def of leaveTypeDefs) {
    leaveTypes.push(await LeaveType.create(def));
  }
  console.log('[seed] Created', leaveTypes.length, 'leave types');

  const generatedCredentials = new Set();

  // Helper to create a User + Employee pair together.
  async function createPerson({
    email, role, firstName, lastName, gender, dob, joiningDate,
    departmentCode, designationCode, manager = null, employmentType = 'Full-Time',
  }) {
    const count = await Employee.countDocuments();
    const employeeId = `EMP${String(count + 1).padStart(4, '0')}`;

    const employee = await Employee.create({
      employeeId,
      firstName,
      lastName,
      email,
      phone: `+91 9${randomInt(100000000, 999999999)}`,
      dob,
      gender,
      joiningDate,
      department: departments[departmentCode]._id,
      designation: designations[designationCode]._id,
      manager,
      employmentType,
      status: 'active',
      address: { city: pick(['Mumbai', 'Bengaluru', 'Pune', 'Delhi', 'Hyderabad']), country: 'India' },
    });

    const credential = await credentialGenerator({ email, role });
    if (typeof credential !== 'string' || credential.length < 16 || generatedCredentials.has(credential)) {
      throw new Error('Disposable account credential generation failed its uniqueness or length check.');
    }
    generatedCredentials.add(credential);
    const passwordHash = await hashPassword(credential);
    const user = await User.create({ email, passwordHash, role, employee: employee._id });
    await ensureMembership({ user: user._id, tenant: tenant._id, role, employee: employee._id, source: 'ADMIN' });
    employee.user = user._id;
    await employee.save();

    return employee;
  }

  // ---------------------------------------------------------------------
  // Department managers have employee profiles and ordinary MANAGER access.
  const hrManager = await createPerson({
    email: 'priya.sharma@hrms.local',
    role: 'MANAGER',
    firstName: 'Priya',
    lastName: 'Sharma',
    gender: 'Female',
    dob: new Date('1988-04-12'),
    joiningDate: new Date('2021-01-10'),
    departmentCode: 'HR',
    designationCode: 'HRM',
  });

  // ---------------------------------------------------------------------
  // Managers
  // ---------------------------------------------------------------------
  const engManager = await createPerson({
    email: 'arjun.mehta@hrms.local',
    role: 'MANAGER',
    firstName: 'Arjun',
    lastName: 'Mehta',
    gender: 'Male',
    dob: new Date('1985-09-23'),
    joiningDate: new Date('2020-06-01'),
    departmentCode: 'ENG',
    designationCode: 'EM',
  });

  const salesManager = await createPerson({
    email: 'sara.khan@hrms.local',
    role: 'MANAGER',
    firstName: 'Sara',
    lastName: 'Khan',
    gender: 'Female',
    dob: new Date('1987-02-17'),
    joiningDate: new Date('2020-08-15'),
    departmentCode: 'SALES',
    designationCode: 'SLM',
  });

  const marketingManager = await createPerson({
    email: 'nikhil.choudhary@hrms.local',
    role: 'MANAGER',
    firstName: 'Nikhil',
    lastName: 'Choudhary',
    gender: 'Male',
    dob: new Date('1986-07-18'),
    joiningDate: new Date('2021-05-10'),
    departmentCode: 'MKT',
    designationCode: 'MKM',
  });

  const financeManager = await createPerson({
    email: 'kavya.reddy@hrms.local',
    role: 'MANAGER',
    firstName: 'Kavya',
    lastName: 'Reddy',
    gender: 'Female',
    dob: new Date('1986-11-22'),
    joiningDate: new Date('2021-03-15'),
    departmentCode: 'FIN',
    designationCode: 'FM',
  });

  // Departments get a head now that we have employees to assign.
  departments.ENG.head = engManager._id;
  await departments.ENG.save();
  departments.SALES.head = salesManager._id;
  await departments.SALES.save();
  departments.HR.head = hrManager._id;
  await departments.HR.save();
  departments.MKT.head = marketingManager._id;
  await departments.MKT.save();
  departments.FIN.head = financeManager._id;
  await departments.FIN.save();

  // ---------------------------------------------------------------------
  // Regular employees
  // ---------------------------------------------------------------------
  const employeeDefs = [
    { firstName: 'Rohan', lastName: 'Verma', departmentCode: 'ENG', designationCode: 'SSE', manager: engManager._id, gender: 'Male' },
    { firstName: 'Ananya', lastName: 'Iyer', departmentCode: 'ENG', designationCode: 'SE', manager: engManager._id, gender: 'Female' },
    { firstName: 'Karan', lastName: 'Joshi', departmentCode: 'ENG', designationCode: 'SE', manager: engManager._id, gender: 'Male' },
    { firstName: 'Meera', lastName: 'Nair', departmentCode: 'ENG', designationCode: 'SE', manager: engManager._id, gender: 'Female' },
    { firstName: 'Vikram', lastName: 'Rao', departmentCode: 'ENG', designationCode: 'SSE', manager: engManager._id, gender: 'Male' },
    { firstName: 'Divya', lastName: 'Pillai', departmentCode: 'SALES', designationCode: 'SLE', manager: salesManager._id, gender: 'Female' },
    { firstName: 'Aditya', lastName: 'Kapoor', departmentCode: 'SALES', designationCode: 'SLE', manager: salesManager._id, gender: 'Male' },
    { firstName: 'Ishita', lastName: 'Bose', departmentCode: 'SALES', designationCode: 'SLE', manager: salesManager._id, gender: 'Female' },
    { firstName: 'Pooja', lastName: 'Desai', departmentCode: 'MKT', designationCode: 'MKS', manager: marketingManager._id, gender: 'Female' },
    { firstName: 'Sameer', lastName: 'Malhotra', departmentCode: 'MKT', designationCode: 'MKS', manager: marketingManager._id, gender: 'Male' },
    { firstName: 'Rahul', lastName: 'Gupta', departmentCode: 'FIN', designationCode: 'ACC', manager: financeManager._id, gender: 'Male' },
    { firstName: 'Tanvi', lastName: 'Agarwal', departmentCode: 'HR', designationCode: 'HRE', manager: hrManager._id, gender: 'Female' },
    { firstName: 'Yash', lastName: 'Trivedi', departmentCode: 'ENG', designationCode: 'SE', manager: engManager._id, gender: 'Male' },
  ];

  const employees = [hrManager, engManager, salesManager, marketingManager, financeManager];
  for (const def of employeeDefs) {
    const email = `${def.firstName.toLowerCase()}.${def.lastName.toLowerCase()}@hrms.local`;
    const employee = await createPerson({
      email,
      role: 'EMPLOYEE',
      firstName: def.firstName,
      lastName: def.lastName,
      gender: def.gender,
      dob: new Date(randomInt(1990, 2000), randomInt(0, 11), randomInt(1, 28)),
      joiningDate: new Date(randomInt(2022, 2025), randomInt(0, 11), randomInt(1, 28)),
      departmentCode: def.departmentCode,
      designationCode: def.designationCode,
      manager: def.manager,
    });
    employees.push(employee);
  }
  console.log('[seed] Created', employees.length, 'employees (with logins) across', departmentDefs.length, 'departments');

  // ---------------------------------------------------------------------
  // Salaries — every employee gets a realistic salary structure
  // ---------------------------------------------------------------------
  for (const employee of employees) {
    const basic = randomInt(35, 90) * 1000;
    await Salary.create({
      employee: employee._id,
      basic,
      hra: Math.round(basic * 0.4),
      allowances: randomInt(3, 10) * 1000,
      deductions: randomInt(2, 6) * 1000,
    });
  }
  console.log('[seed] Configured salaries for all employees');

  // ---------------------------------------------------------------------
  // Attendance — last 14 calendar days, skipping weekends, mostly Present
  // ---------------------------------------------------------------------
  let attendanceCount = 0;
  for (const employee of employees) {
    for (let i = 13; i >= 0; i--) {
      const day = addDays(startOfDay(new Date()), -i);
      if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue; // skip weekends

      const roll = Math.random();
      if (roll < 0.05) continue; // ~5% unmarked (shows as absent in reports)

      // Check-in around 09:00–10:59 IST on that calendar day (IST = UTC+5:30).
      const checkIn = new Date(day.getTime() + ((randomInt(9, 10) - 5) * 60 - 30 + randomInt(0, 59)) * 60 * 1000);

      const isHalfDay = roll < 0.12;
      const hoursWorked = isHalfDay ? randomInt(3, 5) : randomInt(8, 9);
      const checkOut = new Date(checkIn.getTime() + hoursWorked * 60 * 60 * 1000);

      await Attendance.create({
        employee: employee._id,
        date: day,
        checkIn,
        checkOut,
        workingHours: hoursWorked,
        status: isHalfDay ? 'HalfDay' : 'Present',
      });
      attendanceCount++;
    }
  }
  console.log('[seed] Created', attendanceCount, 'attendance records (last 14 working days)');

  // ---------------------------------------------------------------------
  // Leave requests — a realistic mix of pending/approved/rejected
  // ---------------------------------------------------------------------
  const regularEmployees = employees.filter((employee) => ![hrManager, engManager, salesManager, marketingManager, financeManager].includes(employee));
  let leaveCount = 0;
  for (const employee of regularEmployees.slice(0, 8)) {
    const leaveType = pick(leaveTypes);
    const startDate = addDays(startOfDay(new Date()), randomInt(-20, 10));
    const days = randomInt(1, 3);
    const endDate = addDays(startDate, days - 1);

    const status = ['Pending', 'Approved', 'Approved', 'Rejected'][leaveCount % 4];
    const approverEmployee = employees.find((candidate) => candidate._id.equals(employee.manager));
    if (!approverEmployee || approverEmployee.user == null) {
      throw new Error('Seeded leave request is missing its authorized manager.');
    }

    const leaveRequest = await LeaveRequest.create({
      employee: employee._id,
      leaveType: leaveType._id,
      startDate,
      endDate,
      days,
      reason: pick([
        'Family function',
        'Not feeling well',
        'Personal errand',
        'Travelling out of town',
        'Medical appointment',
      ]),
      status,
      approver: status === 'Pending' ? null : approverEmployee?._id || null,
      approverComment: status === 'Rejected' ? 'Team is short-staffed this week' : '',
    });

    await Approval.create({
      requestType: 'LEAVE',
      requestId: leaveRequest._id,
      requestedBy: employee._id,
      approver: approverEmployee?._id || null,
      status: status === 'Pending' ? 'Pending' : status,
      comment: leaveRequest.approverComment,
      actionDate: status === 'Pending' ? null : new Date(),
    });

    leaveCount++;
  }
  console.log('[seed] Created', leaveCount, 'leave requests');

  // ---------------------------------------------------------------------
  // Payroll — last 2 months, all Paid except the most recent (Processed)
  // ---------------------------------------------------------------------
  function monthString(offset) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  let payrollCount = 0;
  const calendar = buildCalendar(organization);
  const payslipSeq = {};
  for (const employee of employees) {
    const salary = await Salary.findOne({ employee: employee._id });
    for (let offset = 2; offset >= 0; offset--) {
      const month = monthString(offset);
      // Same engine the API uses, so seeded payslips carry a period snapshot
      // (and a mid-month joiner is pro-rated exactly as generation would).
      const computed = computePayroll({
        salary,
        month,
        joiningDate: employee.joiningDate,
        exitDate: employee.exitDate,
        calendar,
        policy: organization.payrollPolicy,
      });
      if (!computed) continue;
      payslipSeq[month] = (payslipSeq[month] || 0) + 1;
      await Payroll.create({
        employee: employee._id,
        month,
        ...computed,
        payslipNumber: `PS-${month.replace('-', '')}-${String(payslipSeq[month]).padStart(4, '0')}`,
        status: offset === 0 ? 'Processed' : 'Paid',
        paidAt: offset === 0 ? null : new Date(),
      });
      payrollCount++;
    }
  }
  // Keep the payslip-number counters in step so a later "Generate payroll"
  // for one of these months continues the sequence instead of colliding.
  for (const [month, seq] of Object.entries(payslipSeq)) {
    await Counter.updateOne({ key: `payslip:${month}` }, { $set: { seq } }, { upsert: true });
  }
  console.log('[seed] Created', payrollCount, 'payroll records (last 3 months)');

  // ---------------------------------------------------------------------
  // A few notifications for the HR department manager
  // ---------------------------------------------------------------------
  const hrUser = await User.findOne({ email: 'priya.sharma@hrms.local' });
  await Notification.create([
    { user: hrUser._id, title: 'Welcome to Enterprise HRMS', message: 'Your demo workspace is ready to explore.', type: 'GENERAL' },
    { user: hrUser._id, title: 'New leave request', message: 'A team member has requested leave.', type: 'LEAVE', link: '/leaves/approvals' },
  ]);
  console.log('[seed] Created sample notifications');
  });

  console.log('\n[seed] Done! Demo accounts were created. Credentials were not logged.\n');
  console.log('  Demo user roles: MANAGER and EMPLOYEE only.');
  } catch (error) {
    seedError = error;
    throw error;
  } finally {
    try {
      await connection.close();
    } catch (cleanupError) {
      if (!seedError) throw cleanupError;
    }
  }
}

if (require.main === module) {
  run().catch(() => {
    console.error('[seed] Failed. No credential values were logged.');
    process.exit(1);
  });
}

module.exports = { run, assertNotProduction: seedSafety.requireExplicitEnvironment };
