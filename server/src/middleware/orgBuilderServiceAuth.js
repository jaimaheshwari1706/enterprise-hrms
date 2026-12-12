const crypto = require('crypto');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { ServiceRequestNonce } = require('../models');

function safeEqualHex(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || !/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) {
    return false;
  }
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function orgBuilderServiceAuth(req, res, next) {
  if (!env.orgBuilder.enabled) {
    return next(new ApiError(404, 'Not found', null, 'NOT_FOUND'));
  }

  const keyId = req.get('x-orgbuilder-key-id') || '';
  const timestamp = req.get('x-orgbuilder-timestamp') || '';
  const nonce = req.get('x-orgbuilder-nonce') || '';
  const signature = req.get('x-orgbuilder-signature') || '';

  if (keyId !== env.orgBuilder.keyId) {
    return next(new ApiError(401, 'Service authentication failed', null, 'SERVICE_AUTH_INVALID'));
  }
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{32,128}$/i.test(nonce)) {
    return next(new ApiError(401, 'Service authentication failed', null, 'SERVICE_AUTH_INVALID'));
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > env.orgBuilder.timestampToleranceSeconds) {
    return next(new ApiError(401, 'Signed request has expired', null, 'SERVICE_REQUEST_EXPIRED'));
  }
  if (typeof req.rawBody !== 'string') {
    return next(new ApiError(400, 'Signed request body is required', null, 'SERVICE_BODY_REQUIRED'));
  }

  const bodyHash = crypto.createHash('sha256').update(req.rawBody).digest('hex');
  const path = req.originalUrl.split('?')[0];
  const canonical = [timestamp, nonce, req.method.toUpperCase(), path, bodyHash].join('\n');
  const expected = crypto.createHmac('sha256', env.orgBuilder.secret).update(canonical).digest('hex');
  if (!safeEqualHex(signature, expected)) {
    return next(new ApiError(401, 'Service authentication failed', null, 'SERVICE_AUTH_INVALID'));
  }

  const nonceHash = crypto.createHash('sha256').update(nonce).digest('hex');
  const expiresAt = new Date((Number(timestamp) + env.orgBuilder.timestampToleranceSeconds * 2) * 1000);
  ServiceRequestNonce.create({ keyId, nonceHash, expiresAt })
    .then(() => next())
    .catch((err) => {
      if (err.code === 11000) {
        return next(new ApiError(401, 'Signed request has already been used', null, 'SERVICE_REQUEST_REPLAYED'));
      }
      return next(err);
    });
}

module.exports = orgBuilderServiceAuth;
module.exports.safeEqualHex = safeEqualHex;
