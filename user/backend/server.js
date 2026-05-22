import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import http from 'http';
import Driver from './models/Driver.js';
import Shipment from './models/Shipment.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5001;
const ADMIN_BACKEND_URL = process.env.ADMIN_BACKEND_URL || 'http://localhost:5000';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shiptrack';

// Dual-Mode DB Flag
let isInMemoryMode = false;

// Database Connection
mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log('💚 User Backend connected to MongoDB database successfully.');
  })
  .catch((err) => {
    console.warn('⚠️ User Backend: MongoDB connection failed. Falling back to IN-MEMORY/PROXY mode.');
    console.warn(`Reason: ${err.message}`);
    isInMemoryMode = true;
  });

// HTTP Helper to query admin backend when in In-Memory/Proxy mode
function fetchFromAdmin(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          if (res.statusCode >= 400) {
            reject(new Error(data || `Status ${res.statusCode}`));
          } else {
            resolve(JSON.parse(data));
          }
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', (err) => reject(err));
  });
}

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', mode: isInMemoryMode ? 'in-memory-proxy' : 'mongodb', port: PORT });
});

// GET SINGLE SHIPMENT BY TRACKING ID (For Customer Tracking App)
const trackShipment = async (req, res) => {
  try {
    const { trackingId } = req.params;
    if (isInMemoryMode) {
      console.log(`📡 User Backend: Proxying tracking request for ${trackingId} to Admin Backend`);
      const shipment = await fetchFromAdmin(`${ADMIN_BACKEND_URL}/api/shipments/track/${trackingId}`);
      return res.json(shipment);
    } else {
      console.log(`📡 User Backend: Fetching tracking request for ${trackingId} from MongoDB`);
      const shipment = await Shipment.findOne({ trackingId: new RegExp(`^${trackingId}$`, 'i') }).populate('assignedDriver');
      if (!shipment) return res.status(404).json({ error: 'Tracking ID not found.' });
      return res.json(shipment);
    }
  } catch (error) {
    console.error('Error tracking shipment:', error.message);
    res.status(500).json({ error: error.message });
  }
};

app.get('/api/shipments/track/:trackingId', trackShipment);
app.get('/api/user/track/:trackingId', trackShipment);

// Create HTTP and WebSocket Server
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Handle incoming customer socket connections
io.on('connection', (socket) => {
  console.log(`🔌 Customer socket client connected: ${socket.id}`);

  socket.on('join-shipment', (shipmentId) => {
    socket.join(`shipment:${shipmentId}`);
    console.log(`📡 User Backend: Socket ${socket.id} joined tracking room: shipment:${shipmentId}`);
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Customer socket client disconnected: ${socket.id}`);
  });
});

// Setup WebSocket Client to listen to Admin Backend (Port 5000)
console.log(`🔗 Connecting to Central Admin WebSocket Server at ${ADMIN_BACKEND_URL}`);
const adminSocket = ioClient(ADMIN_BACKEND_URL, {
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000
});

adminSocket.on('connect', () => {
  console.log('💚 Connected to Central Admin WebSocket Server as client.');
});

adminSocket.on('connect_error', (error) => {
  console.warn('⚠️ Connection to Central Admin WebSocket failed:', error.message);
});

// Listen for global driver location updates from admin backend and relay to active tracking rooms
adminSocket.on('driver-location-changed', (data) => {
  const { shipmentId, lat, lng, timestamp } = data;
  if (shipmentId) {
    console.log(`📡 User Backend: Relaying live location for shipment ${shipmentId} -> lat: ${lat}, lng: ${lng}`);
    io.to(`shipment:${shipmentId}`).emit('live-location-stream', {
      lat,
      lng,
      timestamp: timestamp || new Date()
    });
  }
});

adminSocket.on('disconnect', (reason) => {
  console.warn('⚠️ Disconnected from Central Admin WebSocket server. Reason:', reason);
});

httpServer.listen(PORT, () => {
  console.log(`🚀 User Backend running on http://localhost:${PORT}`);
});
