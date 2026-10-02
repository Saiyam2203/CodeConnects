import { useRef, useState, useEffect } from 'react';
import { uploadService } from '../services/dataService';
import { resolveMediaUrl } from '../utils/helpers';

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';
const MAX_SIZE = 5 * 1024 * 1024;

function clientValidate(file) {
  if (!file) return 'No file selected.';
  if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) {
    return 'Only JPG, PNG, GIF or WebP images are allowed.';
  }
  if (file.size > MAX_SIZE) return 'File too large. Maximum size is 5 MB.';
  if (file.size === 0) return 'File is empty.';
  return '';
}

/**
 * ImageUploader — file selection + preview + upload with progress.
 * Uploads immediately on selection and returns the served URL via onUploaded.
 * Keeps existing URL-based values working (value prop may be any URL).
 */
export default function ImageUploader({ type = 'posts', value = '', onUploaded, onRemove, compact = false }) {
  const inputRef = useRef(null);
  const [preview, setPreview] = useState(value || '');
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setPreview(value || '');
  }, [value]);

  // Revoke object URLs to avoid memory leaks.
  useEffect(() => {
    return () => {
      if (preview && preview.startsWith('blob:')) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const handlePick = async (e) => {
    const file = e.target.files?.[0];
    // Reset so the same file can be picked again after an error.
    e.target.value = '';
    if (!file) return;

    const validationError = clientValidate(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);
    setUploading(true);
    setProgress(0);
    try {
      const res = await uploadService.uploadImage(type, file, (pct) => setProgress(pct));
      const url = res.data.url;
      setPreview(url);
      onUploaded?.(url);
    } catch (err) {
      setError(err.response?.data?.message || 'Upload failed. Please try again.');
      setPreview(value || '');
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleRemove = () => {
    setPreview('');
    setError('');
    onRemove?.();
    onUploaded?.('');
  };

  return (
    <div className={`uploader ${compact ? 'uploader-compact' : ''}`}>
      {preview ? (
        <div className="uploader-preview-wrap">
          <img
            src={preview.startsWith('blob:') ? preview : resolveMediaUrl(preview)}
            alt="Upload preview"
            className="uploader-preview"
            onError={(e) => { e.target.style.display = 'none'; }}
          />
          {!uploading && (
            <div className="uploader-preview-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => inputRef.current?.click()} disabled={uploading}>
                Change
              </button>
              <button type="button" className="btn btn-ghost btn-sm uploader-remove" onClick={handleRemove} disabled={uploading}>
                Remove
              </button>
            </div>
          )}
          {uploading && (
            <div className="uploader-progress">
              <div className="uploader-progress-bar" style={{ width: `${progress}%` }} />
              <span>Uploading {progress}%…</span>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="uploader-drop"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          <span className="uploader-drop-icon">🖼️</span>
          <span>{uploading ? `Uploading ${progress}%…` : 'Upload image'}</span>
          <span className="uploader-drop-hint">JPG, PNG, GIF, WebP · max 5 MB</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        onChange={handlePick}
        hidden
        aria-label="Upload image"
      />
      {error && <div className="uploader-error">{error}</div>}
    </div>
  );
}
