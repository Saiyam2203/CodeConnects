const { pool } = require('../config/db');
const { parsePagination, paginationMeta } = require('../utils/pagination');

/**
 * Get all posts (feed) with user info, like count, comment count
 * GET /api/posts?page=1&limit=10
 * Paginated in SQL (LIMIT/OFFSET) so MySQL returns only the requested
 * rows; ordering is deterministic (created_at, id) for stable pages.
 */
const getPosts = async (req, res) => {
  try {
    const userId = req.user.id;
    const { page, limit, offset } = parsePagination(req.query);

    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM posts');

    // JOIN posts with users; subqueries for like/comment counts and user's like status
    const [posts] = await pool.query(
      `SELECT p.id, p.content, p.image_url, p.created_at, p.updated_at,
        p.user_id,
        u.name AS user_name,
        u.profile_image AS user_profile_image,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id) AS likes_count,
        (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ?) AS is_liked
       FROM posts p
       JOIN users u ON p.user_id = u.id
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [userId, limit, offset]
    );

    // Convert is_liked from count to boolean
    const formattedPosts = posts.map(post => ({
      ...post,
      is_liked: post.is_liked > 0
    }));

    res.json({ posts: formattedPosts, pagination: paginationMeta(total, page, limit) });
  } catch (error) {
    console.error('GetPosts error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Get posts by a specific user
 * GET /api/posts/user/:userId?page=1&limit=10
 */
const getPostsByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user.id;
    const { page, limit, offset } = parsePagination(req.query);

    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) AS total FROM posts WHERE user_id = ?',
      [userId]
    );

    const [posts] = await pool.query(
      `SELECT p.id, p.content, p.image_url, p.created_at, p.updated_at,
        p.user_id,
        u.name AS user_name,
        u.profile_image AS user_profile_image,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id) AS likes_count,
        (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ?) AS is_liked
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [currentUserId, userId, limit, offset]
    );

    const formattedPosts = posts.map(post => ({
      ...post,
      is_liked: post.is_liked > 0
    }));

    res.json({ posts: formattedPosts, pagination: paginationMeta(total, page, limit) });
  } catch (error) {
    console.error('GetPostsByUser error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Create a new post
 * POST /api/posts
 */
function sanitizeImageUrl(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return null;
  const v = value.trim().slice(0, 500);
  // Allow same-origin upload paths or http(s) URLs only.
  if (v.startsWith('/uploads/')) return v;
  if (/^https?:\/\/.+/i.test(v)) return v;
  return null;
}

const createPost = async (req, res) => {
  try {
    const { content, image_url } = req.body;
    const userId = req.user.id;

    if (!content || content.trim().length === 0) {
      return res.status(400).json({ message: 'Post content is required.' });
    }
    if (content.length > 10000) {
      return res.status(400).json({ message: 'Post content is too long (max 10000 characters).' });
    }
    const imageUrl = sanitizeImageUrl(image_url);

    const [result] = await pool.query(
      'INSERT INTO posts (user_id, content, image_url) VALUES (?, ?, ?)',
      [userId, content.trim(), imageUrl]
    );

    // Fetch the created post with user info
    const [posts] = await pool.query(
      `SELECT p.id, p.content, p.image_url, p.created_at, p.updated_at,
        p.user_id,
        u.name AS user_name,
        u.profile_image AS user_profile_image,
        0 AS likes_count,
        0 AS comments_count,
        false AS is_liked
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [result.insertId]
    );

    res.status(201).json({ message: 'Post created.', post: posts[0] });
  } catch (error) {
    console.error('CreatePost error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Update a post
 * PUT /api/posts/:id
 */
const updatePost = async (req, res) => {
  try {
    const { id } = req.params;
    const { content, image_url } = req.body;
    const userId = req.user.id;

    if (!content || content.trim().length === 0) {
      return res.status(400).json({ message: 'Post content is required.' });
    }
    if (content.length > 10000) {
      return res.status(400).json({ message: 'Post content is too long (max 10000 characters).' });
    }

    // Check ownership
    const [existing] = await pool.query('SELECT user_id, image_url FROM posts WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Post not found.' });
    }
    if (existing[0].user_id !== userId) {
      return res.status(403).json({ message: 'You can only edit your own posts.' });
    }

    // Preserve existing image unless the client explicitly sends image_url
    // (null/'' clears it; undefined keeps it).
    const imageUrl = image_url === undefined ? existing[0].image_url : sanitizeImageUrl(image_url);
    await pool.query('UPDATE posts SET content = ?, image_url = ? WHERE id = ?', [content.trim(), imageUrl, id]);

    const [posts] = await pool.query(
      `SELECT p.id, p.content, p.image_url, p.created_at, p.updated_at,
        p.user_id,
        u.name AS user_name,
        u.profile_image AS user_profile_image,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id) AS likes_count,
        (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ?) AS is_liked
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [userId, id]
    );

    res.json({ message: 'Post updated.', post: { ...posts[0], is_liked: posts[0].is_liked > 0 } });
  } catch (error) {
    console.error('UpdatePost error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Delete a post
 * DELETE /api/posts/:id
 */
const deletePost = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Check ownership
    const [existing] = await pool.query('SELECT user_id FROM posts WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Post not found.' });
    }
    if (existing[0].user_id !== userId) {
      return res.status(403).json({ message: 'You can only delete your own posts.' });
    }

    // CASCADE will delete related likes and comments
    await pool.query('DELETE FROM posts WHERE id = ?', [id]);

    res.json({ message: 'Post deleted.' });
  } catch (error) {
    console.error('DeletePost error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

module.exports = { getPosts, getPostsByUser, createPost, updatePost, deletePost };
