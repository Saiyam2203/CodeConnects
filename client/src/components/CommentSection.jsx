import { useState, useEffect, useRef } from 'react';
import { postService } from '../services/dataService';
import { useAuth } from '../hooks/useAuth';
import Avatar from './Avatar';
import MarkdownContent from './MarkdownContent';
import { formatDate } from '../utils/helpers';
import { notify } from '../utils/toast';

export default function CommentSection({ postId, onCommentCountChange }) {
  const { user } = useAuth();
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadComments();
  }, [postId]);

  const loadComments = async () => {
    try {
      const res = await postService.getComments(postId);
      setComments(res.data.comments);
    } catch (err) {
      console.error('Load comments error:', err);
    } finally {
      setLoading(false);
    }
  };

  const pendingRef = useRef(new Set());

  // Optimistic create: show the comment instantly with a temp id, then
  // reconcile with the server record (or roll back on failure).
  const handleSubmit = async (e) => {
    e.preventDefault();
    const content = newComment.trim();
    if (!content || submitting) return;

    setSubmitting(true);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimistic = {
      id: tempId,
      content,
      created_at: new Date().toISOString(),
      user_id: user?.id,
      user_name: user?.name || 'You',
      user_profile_image: user?.profile_image || null,
      pending: true,
    };
    setComments((prev) => [...prev, optimistic]);
    setNewComment('');
    onCommentCountChange?.(1);
    try {
      const res = await postService.createComment(postId, { content });
      setComments((prev) => prev.map((c) => (c.id === tempId ? res.data.comment : c)));
    } catch (err) {
      // Rollback the optimistic comment.
      setComments((prev) => prev.filter((c) => c.id !== tempId));
      onCommentCountChange?.(-1);
      setNewComment(content);
      notify.commentError(err);
    } finally {
      setSubmitting(false);
    }
  };

  // Optimistic delete: remove instantly, restore on failure. Guards against
  // double-clicks issuing duplicate DELETE requests.
  const handleDelete = async (commentId) => {
    if (pendingRef.current.has(commentId)) return;
    const snapshot = comments.find((c) => c.id === commentId);
    if (!snapshot) return;
    pendingRef.current.add(commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    onCommentCountChange?.(-1);
    try {
      await postService.deleteComment(commentId);
      notify.commentDeleted();
    } catch (err) {
      setComments((prev) => {
        const restored = [...prev, snapshot];
        restored.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        return restored;
      });
      onCommentCountChange?.(1);
      notify.commentError(err);
    } finally {
      pendingRef.current.delete(commentId);
    }
  };

  if (loading) {
    return <div className="comments-section"><div className="spinner spinner-sm" style={{ margin: '12px auto' }} /></div>;
  }

  return (
    <div className="comments-section">
      {comments.map(comment => (
        <div key={comment.id} className="comment" style={comment.pending ? { opacity: 0.6 } : undefined}>
          <Avatar src={comment.user_profile_image} name={comment.user_name} size="sm" />
          <div className="comment-body">
            <div className="comment-header">
              <div>
                <span className="comment-user">{comment.user_name}</span>
                <span className="comment-time" style={{ marginLeft: '8px' }}>{formatDate(comment.created_at)}</span>
              </div>
              {comment.user_id === user?.id && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleDelete(comment.id)}
                  style={{ padding: '2px 6px', fontSize: '12px' }}
                  title="Delete comment"
                >
                  🗑️
                </button>
              )}
            </div>
            <div className="comment-content"><MarkdownContent content={comment.content} /></div>
          </div>
        </div>
      ))}

      <form className="comment-input" onSubmit={handleSubmit}>
        <Avatar src={user?.profile_image} name={user?.name} size="sm" />
        <input
          type="text"
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          placeholder="Write your comment..."
          disabled={submitting}
          aria-label="Write a comment"
        />
        <button className="btn btn-primary btn-sm" type="submit" disabled={submitting || !newComment.trim()}>
          {submitting ? '...' : 'Post'}
        </button>
      </form>
    </div>
  );
}
