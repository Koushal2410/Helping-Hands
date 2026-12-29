const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { initializeRecords } = require("./models/records");
const { initializeAssignments } = require('./models/assignment');
const { initializeEvents } = require('./models/event');
const { router: authRouter, initializeAuth } = require('./routes/auth');

dotenv.config();

const app = express();
const allowedOrigins = ('https://helping-hands-tawny.vercel.app,' + (process.env.FRONTEND_URL || "http://localhost:5173"))
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed by CORS"));
  }
}));

app.use(express.json({
  verify: (req, res, buffer) => {
    req.rawBody = Buffer.from(buffer);
  }
}));

app.get("/", (req, res) => {
  res.send("Helping Hands Backend is Running Successfully!");
});

app.use('/api', (req, res, next) => {
  if (req.path !== '/health' && mongoose.connection.readyState !== 1) {
    return res.status(503).json({ success: false, message: 'Database temporarily unavailable. Please retry later.' });
  }
  next();
});
app.use("/api/donations", require("./routes/donations"));
app.use("/api/auth", authRouter);
app.use("/api/admin-auth", require("./routes/adminAuth"));
app.use("/api/volunteers", require("./routes/volunteers"));
app.use("/api/events", require("./routes/events"));
app.use("/api/assignments", require("./routes/assignments"));
app.use("/api/payments", require("./routes/payments"));
app.use("/api/contact", require("./routes/contact"));

app.get("/api/health", (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ status: "unavailable", database: "disconnected" });
  res.json({
    database: "connected",
    status: "OK",
    message: "Helping Hands API is running",
    timestamp: new Date()
  });
});

app.use((error, req, res, next) => {
  console.error('API request failed:', error.name, error.code || '');
  if (res.headersSent) return next(error);
  const invalid = error.status === 400 || error.name === 'ValidationError';
  res.status(invalid ? 400 : 503).json({ success: false, message: invalid ? 'Invalid request.' : 'Service temporarily unavailable. Please retry later.' });
});
const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => Promise.all([initializeAuth(), initializeRecords(), initializeAssignments(), initializeEvents()]))
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Server startup aborted:", error.message);
    process.exit(1);
  });

module.exports = app;

