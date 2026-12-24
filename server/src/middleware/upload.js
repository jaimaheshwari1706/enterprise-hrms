const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { cloudinary, isConfigured } = require('../config/cloudinary');
const ApiError = require('../utils/ApiError');

// Files are held in memory and streamed to Cloudinary when configured, or
// saved locally under server/uploads/ in development when Cloudinary keys
// are missing.
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB
const UPLOADS_ROOT = path.join(__dirname, '..', '..', 'uploads');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(new ApiError(400, 'Only JPG, PNG, or WEBP images are allowed'));
    }
    cb(null, true);
  },
});

// Uploads a single in-memory file buffer to Cloudinary under the given
// folder, returning { secure_url }. Falls back to local disk under
// server/uploads/<folder>/ when Cloudinary keys are not configured.
async function uploadBufferToCloudinary(buffer, folder, { mimetype = 'image/jpeg', req = null } = {}) {
  if (!isConfigured) {
    const safeFolder = String(folder || 'employees').replace(/[^a-zA-Z0-9/_-]/g, '');
    const targetDir = path.join(UPLOADS_ROOT, safeFolder);
    await fs.promises.mkdir(targetDir, { recursive: true });
    const ext = MIME_TO_EXT[mimetype] || 'jpg';
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    await fs.promises.writeFile(path.join(targetDir, filename), buffer);

    const relativeUrl = `/uploads/${safeFolder}/${filename}`.replace(/\/+/g, '/');
    const origin = req ? `${req.protocol}://${req.get('host')}` : '';
    return { secure_url: `${origin}${relativeUrl}` };
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder, resource_type: 'image' }, (err, result) => {
      if (err) return reject(err);
      resolve(result);
    });
    stream.end(buffer);
  });
}

module.exports = { upload, uploadBufferToCloudinary };
