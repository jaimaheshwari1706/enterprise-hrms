const router = require('express').Router();
const controller = require('../controllers/educationFinance.controller');
// Public endpoint authenticated by Razorpay HMAC over the exact raw JSON body.
router.post('/razorpay', controller.razorpayWebhook);
module.exports = router;
