const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Base upload dir: server/uploads (mounted as a Docker volume in production)
const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

const SUBDIRS = ['profiles', 'posts', 'projects'];

for (const sub of SUBDIRS) {
  fs.mkdirSync(path.join(UPLOAD_ROOT, sub), { recursive: true });
}

// Allowed image types only — never trust the original filename or
// client-provided mime alone; both extension and mimetype are checked.
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

// 5 MB per file — images only; DB stores path/URL, never binary blobs.
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const storage = multer.diskStorage({
  destination(req, file, cb) {
    // Upload type comes from the route (profiles|posts|projects), not the client body.
    const type = req.uploadType && SUBDIRS.includes(req.uploadType) ? req.uploadType : 'posts';
    cb(null, path.join(UPLOAD_ROOT, type));
  },
  filename(req, file, cb) {
    // Never trust the original filename: generate a random hex name,
    // preserving only a validated image extension.
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.jpg';
    const name = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${safeExt}`;
    cb(null, name);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_MIME.has(file.mimetype) || !ALLOWED_EXT.has(ext)) {
    const err = new Error('Only image files are allowed (jpg, jpeg, png, gif, webp).');
    err.status = 400;
    err.code = 'INVALID_FILE_TYPE';
    return cb(err);
  }
  cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
});

/**
 * Middleware factory binding an upload "type" (subdirectory) to the request.
 * Usage: setUploadType('profiles'), upload.single('image')
 */
function setUploadType(type) {
  return (req, res, next) => {
    req.uploadType = SUBDIRS.includes(type) ? type : 'posts';
    next();
  };
}

/** Public URL path for a stored file (served by Express / nginx). */
function publicUrl(type, filename) {
  return `/uploads/${type}/${filename}`;
}

module.exports = { upload, setUploadType, publicUrl, UPLOAD_ROOT, MAX_FILE_SIZE, SUBDIRS };
