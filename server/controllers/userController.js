const { pool } = require('../config/db');
const { parsePagination, paginationMeta } = require('../utils/pagination');

/**
 * Get all users (excluding passwords)
 * GET /api/users?page=1&limit=10
 */
const getUsers = async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);

    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM users');

    const [users] = await pool.query(
      `SELECT u.id, u.name, u.email, u.bio, u.profile_image, u.skills, u.github_url, u.linkedin_url, u.created_at,
        (SELECT COUNT(*) FROM connections WHERE following_id = u.id) AS followers_count,
        (SELECT COUNT(*) FROM connections WHERE follower_id = u.id) AS following_count
       FROM users u
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    res.json({ users, pagination: paginationMeta(total, page, limit) });
  } catch (error) {
    console.error('GetUsers error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Get user by ID with follower/following counts
 * GET /api/users/:id
 * Uses JOIN-like subqueries for relational data
 */
const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    const [users] = await pool.query(
      `SELECT u.id, u.name, u.email, u.bio, u.profile_image, u.skills, u.github_url, u.linkedin_url, u.created_at,
        (SELECT COUNT(*) FROM connections WHERE following_id = u.id) AS followers_count,
        (SELECT COUNT(*) FROM connections WHERE follower_id = u.id) AS following_count
       FROM users u
       WHERE u.id = ?`,
      [id]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Check if the requesting user follows this user
    let isFollowing = false;
    if (req.user) {
      const [connections] = await pool.query(
        'SELECT id FROM connections WHERE follower_id = ? AND following_id = ?',
        [req.user.id, id]
      );
      isFollowing = connections.length > 0;
    }

    res.json({ user: { ...users[0], isFollowing } });
  } catch (error) {
    console.error('GetUserById error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Update user profile
 * PUT /api/users/:id
 */
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Only allow users to update their own profile
    if (parseInt(id) !== req.user.id) {
      return res.status(403).json({ message: 'You can only update your own profile.' });
    }

    const { name, bio, profile_image, skills, github_url, linkedin_url } = req.body;

    if (!name) {
      return res.status(400).json({ message: 'Name is required.' });
    }

    // Accept same-origin upload paths or http(s) URLs; reject anything else.
    let profileImage = null;
    if (typeof profile_image === 'string' && profile_image.trim()) {
      const v = profile_image.trim().slice(0, 500);
      if (v.startsWith('/uploads/') || /^https?:\/\/.+/i.test(v)) profileImage = v;
      else return res.status(400).json({ message: 'Invalid profile image URL.' });
    }

    // Profile links are rendered into <a href> — only http(s) may be stored.
    const { cleanLinkUrl, cleanText } = require('../utils/sanitize');
    const github = cleanLinkUrl(github_url);
    if (github === undefined) return res.status(400).json({ message: 'Invalid GitHub URL. Only http(s) links are allowed.' });
    const linkedin = cleanLinkUrl(linkedin_url);
    if (linkedin === undefined) return res.status(400).json({ message: 'Invalid LinkedIn URL. Only http(s) links are allowed.' });

    await pool.query(
      `UPDATE users SET name = ?, bio = ?, profile_image = ?, skills = ?, github_url = ?, linkedin_url = ?
       WHERE id = ?`,
      [name.trim().slice(0, 100), cleanText(bio, 2000), profileImage, cleanText(skills, 500), github, linkedin, id]
    );

    // Return updated user
    const [users] = await pool.query(
      'SELECT id, name, email, bio, profile_image, skills, github_url, linkedin_url, created_at FROM users WHERE id = ?',
      [id]
    );

    res.json({ message: 'Profile updated successfully.', user: users[0] });
  } catch (error) {
    console.error('UpdateUser error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Search users by name
 * GET /api/users/search?q=query&page=1&limit=10
 * Uses LIKE with parameterized query for SQL injection prevention.
 * NOTE: leading-wildcard LIKE cannot use an index (inherent to substring
 * search); pagination still bounds every response to one page of rows.
 */
const searchUsers = async (req, res) => {
  try {
    const { q } = req.query;

    if (!q || q.trim().length === 0) {
      return res.json({ users: [] });
    }
    const { page, limit, offset } = parsePagination(req.query);
    const like = `%${q.trim().slice(0, 100)}%`;

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM users WHERE name LIKE ? OR skills LIKE ?`,
      [like, like]
    );

    const [users] = await pool.query(
      `SELECT id, name, email, bio, profile_image, skills, github_url, linkedin_url, created_at
       FROM users
       WHERE name LIKE ? OR skills LIKE ?
       ORDER BY name ASC, id ASC
       LIMIT ? OFFSET ?`,
      [like, like, limit, offset]
    );

    res.json({ users, pagination: paginationMeta(total, page, limit) });
  } catch (error) {
    console.error('SearchUsers error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

module.exports = { getUsers, getUserById, updateUser, searchUsers };
