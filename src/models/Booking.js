const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema({
  cabin: { type: mongoose.Schema.Types.ObjectId, ref: "Cabin", required: true },
  cabinName: { type: String, required: true, trim: true },
  guestName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
  checkIn: { type: Date, required: true },
  checkInDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  nights: { type: Number, required: true, min: 1, max: 30 },
  guests: { type: Number, required: true, min: 1 },
  pricePerNight: { type: Number, required: true, min: 0 },
  totalPrice: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["pending", "confirmed", "cancelled"], default: "pending" }
}, { timestamps: true });

module.exports = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);
