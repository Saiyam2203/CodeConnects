const express = require('express');
const auth = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');
const { upload, setUploadType, publicUrl } = require('../middleware/upload');

const router = express.Router();

// All upload routes require authentication.
router.use(auth);
// Uploads are expensive (disk + bandwidth) — cap burst uploads.
router.use(writeLimiter);

const TYPES = new Set(['profiles', 'posts', 'projects']);

/**
 * POST /api/uploads/:type
 * Form field: "image" (single file).
 * Returns: { url } — same-origin path served by Express/nginx.
 * Cloud-ready: frontend only consumes the returned URL, so the storage
 * backend can later be swapped to S3/Cloudinary without frontend changes.
 */
router.post('/:type', setUploadType('posts'), (req, res, next) => {
  const { type } = req.params;
  if (!TYPES.has(type)) {
    return res.status(400).json({ message: 'Invalid upload type. Use profiles, posts or projects.' });
  }
  req.uploadType = type;
  next();
}, upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No image file provided.' });
  }
  const url = publicUrl(req.uploadType, req.file.filename);
  res.status(201).json({
    message: 'Upload successful.',
    url,
    filename: req.file.filename,
    size: req.file.size,
    mimetype: req.file.mimetype,
  });
});

// Multer / validation error mapping — never leak stack traces.
router.use((err, req, res, next) => {
  if (err && (err instanceof require('multer').MulterError || err.code === 'INVALID_FILE_TYPE' || err.code === 'LIMIT_FILE_SIZE')) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'File too large. Maximum size is 5 MB.' });
    }
    return res.status(400).json({ message: err.message || 'Invalid file upload.' });
  }
  next(err);
});

module.exports = router;
