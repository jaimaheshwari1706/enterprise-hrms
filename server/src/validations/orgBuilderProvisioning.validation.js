const { z } = require('zod');

const isoDate = z.string().datetime({ offset: true }).nullable().optional();
const limitsSchema = z.object({
  employees: z.number().int().min(0).nullable().optional(),
  students: z.number().int().min(0).nullable().optional(),
  staff: z.number().int().min(0).nullable().optional(),
  campuses: z.number().int().min(0).nullable().optional(),
  attendanceSessionsPerMonth: z.number().int().min(0).nullable().optional(),
}).strict();

const featureSchema = z.object({
  code: z.string().trim().min(1).max(80),
  enabled: z.boolean(),
}).strict();

const entitlementSchema = z.object({
  productCode: z.enum(['HRMS', 'EDUCATION']),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'EXPIRED', 'PENDING']),
  planCode: z.string().trim().max(100).optional().default(''),
  externalPackageId: z.string().trim().max(100).optional().default(''),
  externalLicenseId: z.string().trim().max(100).optional().default(''),
  features: z.array(featureSchema).max(100).optional().default([]),
  limits: limitsSchema.optional().default({}),
  validFrom: isoDate,
  validUntil: isoDate,
}).strict();

const syncOrganizationSchema = z.object({
  externalOrgId: z.string().trim().min(1).max(100),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  type: z.enum(['CORPORATE', 'SCHOOL', 'COLLEGE']),
  products: z.array(z.enum(['HRMS', 'EDUCATION'])).min(1).max(2),
  entitlements: z.array(entitlementSchema).min(1).max(2),
  sourceRevision: z.number().int().min(1),
  linkDefaultTenant: z.boolean().optional().default(false),
}).strict();

const syncOrganizationStatusSchema = z.object({
  externalOrgId: z.string().trim().min(1).max(100),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'EXPIRED']),
  reason: z.string().trim().max(250).optional().default(''),
}).strict();

module.exports = { syncOrganizationSchema, syncOrganizationStatusSchema };
