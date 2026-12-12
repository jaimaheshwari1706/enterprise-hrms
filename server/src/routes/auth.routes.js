const router = require('express').Router();
const authController = require('../controllers/auth.controller');
const authenticate = require('../middleware/auth');
const authenticateUser = authenticate.authenticateUser;
const validate = require('../middleware/validate');
const { authLimiter, refreshLimiter } = require('../middleware/rateLimiter');
const {
  loginSchema,
  registerSchema,
  oauthSchema,
  faceLoginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  tenantSelectionSchema,
  switchTenantSchema,
  sessionIdParam,
} = require('../validations/auth.validation');

router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/select-tenant', authLimiter, validate(tenantSelectionSchema), authController.selectTenant);
router.get('/tenants', authenticateUser, authController.tenants);
// Switching can leave a tenant that is suspended/expired, so authenticate
// the global identity here and validate the source membership/session in the
// controller before rotating the refresh-token family.
router.post('/switch-tenant', refreshLimiter, authenticateUser, validate(switchTenantSchema), authController.switchTenant);
router.post('/register', authLimiter, validate(registerSchema), authController.register);
router.post('/oauth/google', authLimiter, validate(oauthSchema), authController.googleAuth);
router.get('/google/callback', authController.googleCallback);
router.get('/callback/google', authController.googleCallback);
router.post('/oauth/microsoft', authLimiter, validate(oauthSchema), authController.microsoftAuth);
router.post('/face-login', authLimiter, validate(faceLoginSchema), authController.faceAuth);
router.post('/refresh-token', refreshLimiter, authController.refreshTokenHandler);
router.post('/logout', authController.logout);
router.post('/logout-all', authenticateUser, authController.logoutAll);
router.get('/sessions', authenticateUser, authController.sessions);
router.delete('/sessions/:id', authenticateUser, validate.params(sessionIdParam), authController.revokeSession);
router.get('/me', authenticate, authController.me);
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), authController.resetPassword);

module.exports = router;
