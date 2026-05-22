import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Driver from './models/Driver.js';
import Shipment from './models/Shipment.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shiptrack';

// Dual-Mode DB Flag
let isInMemoryMode = false;

// In-Memory Database Fallback Store
const memoryDb = {
  drivers: [],
  shipments: []
};

// Database Connection
mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log('💚 Connected to MongoDB database successfully.');
  })
  .catch((err) => {
    console.warn('⚠️ MongoDB connection failed. Falling back to IN-MEMORY DATABASE mode.');
    console.warn(`Reason: ${err.message}`);
    isInMemoryMode = true;
  });

// Helper for generating unique Tracking ID
function generateTrackingId() {
  return 'ST-' + Math.floor(100000 + Math.random() * 900000);
}

// ==========================================
// REST API ROUTES
// ==========================================

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', mode: isInMemoryMode ? 'in-memory' : 'mongodb' });
});

// 1. ADMIN LOGIN
app.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body;
  if (email === 'admin@shiptrack.com' && password === 'admin123') {
    return res.json({ token: 'mock-jwt-admin-token', user: { email, name: 'Main Admin' } });
  }
  return res.status(401).json({ error: 'Invalid admin credentials.' });
});

// 2. DASHBOARD ANALYTICS (Total Drivers, Completed, Pending Deliveries)
app.get('/api/analytics', async (req, res) => {
  try {
    let totalDrivers = 0;
    let totalShipments = 0;
    let deliveredShipments = 0;
    let pendingShipments = 0;

    if (isInMemoryMode) {
      totalDrivers = memoryDb.drivers.length;
      totalShipments = memoryDb.shipments.length;
      deliveredShipments = memoryDb.shipments.filter(s => s.status === 'delivered').length;
      pendingShipments = memoryDb.shipments.filter(s => s.status !== 'delivered').length;
    } else {
      totalDrivers = await Driver.countDocuments();
      totalShipments = await Shipment.countDocuments();
      deliveredShipments = await Shipment.countDocuments({ status: 'delivered' });
      pendingShipments = await Shipment.countDocuments({ status: { $ne: 'delivered' } });
    }

    res.json({
      totalDrivers,
      totalShipments,
      deliveredShipments,
      pendingShipments
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. ADD DRIVER (Admin Action)
app.post('/api/drivers', async (req, res) => {
  try {
    const { name, phone, email, password, licenseNumber, vehicleNumber, aadhaarNumber, profilePhoto, isActive } = req.body;
    if (!name || !phone || !email || !password || !licenseNumber || !vehicleNumber || !aadhaarNumber) {
      return res.status(400).json({ error: 'All fields (name, phone, email, password, licenseNumber, vehicleNumber, aadhaarNumber) are required.' });
    }

    if (isInMemoryMode) {
      const exists = memoryDb.drivers.some(d => d.email === email || d.phone === phone);
      if (exists) return res.status(400).json({ error: 'Driver with this email/phone already exists.' });

      const newDriver = {
        _id: new mongoose.Types.ObjectId().toString(),
        name,
        phone,
        email,
        password,
        licenseNumber,
        vehicleNumber,
        aadhaarNumber,
        profilePhoto,
        isActive: isActive !== undefined ? isActive : true,
        status: 'offline',
        currentLocation: { lat: null, lng: null, updatedAt: null },
        createdAt: new Date()
      };
      memoryDb.drivers.push(newDriver);
      return res.status(201).json(newDriver);
    } else {
      const newDriver = new Driver({
        name,
        phone,
        email,
        password,
        licenseNumber,
        vehicleNumber,
        aadhaarNumber,
        profilePhoto,
        isActive: isActive !== undefined ? isActive : true
      });
      await newDriver.save();
      return res.status(201).json(newDriver);
    }
  } catch (error) {
    console.error('Error adding driver:', error);
    res.status(500).json({ error: error.message });
  }
});

// 4. LIST DRIVERS
app.get('/api/drivers', async (req, res) => {
  try {
    if (isInMemoryMode) {
      return res.json(memoryDb.drivers);
    } else {
      const drivers = await Driver.find().sort({ createdAt: -1 });
      return res.json(drivers);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. CREATE SHIPMENT (Admin Action)
app.post('/api/shipments', async (req, res) => {
  try {
    const { 
      recipientName, 
      recipientPhone, 
      destinationAddress, 
      destinationCoords, 
      assignedDriver,
      parcelType,
      parcelWeight,
      parcelSize,
      parcelDescription,
      parcelValue
    } = req.body;
    if (
      !recipientName || 
      !recipientPhone || 
      !destinationAddress || 
      !destinationCoords || 
      !assignedDriver ||
      !parcelType ||
      parcelWeight === undefined ||
      !parcelSize ||
      !parcelDescription ||
      parcelValue === undefined
    ) {
      return res.status(400).json({ error: 'All shipment fields, including parcel details, are required.' });
    }

    // Validate enum fields
    const validTypes = ['Document', 'Electronics', 'Food', 'Clothing', 'Fragile'];
    const validSizes = ['Small', 'Medium', 'Large'];
    if (!validTypes.includes(parcelType)) {
      return res.status(400).json({ error: 'Invalid parcel type.' });
    }
    if (!validSizes.includes(parcelSize)) {
      return res.status(400).json({ error: 'Invalid parcel size.' });
    }

    const trackingId = generateTrackingId();

    if (isInMemoryMode) {
      const driver = memoryDb.drivers.find(d => d._id === assignedDriver);
      if (!driver) return res.status(404).json({ error: 'Driver not found.' });

      const newShipment = {
        _id: new mongoose.Types.ObjectId().toString(),
        trackingId,
        recipientName,
        recipientPhone,
        destinationAddress,
        destinationCoords,
        assignedDriver: {
          _id: driver._id,
          name: driver.name,
          phone: driver.phone,
          email: driver.email
        },
        parcelType,
        parcelWeight: Number(parcelWeight),
        parcelSize,
        parcelDescription,
        parcelValue: Number(parcelValue),
        status: 'pending',
        statusLogs: [
          { status: 'pending', timestamp: new Date(), description: 'Shipment created and assigned.' }
        ],
        deliveryProofUrl: null,
        createdAt: new Date()
      };
      memoryDb.shipments.push(newShipment);
      return res.status(201).json(newShipment);
    } else {
      const newShipment = new Shipment({
        trackingId,
        recipientName,
        recipientPhone,
        destinationAddress,
        destinationCoords,
        assignedDriver,
        parcelType,
        parcelWeight: Number(parcelWeight),
        parcelSize,
        parcelDescription,
        parcelValue: Number(parcelValue),
        status: 'pending',
        statusLogs: [{ status: 'pending', description: 'Shipment created and assigned.' }]
      });
      await newShipment.save();
      const populated = await Shipment.findById(newShipment._id).populate('assignedDriver');
      return res.status(201).json(populated);
    }
  } catch (error) {
    console.error('Error creating shipment:', error);
    res.status(500).json({ error: error.message });
  }
});

// 6. LIST ALL SHIPMENTS
app.get('/api/shipments', async (req, res) => {
  try {
    if (isInMemoryMode) {
      return res.json(memoryDb.shipments);
    } else {
      const shipments = await Shipment.find().populate('assignedDriver').sort({ createdAt: -1 });
      return res.json(shipments);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. GET SINGLE SHIPMENT (BY ID)
app.get('/api/shipments/:id', async (req, res) => {
  try {
    if (isInMemoryMode) {
      const shipment = memoryDb.shipments.find(s => s._id === req.params.id);
      if (!shipment) return res.status(404).json({ error: 'Shipment not found' });
      return res.json(shipment);
    } else {
      const shipment = await Shipment.findById(req.params.id).populate('assignedDriver');
      if (!shipment) return res.status(404).json({ error: 'Shipment not found' });
      return res.json(shipment);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 8. GET SINGLE SHIPMENT BY TRACKING ID (For Customer Tracking App)
app.get('/api/shipments/track/:trackingId', async (req, res) => {
  try {
    const { trackingId } = req.params;
    if (isInMemoryMode) {
      const shipment = memoryDb.shipments.find(s => s.trackingId.toUpperCase() === trackingId.toUpperCase());
      if (!shipment) return res.status(404).json({ error: 'Tracking ID not found.' });
      return res.json(shipment);
    } else {
      const shipment = await Shipment.findOne({ trackingId: new RegExp(`^${trackingId}$`, 'i') }).populate('assignedDriver');
      if (!shipment) return res.status(404).json({ error: 'Tracking ID not found.' });
      return res.json(shipment);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 9. DRIVER LOGIN (For Mobile App)
app.post('/api/driver/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required.' });
    }

    if (isInMemoryMode) {
      const driver = memoryDb.drivers.find(d => d.email === email && d.password === password);
      if (!driver) return res.status(401).json({ error: 'Invalid credentials.' });
      if (driver.isActive === false) return res.status(403).json({ error: 'This driver account is inactive.' });
      driver.status = 'online';
      return res.json(driver);
    } else {
      const driver = await Driver.findOne({ email, password });
      if (!driver) return res.status(401).json({ error: 'Invalid credentials.' });
      if (driver.isActive === false) return res.status(403).json({ error: 'This driver account is inactive.' });
      driver.status = 'online';
      await driver.save();
      return res.json(driver);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 10. GET ACTIVE SHIPMENT FOR DRIVER (Mobile App)
app.get('/api/driver/shipments/:driverId', async (req, res) => {
  try {
    const { driverId } = req.params;
    if (isInMemoryMode) {
      const active = memoryDb.shipments.filter(
        s => (s.assignedDriver._id === driverId || s.assignedDriver === driverId) && 
             s.status !== 'delivered' && s.status !== 'failed'
      );
      return res.json(active);
    } else {
      const active = await Shipment.find({
        assignedDriver: driverId,
        status: { $nin: ['delivered', 'failed'] }
      }).populate('assignedDriver');
      return res.json(active);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 11. UPDATE SHIPMENT STATUS (Mobile App Action)
app.put('/api/driver/shipments/:id/status', async (req, res) => {
  try {
    const { status, description } = req.body;
    if (!status) return res.status(400).json({ error: 'Status is required.' });

    if (isInMemoryMode) {
      const shipment = memoryDb.shipments.find(s => s._id === req.params.id);
      if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

      shipment.status = status;
      shipment.statusLogs.push({
        status,
        timestamp: new Date(),
        description: description || `Status updated to ${status}`
      });

      const driverId = shipment.assignedDriver._id || shipment.assignedDriver;
      const driver = memoryDb.drivers.find(d => d._id === driverId);
      if (driver) {
        if (status === 'in-transit') driver.status = 'on-delivery';
        else if (status === 'delivered') driver.status = 'online';
      }

      return res.json(shipment);
    } else {
      const shipment = await Shipment.findById(req.params.id);
      if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

      shipment.status = status;
      shipment.statusLogs.push({
        status,
        description: description || `Status updated to ${status}`
      });
      await shipment.save();

      const driver = await Driver.findById(shipment.assignedDriver);
      if (driver) {
        if (status === 'in-transit') driver.status = 'on-delivery';
        else if (status === 'delivered') driver.status = 'online';
        await driver.save();
      }

      const populated = await Shipment.findById(shipment._id).populate('assignedDriver');
      return res.json(populated);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 12. DELIVER SHIPMENT WITH PHOTO PROOF (Mobile App Action)
app.post('/api/driver/shipments/:id/deliver', async (req, res) => {
  try {
    const { proofImage } = req.body;
    const proofUrl = proofImage || 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?q=80&w=400';

    if (isInMemoryMode) {
      const shipment = memoryDb.shipments.find(s => s._id === req.params.id);
      if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

      shipment.status = 'delivered';
      shipment.deliveryProofUrl = proofUrl;
      shipment.statusLogs.push({
        status: 'delivered',
        timestamp: new Date(),
        description: 'Package delivered successfully. Photo proof uploaded.'
      });

      const driverId = shipment.assignedDriver._id || shipment.assignedDriver;
      const driver = memoryDb.drivers.find(d => d._id === driverId);
      if (driver) driver.status = 'online';

      return res.json(shipment);
    } else {
      const shipment = await Shipment.findById(req.params.id);
      if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

      shipment.status = 'delivered';
      shipment.deliveryProofUrl = proofUrl;
      shipment.statusLogs.push({
        status: 'delivered',
        description: 'Package delivered successfully. Photo proof uploaded.'
      });
      await shipment.save();

      const driver = await Driver.findById(shipment.assignedDriver);
      if (driver) {
        driver.status = 'online';
        await driver.save();
      }

      const populated = await Shipment.findById(shipment._id).populate('assignedDriver');
      return res.json(populated);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// SOCKET.IO REALTIME EVENTS
// ==========================================

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

io.on('connection', (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);

  socket.on('join-shipment', (shipmentId) => {
    socket.join(`shipment:${shipmentId}`);
    console.log(`📡 Socket ${socket.id} joined tracking room: shipment:${shipmentId}`);
  });

  socket.on('driver-location-update', async (data) => {
    const { driverId, shipmentId, lat, lng } = data;
    if (!driverId || !lat || !lng) return;

    if (isInMemoryMode) {
      const driver = memoryDb.drivers.find(d => d._id === driverId);
      if (driver) {
        driver.currentLocation = { lat, lng, updatedAt: new Date() };
      }
    } else {
      try {
        await Driver.findByIdAndUpdate(driverId, {
          currentLocation: { lat, lng, updatedAt: new Date() }
        });
      } catch (err) {
        console.error('Error updating driver location:', err.message);
      }
    }

    if (shipmentId) {
      io.to(`shipment:${shipmentId}`).emit('live-location-stream', {
        lat,
        lng,
        timestamp: new Date()
      });
    }

    io.emit('driver-location-changed', {
      driverId,
      shipmentId,
      lat,
      lng,
      timestamp: new Date()
    });
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`🚀 Central Backend running on http://localhost:${PORT}`);
});
