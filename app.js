require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const AWS = require('aws-sdk');

// Import routes
const authRoutes = require('./routes/auth');
const deviceRoutes = require('./routes/devices');
const scheduleRoutes = require('./routes/schedules');
const powerRoutes = require('./routes/power');

// Import middleware
const auth = require('./middleware/auth');

const app = express();

// Middleware
app.use(cors());
app.use(bodyParser.json());

// AWS Configuration
AWS.config.update({
  region: process.env.AWS_REGION || 'ap-south-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
});

// Mount routes (after middleware)
app.use('/api/auth', authRoutes);
app.use('/api/devices', auth, deviceRoutes);        // protect device endpoints
app.use('/api/schedules', auth, scheduleRoutes);    // protect schedules
app.use('/api/power', auth, powerRoutes);          // protect power routes

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({ 
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    services: {
      auth: 'active',
      devices: 'active',
      schedules: 'active',
      power: 'active'
    }
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'IoT Home Automation API',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      devices: '/api/devices',
      schedules: '/api/schedules',
      power: '/api/power'
    }
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Server Error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    message: error.message 
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ 
    error: 'Endpoint not found',
    path: req.originalUrl 
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Region: ${process.env.AWS_REGION}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/api/health`);
});

module.exports = app;