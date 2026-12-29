const mongoose = require("mongoose");

mongoose.set('bufferCommands', false);
module.exports = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);
  console.log("MongoDB connected");
};
