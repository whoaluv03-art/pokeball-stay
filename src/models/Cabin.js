const mongoose = require("mongoose");

const cabinSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  location: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  capacity: { type: Number, required: true, min: 1 },
  image: { type: String, default: "" },
  description: { type: String, default: "" },
  features: { type: [String], default: [] }
}, { timestamps: true });

module.exports = mongoose.models.Cabin || mongoose.model("Cabin", cabinSchema);
