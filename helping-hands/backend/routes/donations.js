const express = require('express');
const mongoose = require('mongoose');
const Donation = require('../models/Donation');

const router = express.Router();

router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid donation reference' });
    }
    const donation = await Donation.findById(req.params.id).select(
      'receiptId type amount currency donorName status razorpayPaymentId paidAt createdAt'
    ).lean();
    if (!donation) return res.status(404).json({ success: false, message: 'Donation not found' });
    return res.json({ success: true, donation });
  } catch (error) {
    console.error('Donation lookup failed:', error.message);
    return res.status(500).json({ success: false, message: 'Unable to retrieve donation' });
  }
});

module.exports = router;
