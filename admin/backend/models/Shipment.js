import mongoose from 'mongoose';

const ShipmentSchema = new mongoose.Schema({
  trackingId: { type: String, required: true, unique: true },
  recipientName: { type: String, required: true },
  recipientPhone: { type: String, required: true },
  destinationAddress: { type: String, required: true },
  destinationCoords: {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true }
  },
  assignedDriver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
  parcelType: { type: String, enum: ['Document', 'Electronics', 'Food', 'Clothing', 'Fragile'], required: true },
  parcelWeight: { type: Number, required: true },
  parcelSize: { type: String, enum: ['Small', 'Medium', 'Large'], required: true },
  parcelDescription: { type: String, required: true },
  parcelValue: { type: Number, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'dispatched', 'in-transit', 'delivered', 'failed'], 
    default: 'pending' 
  },
  statusLogs: [
    {
      status: { type: String, required: true },
      timestamp: { type: Date, default: Date.now },
      description: { type: String }
    }
  ],
  deliveryProofUrl: { type: String },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.models.Shipment || mongoose.model('Shipment', ShipmentSchema);
