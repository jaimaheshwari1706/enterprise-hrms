const { z } = require('zod');
const { strongPassword } = require('./common');

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  password: strongPassword('Password'),
  organizationName: z.string().trim().max(100).optional(),
});

// Login stays lenient on purpose: it must accept whatever password the
// account was created with (accounts provisioned under the older 6-char
// rule still exist). The strong policy applies when a password is *set*.
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const oauthSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254).optional(),
    name: z.string().trim().max(100).optional(),
    token: z.string().optional(),
    code: z.string().optional(),
    redirectUri: z.string().optional(),
  })
  .refine((data) => data.email || data.code, {
    message: 'Either email or authorization code is required',
    path: ['email'],
  });

const faceLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').optional(),
  confidenceScore: z.number().min(0).max(1).optional(),
  faceData: z.string().optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Reset token is missing or invalid').max(256),
  password: strongPassword('Password'),
});

// Session ids are the refresh-token family (a UUID v4).
const tenantSelectionSchema = z.object({
  selectionToken: z.string().min(20).max(2048),
  tenantId: z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid organization id'),
});

const switchTenantSchema = z.object({
  tenantId: z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid organization id'),
});

const sessionIdParam = z.object({
  id: z.string().regex(/^[0-9a-f-]{36}$/i, 'Invalid session id'),
});

module.exports = { loginSchema, registerSchema, forgotPasswordSchema, resetPasswordSchema, tenantSelectionSchema, switchTenantSchema, sessionIdParam };
