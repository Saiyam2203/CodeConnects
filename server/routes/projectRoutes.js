const express = require('express');
const router = express.Router();
const { getProjects, getProjectsByUser, createProject, updateProject, deleteProject } = require('../controllers/projectController');
const auth = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

// All project routes are protected
router.get('/', auth, getProjects);
router.get('/user/:userId', auth, getProjectsByUser);
router.post('/', auth, writeLimiter, createProject);
router.put('/:id', auth, writeLimiter, updateProject);
router.delete('/:id', auth, writeLimiter, deleteProject);

module.exports = router;
