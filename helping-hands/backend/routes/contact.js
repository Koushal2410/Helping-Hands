const express = require('express');
const { body, validationResult } = require('express-validator');
const { Contact } = require('../models/records');
const router = express.Router();
router.post('/send', [
  body('name').isString().bail().trim().isLength({ min: 1, max: 120 }),
  body('email').isString().bail().trim().isEmail().isLength({ max: 254 }),
  body('subject').optional().isString().bail().trim().isLength({ max: 200 }),
  body('message').isString().bail().trim().isLength({ min: 10, max: 5000 }),
], async (req, res, next) => {
  if (!validationResult(req).isEmpty()) return res.status(400).json({ success: false, message: 'Please enter valid contact details and a message of at least 10 characters.' });
  try {
    const { name, email, subject, message } = req.body;
    await Contact.create({ name, email, subject, message });
    res.status(201).json({ success: true, message: 'Your message has been saved for the team.' });
  } catch (error) { next(error); }
});
module.exports = router;
