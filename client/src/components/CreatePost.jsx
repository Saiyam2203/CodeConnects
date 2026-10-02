import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import Avatar from './Avatar';
import ImageUploader from './ImageUploader';
import MarkdownContent from './MarkdownContent';

export default function CreatePost({ onPostCreated }) {
  const { user } = useAuth();
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [showImage, setShowImage] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!content.trim()) {
      setError('Please write something to post.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await onPostCreated({ content, image_url: imageUrl || null });
      setContent('');
      setImageUrl('');
      setShowImage(false);
      setShowPreview(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to create post.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="create-post" id="create-post">
      <div className="composer-top">
        <Avatar src={user?.profile_image} name={user?.name} />
        <div className="composer-pill">
          <textarea
            value={content}
            rows={1}
            onChange={(e) => { setContent(e.target.value); setError(''); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit();
            }}
            placeholder="Share something... #code #devlife"
            disabled={loading}
            aria-label="Create a post"
          />
          <button
            type="button"
            className="composer-smile"
            title="Add emoji"
            onClick={() => setContent((c) => (c ? `${c} 😊` : '😊 '))}
          >
            ☺
          </button>
        </div>
      </div>

      {showImage && (
        <div style={{ marginTop: '12px' }}>
          <ImageUploader type="posts" value={imageUrl} onUploaded={setImageUrl} onRemove={() => setImageUrl('')} compact />
        </div>
      )}

      {showPreview && content.trim() && (
        <div className="markdown-preview" style={{ marginTop: '12px', maxHeight: '300px' }}>
          <div className="edit-post-hint">Preview</div>
          <MarkdownContent content={content} />
        </div>
      )}

      {error && <div className="error-message" style={{ marginTop: '10px' }}><span>⚠️</span><span>{error}</span></div>}

      <div className="composer-options">
        <button
          type="button"
          className={`composer-option ${showImage ? 'active' : ''}`}
          title="Attach an image"
          onClick={() => setShowImage((v) => !v)}
        >
          <span className="ic">🖼️</span> Image
        </button>
        <button
          type="button"
          className={`composer-option ${showPreview ? 'active' : ''}`}
          title="Preview Markdown"
          onClick={() => setShowPreview((v) => !v)}
        >
          <span className="ic">👁️</span> Preview
        </button>
        <span className="composer-md-hint" title="Markdown supported: **bold**, *italic*, `code`, ```blocks```, # headings, - lists">Markdown ✓</span>
        <span className="visibility-pill" title="Post visibility">🌐 Public ▾</span>
        <button
          className="btn btn-primary btn-sm"
          onClick={handleSubmit}
          disabled={loading || !content.trim()}
          style={{ marginLeft: '8px' }}
        >
          {loading ? 'Posting...' : 'Post'}
        </button>
      </div>
    </div>
  );
}
