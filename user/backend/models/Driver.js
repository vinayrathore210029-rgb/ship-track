import mongoose from 'mongoose';

const DriverSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  licenseNumber: { type: String, required: true },
  vehicleNumber: { type: String, required: true },
  aadhaarNumber: { type: String, required: true },
  profilePhoto: { type: String },
  isActive: { type: Boolean, default: true },
  status: { type: String, enum: ['online', 'offline', 'on-delivery'], default: 'offline' },
  currentLocation: {
    lat: { type: Number },
    lng: { type: Number },
    updatedAt: { type: Date }
  },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.models.Driver || mongoose.model('Driver', DriverSchema);
