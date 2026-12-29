// Legacy demo endpoints are disabled. All roles authenticate via /api/auth.
const express = require('express');
const router = express.Router();
router.use((req, res) => res.status(410).json({ success: false, message: 'Please use the current Helping Hands sign-in and password reset pages.' }));
module.exports = router;
