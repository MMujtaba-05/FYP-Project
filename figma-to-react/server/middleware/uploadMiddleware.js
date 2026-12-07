const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const ErrorResponse = require('../utils/ErrorResponse');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const prefix = { afterPhoto: 'proof', avatar: 'avatar' }[file.fieldname] || 'report';
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_EXT.includes(ext) && ALLOWED_MIME.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ErrorResponse('Only JPG, JPEG, PNG or WEBP images are allowed', 400));
  }
};

const upload = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

// Public URL path for a stored file, served statically by server.js
const fileUrl = (file) => (file ? `/uploads/${file.filename}` : null);

// Deletes a locally stored upload by its public URL (ignores external URLs and missing files)
const removeUploadedFile = (url) => {
  if (!url || typeof url !== 'string' || !url.startsWith('/uploads/')) return;
  if (url.startsWith('/uploads/seed/')) return; // shared demo photos, reused by the seed script
  fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => {});
};

module.exports = { upload, fileUrl, removeUploadedFile, UPLOAD_DIR };
