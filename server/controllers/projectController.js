const { pool } = require('../config/db');
const { parsePagination, paginationMeta } = require('../utils/pagination');

/**
 * Get all projects
 * GET /api/projects?page=1&limit=10
 */
const getProjects = async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);

    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM projects');

    const [projects] = await pool.query(
      `SELECT p.*, u.name AS user_name, u.profile_image AS user_profile_image
       FROM projects p
       JOIN users u ON p.user_id = u.id
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    res.json({ projects, pagination: paginationMeta(total, page, limit) });
  } catch (error) {
    console.error('GetProjects error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Get projects by user ID
 * GET /api/projects/user/:userId?page=1&limit=10
 * Demonstrates: One-to-Many relationship query
 */
const getProjectsByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { page, limit, offset } = parsePagination(req.query);

    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) AS total FROM projects WHERE user_id = ?',
      [userId]
    );

    const [projects] = await pool.query(
      `SELECT p.*, u.name AS user_name, u.profile_image AS user_profile_image
       FROM projects p
       JOIN users u ON p.user_id = u.id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [userId, limit, offset]
    );

    res.json({ projects, pagination: paginationMeta(total, page, limit) });
  } catch (error) {
    console.error('GetProjectsByUser error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Create a project
 * POST /api/projects
 */
function sanitizeMediaUrl(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return null;
  const v = value.trim().slice(0, 500);
  if (v.startsWith('/uploads/')) return v;
  if (/^https?:\/\/.+/i.test(v)) return v;
  return null;
}

const { cleanLinkUrl, cleanText } = require('../utils/sanitize');

// Outbound links are rendered into <a href> — only http(s) may be stored.
// Returns a 400 response when a dangerous URL is supplied, else the clean values.
function cleanProjectLinks(github_url, live_url) {
  const github = cleanLinkUrl(github_url);
  if (github === undefined) return { error: 'Invalid GitHub URL. Only http(s) links are allowed.' };
  const live = cleanLinkUrl(live_url);
  if (live === undefined) return { error: 'Invalid live demo URL. Only http(s) links are allowed.' };
  return { github, live };
}

const createProject = async (req, res) => {
  try {
    const userId = req.user.id;
    const { title, description, technologies, github_url, live_url, image_url } = req.body;

    if (!title || title.trim().length === 0) {
      return res.status(400).json({ message: 'Project title is required.' });
    }
    if (description && description.length > 10000) {
      return res.status(400).json({ message: 'Project description is too long (max 10000 characters).' });
    }
    const links = cleanProjectLinks(github_url, live_url);
    if (links.error) return res.status(400).json({ message: links.error });

    const [result] = await pool.query(
      `INSERT INTO projects (user_id, title, description, technologies, github_url, live_url, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, title.trim().slice(0, 255), description || null, cleanText(technologies, 500), links.github, links.live, sanitizeMediaUrl(image_url)]
    );

    const [projects] = await pool.query(
      `SELECT p.*, u.name AS user_name, u.profile_image AS user_profile_image
       FROM projects p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [result.insertId]
    );

    res.status(201).json({ message: 'Project created.', project: projects[0] });
  } catch (error) {
    console.error('CreateProject error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Update a project
 * PUT /api/projects/:id
 */
const updateProject = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { title, description, technologies, github_url, live_url, image_url } = req.body;

    // Check ownership
    const [existing] = await pool.query('SELECT user_id FROM projects WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    if (existing[0].user_id !== userId) {
      return res.status(403).json({ message: 'You can only edit your own projects.' });
    }

    if (!title || title.trim().length === 0) {
      return res.status(400).json({ message: 'Project title is required.' });
    }
    if (description && description.length > 10000) {
      return res.status(400).json({ message: 'Project description is too long (max 10000 characters).' });
    }
    const links = cleanProjectLinks(github_url, live_url);
    if (links.error) return res.status(400).json({ message: links.error });

    await pool.query(
      `UPDATE projects SET title = ?, description = ?, technologies = ?, github_url = ?, live_url = ?, image_url = ?
       WHERE id = ?`,
      [title.trim().slice(0, 255), description || null, cleanText(technologies, 500), links.github, links.live, sanitizeMediaUrl(image_url), id]
    );

    const [projects] = await pool.query(
      `SELECT p.*, u.name AS user_name, u.profile_image AS user_profile_image
       FROM projects p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [id]
    );

    res.json({ message: 'Project updated.', project: projects[0] });
  } catch (error) {
    console.error('UpdateProject error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

/**
 * Delete a project
 * DELETE /api/projects/:id
 */
const deleteProject = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Check ownership
    const [existing] = await pool.query('SELECT user_id FROM projects WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    if (existing[0].user_id !== userId) {
      return res.status(403).json({ message: 'You can only delete your own projects.' });
    }

    await pool.query('DELETE FROM projects WHERE id = ?', [id]);

    res.json({ message: 'Project deleted.' });
  } catch (error) {
    console.error('DeleteProject error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

module.exports = { getProjects, getProjectsByUser, createProject, updateProject, deleteProject };
