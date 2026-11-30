const mongoose = require("mongoose");

const seedStateSchema = new mongoose.Schema({
  _id: { type: String },
  completedAt: { type: Date, default: Date.now }
}, { versionKey: false });

module.exports = mongoose.models.SeedState || mongoose.model("SeedState", seedStateSchema);
