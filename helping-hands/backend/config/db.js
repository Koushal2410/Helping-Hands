const mongoose = require("mongoose");

module.exports = async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI is required');
  // Keep normal Mongoose initialization buffering: models are compiled before
  // startup completes, and model.init() must wait for the connected database.
  await mongoose.connect(uri);
  console.log("MongoDB connected");
};
