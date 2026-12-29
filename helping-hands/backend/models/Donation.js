// Compatibility entry point for the previous payment branch. All new writes
// use the same schema and existing donations collection.
module.exports = require('./records').Donation;
