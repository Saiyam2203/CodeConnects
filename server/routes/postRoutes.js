const express = require('express');
const router = express.Router();
const { getPosts, getPostsByUser, createPost, updatePost, deletePost } = require('../controllers/postController');
const { likePost, unlikePost } = require('../controllers/likeController');
const { getComments, createComment, deleteComment } = require('../controllers/commentController');
const auth = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimit');

// All post routes are protected
router.get('/', auth, getPosts);
router.get('/user/:userId', auth, getPostsByUser);
router.post('/', auth, writeLimiter, createPost);
router.put('/:id', auth, writeLimiter, updatePost);
router.delete('/:id', auth, writeLimiter, deletePost);

// Like routes nested under posts
router.post('/:id/like', auth, writeLimiter, likePost);
router.delete('/:id/like', auth, writeLimiter, unlikePost);

// Comment routes nested under posts
router.get('/:id/comments', auth, getComments);
router.post('/:id/comments', auth, writeLimiter, createComment);

module.exports = router;
