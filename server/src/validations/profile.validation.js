const { z } = require('zod');
const { dateString, optionalText, strongPassword } = require('./common');

// Employees may only update personal/contact fields themselves — job
// fields (department, designation, manager, salary) stay HR-controlled,
// per Module 14 ("HR should control job-related fields").
const updateProfileSchema = z.object({
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  phone: optionalText(30),
  alternatePhone: optionalText(30),
  personalEmail: z.string().trim().toLowerCase().email('Enter a valid personal email').max(254).optional().or(z.literal('')),
  maritalStatus: optionalText(40),
  bloodGroup: optionalText(15),
  address: z
    .object({
      line1: optionalText(200),
      city: optionalText(100),
      state: optionalText(100),
      country: optionalText(100),
      zip: optionalText(20),
    })
    .optional(),
  emergencyContact: z
    .object({
      name: optionalText(100),
      relationship: optionalText(50),
      phone: optionalText(30),
    })
    .optional(),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: strongPassword('New password'),
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });

module.exports = { updateProfileSchema, changePasswordSchema };
