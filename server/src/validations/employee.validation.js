const { z } = require('zod');
const { objectId, dateString, optionalText, pageQuery, sortQuery, searchQuery } = require('./common');

const optionalDate = (label) => dateString(label).optional().nullable().or(z.literal(''));
const optionalRef = (label) => objectId(label).optional().nullable().or(z.literal(''));

const addressSchema = z
  .object({
    line1: optionalText(200),
    city: optionalText(100),
    state: optionalText(100),
    country: optionalText(100),
    zip: optionalText(20),
  })
  .optional();

const emergencyContactSchema = z
  .object({
    name: optionalText(100),
    relationship: optionalText(50),
    phone: optionalText(30),
  })
  .optional();

const compensationSchema = z
  .object({
    payGroup: optionalText(100),
    // An empty input stays empty instead of being saved as 0.
    annualSalary: z.preprocess(
      (value) => (value === '' || value === null ? undefined : value),
      z.coerce.number().nonnegative().optional()
    ),
    salaryStructure: optionalText(100),
    payBand: optionalText(50),
    payGrade: optionalText(50),
    statutory: z
      .object({
        pf: z.boolean().optional(),
        esi: z.boolean().optional(),
        pt: z.boolean().optional(),
        lwf: z.boolean().optional(),
      })
      .optional(),
  })
  .optional();

const baseEmployeeFields = {
  // Basic details
  employeeId: optionalText(50),
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  middleName: optionalText(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  displayName: optionalText(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  phone: optionalText(30),
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  dob: optionalDate('Date of birth'),
  dateOfBirth: optionalDate('Date of birth'),

  // Job details
  joiningDate: optionalDate('Joining date'),
  confirmationDate: optionalDate('Confirmation date'),
  department: optionalRef('Department'),
  designation: optionalRef('Designation'),
  secondaryJobTitle: optionalRef('Secondary job title'),
  manager: optionalRef('Manager'),
  reportingManager: optionalRef('Manager'),
  dottedLineManager: optionalRef('Dotted line manager'),
  employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract', 'Intern']).optional(),
  workerType: optionalText(50),
  timeType: optionalText(50),
  workMode: optionalText(50),
  legalEntity: optionalText(100),
  businessUnit: optionalText(100),
  location: optionalText(100),
  costCenter: optionalText(100),
  probationPolicy: optionalText(100),
  noticePeriod: optionalText(50),

  // Login and onboarding
  loginRole: optionalText(50),
  inviteToLogin: z.boolean().optional(),
  onboardingFlow: optionalText(100),

  // Attendance, leave and policies
  shift: optionalText(100),
  weeklyOff: z.array(z.string().trim().max(10)).max(7).optional(),
  leavePlan: optionalText(100),
  holidayList: optionalText(100),
  attendanceCaptureScheme: optionalText(100),
  attendancePenalisationPolicy: optionalText(100),
  attendanceNumber: optionalText(50),
  expensePolicy: optionalText(100),
  overtimePolicy: optionalText(100),

  // Nested details
  address: addressSchema,
  emergencyContact: emergencyContactSchema,
  compensation: compensationSchema,
};

// Only used when HR creates a brand new employee — also provisions a login.
const createEmployeeSchema = z.object({
  ...baseEmployeeFields,
  role: z.enum(['EMPLOYEE', 'MANAGER', 'HR_ADMIN']).optional(),
});

const updateEmployeeSchema = z
  .object({
    ...baseEmployeeFields,
    status: z.enum(['active', 'inactive', 'notice']).optional(),
    exitDate: optionalDate('Exit date'),
  })
  .refine((data) => !data.exitDate || !data.joiningDate || data.exitDate >= data.joiningDate, {
    message: 'Exit date cannot be before the joining date',
    path: ['exitDate'],
  });

const updateStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'notice']),
  // Last working day when deactivating or putting on notice; defaults to today for inactive.
  exitDate: dateString('Exit date').optional().or(z.literal('')),
});

const EMPLOYEE_SORT_FIELDS = ['createdAt', 'firstName', 'lastName', 'employeeId', 'joiningDate', 'status'];

const listEmployeesQuery = z.object({
  ...pageQuery,
  sort: sortQuery(EMPLOYEE_SORT_FIELDS),
  search: searchQuery,
  department: objectId('department').optional().or(z.literal('')),
  designation: objectId('designation').optional().or(z.literal('')),
  shift: optionalText(100),
  tab: z.enum(['all', 'on-job', 'probation', 'notice', 'deleted']).optional().or(z.literal('')),
  status: z.enum(['active', 'inactive', 'notice']).optional().or(z.literal('')),
  employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract', 'Intern']).optional().or(z.literal('')),
});

const quickSearchQuery = z.object({
  q: z.string().trim().max(100).optional(),
});

const resetEmployeePasswordSchema = z
  .object({
    mode: z.enum(['force', 'set', 'auto']),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128).optional(),
  })
  .refine((data) => data.mode === 'force' || Boolean(data.password), {
    message: 'Password is required for set/auto mode',
    path: ['password'],
  });

module.exports = {
  createEmployeeSchema,
  updateEmployeeSchema,
  updateStatusSchema,
  listEmployeesQuery,
  quickSearchQuery,
  resetEmployeePasswordSchema,
  EMPLOYEE_SORT_FIELDS,
};