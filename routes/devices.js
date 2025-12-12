const express = require('express');
const AWS = require('aws-sdk');
const Device = require('../models/device');
const ElectricityRate = require('../models/electricityRate');
const router = express.Router();

const dynamo = new AWS.DynamoDB.DocumentClient();
const DEVICE_STATES_TABLE = process.env.DEVICE_STATES_TABLE || 'DeviceStates';

// Initialize AWS IoT
const iotData = new AWS.IotData({ 
    endpoint: process.env.AWS_IOT_ENDPOINT,
    region: process.env.AWS_REGION || 'ap-south-1'
});

// Temporary in-memory storage (primary storage for now)
let devicesStorage = [];

// Get all devices for a user
router.get('/', async (req, res) => {
    try {
        const userId = req.user.userId;
        console.log('Getting devices for user:', userId);
        
        // Use temporary storage only for now
        const devices = devicesStorage.filter(d => d.userId === userId);
        console.log('Devices from temporary storage:', devices.length);
        
        res.json({
            message: 'Devices retrieved successfully',
            devices: devices
        });
    } catch (error) {
        console.error('Get devices error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get a specific device
router.get('/:deviceId', async (req, res) => {
    try {
        const { deviceId } = req.params;
        const userId = req.user.userId;
        
        console.log('Getting device:', deviceId);
        
        // Use temporary storage only for now
        const device = devicesStorage.find(d => d.deviceId === deviceId && d.userId === userId);
        
        if (!device) {
            return res.status(404).json({ error: 'Device not found' });
        }
        
        res.json({
            message: 'Device retrieved successfully',
            device: device
        });
    } catch (error) {
        console.error('Get device error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Add a new device
router.post('/add', async (req, res) => {
    try {
        console.log('Add device request received:', req.body);
        
        const { name, deviceId, ssid, password } = req.body;
        const userId = req.user.userId;
        
        // Validate input
        if (!name || !deviceId) {
            return res.status(400).json({ error: 'Device name and Device ID are required' });
        }
        
        // Check if device already exists in temporary storage
        const existingDevice = devicesStorage.find(d => d.deviceId === deviceId);
        if (existingDevice) {
            return res.status(400).json({ error: 'Device already exists' });
        }
        
        // Create device data
        const deviceData = {
            deviceId: deviceId,
            userId: userId,
            name: name,
            ssid: ssid || '',
            password: password || '',
            createdAt: new Date().toISOString(),
            status: 'offline',
            relays: {
                relay1: false,
                relay2: false,
                relay3: false,
                relay4: false
            }
        };
        
        // Add to temporary storage
        devicesStorage.push(deviceData);
        console.log('Device added to temporary storage');
        
        res.status(201).json({
            message: 'Device added successfully',
            device: deviceData
        });
        
    } catch (error) {
        console.error('Add device error:', error);
        res.status(500).json({ error: 'Internal server error: ' + error.message });
    }
});

// Control a device relay
router.post('/:deviceId/control', async (req, res) => {
    try {
        const { deviceId } = req.params;
        const { relay, state } = req.body;
        const userId = req.user.userId;
        
        console.log('=== CONTROL REQUEST ===');
        console.log('Device:', deviceId);
        console.log('Relay:', relay);
        console.log('State:', state);
        
        // Validate input
        if (!relay || state === undefined) {
            return res.status(400).json({ error: 'Relay and state are required' });
        }
        
        if (!['relay1', 'relay2', 'relay3', 'relay4'].includes(relay)) {
            return res.status(400).json({ error: 'Invalid relay' });
        }
        
        // Find device in temporary storage
        const deviceIndex = devicesStorage.findIndex(d => d.deviceId === deviceId);
        if (deviceIndex === -1) {
            return res.status(404).json({ error: 'Device not found' });
        }
        
        const device = devicesStorage[deviceIndex];
        
        // Check if device belongs to user
        if (device.userId !== userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        
        // Publish control message to AWS IoT
        const topic = `devices/${deviceId}/control`;
        const message = JSON.stringify({ [relay]: state });
        
        console.log('Publishing to IoT:', topic, message);
        
        const params = {
            topic: topic,
            payload: message,
            qos: 1
        };
        
        iotData.publish(params, async (err, data) => {
            if (err) {
                console.error('IoT Publish Error:', err);
                return res.status(500).json({ 
                    error: 'Failed to send command to device',
                    details: err.message
                });
            }
            
            console.log('✅ IoT Publish Success');
            
            // Update device state in temporary storage
            devicesStorage[deviceIndex].relays[relay] = state;
            
            res.json({
                message: 'Command sent successfully',
                device: devicesStorage[deviceIndex]
            });
        });
        
    } catch (error) {
        console.error('Control device error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Timer control function
router.post('/:deviceId/timer', async (req, res) => {
    try {
        const { deviceId } = req.params;
        const { relay, action, duration } = req.body; // duration in minutes
        const userId = req.user.userId;
        
        console.log('=== TIMER REQUEST ===');
        console.log('Device:', deviceId);
        console.log('Relay:', relay);
        console.log('Action:', action);
        console.log('Duration:', duration, 'minutes');
        
        // Validate input
        if (!relay || !action || !duration) {
            return res.status(400).json({ error: 'Relay, action, and duration are required' });
        }
        
        if (!['relay1', 'relay2', 'relay3', 'relay4'].includes(relay)) {
            return res.status(400).json({ error: 'Invalid relay' });
        }
        
        if (!['on', 'off'].includes(action)) {
            return res.status(400).json({ error: 'Action must be "on" or "off"' });
        }
        
        // Find device
        const deviceIndex = devicesStorage.findIndex(d => d.deviceId === deviceId);
        if (deviceIndex === -1) {
            return res.status(404).json({ error: 'Device not found' });
        }
        
        const device = devicesStorage[deviceIndex];
        
        // Check ownership
        if (device.userId !== userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        
        // Convert duration to milliseconds
        const durationMs = duration * 60 * 1000;
        
        // Immediate action (turn on/off now)
        const immediateState = action === 'on';
        
        // Publish immediate command
        const topic = `devices/${deviceId}/control`;
        const immediateMessage = JSON.stringify({ [relay]: immediateState });
        
        console.log('Publishing immediate command:', immediateMessage);
        
        const params = {
            topic: topic,
            payload: immediateMessage,
            qos: 1
        };
        
        iotData.publish(params, async (err) => {
            if (err) {
                console.error('Timer immediate command error:', err);
                return res.status(500).json({ 
                    error: 'Failed to send immediate command',
                    details: err.message
                });
            }
            
            // Update device state
            devicesStorage[deviceIndex].relays[relay] = immediateState;
            
            // Schedule the reverse action
            setTimeout(() => {
                const reverseState = !immediateState;
                const reverseMessage = JSON.stringify({ [relay]: reverseState });
                
                console.log('Executing timer reverse command:', reverseMessage);
                
                iotData.publish({
                    topic: topic,
                    payload: reverseMessage,
                    qos: 1
                }, (err) => {
                    if (err) {
                        console.error('Timer reverse command error:', err);
                    } else {
                        // Update device state after timer
                        devicesStorage[deviceIndex].relays[relay] = reverseState;
                        console.log('Timer completed successfully');
                    }
                });
            }, durationMs);
            
            res.json({
                message: `Timer set successfully! Relay will turn ${action === 'on' ? 'off' : 'on'} in ${duration} minutes`,
                device: devicesStorage[deviceIndex],
                timerDuration: duration
            });
        });
        
    } catch (error) {
        console.error('Timer error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete a device
router.delete('/:deviceId', async (req, res) => {
    try {
        const { deviceId } = req.params;
        const userId = req.user.userId;
        
        // Find device in temporary storage
        const deviceIndex = devicesStorage.findIndex(d => d.deviceId === deviceId && d.userId === userId);
        if (deviceIndex === -1) {
            return res.status(404).json({ error: 'Device not found' });
        }
        
        // Remove from temporary storage
        devicesStorage.splice(deviceIndex, 1);
        
        res.json({
            message: 'Device deleted successfully'
        });
        
    } catch (error) {
        console.error('Delete device error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get device status - enhanced: prefer DynamoDB DeviceStates, fallback to in-memory
router.get('/:deviceId/status', async (req, res) => {
    try {
        const { deviceId } = req.params;
        const userId = req.user && req.user.userId;
        if (!userId) return res.status(401).json({ error: 'Authentication required' });

        // Try to read persisted latest state from DynamoDB DeviceStates (if present)
        let deviceState = null;
        try {
            const params = {
                TableName: DEVICE_STATES_TABLE,
                Key: { deviceId }
            };
            const result = await dynamo.get(params).promise();
            if (result && result.Item && result.Item.state) {
                deviceState = result.Item.state;
            }
        } catch (err) {
            console.warn('DynamoDB DeviceStates read failed, falling back to in-memory', err.message);
        }

        // Fallback: use temporary in-memory devicesStorage if DynamoDB state not found
        if (!deviceState) {
            const device = devicesStorage.find(d => d.deviceId === deviceId && d.userId === userId);
            if (!device) {
                return res.status(404).json({ error: 'Device not found' });
            }
            // Construct a minimal state from in-memory device
            deviceState = {
                deviceId: device.deviceId,
                relays: device.relays,
                status: device.status
            };
        }

        // Compute per-relay units (kWh) and totals using cumulativeEnergy fields from deviceState.powerInfo if present
        const powerInfo = deviceState.powerInfo || deviceState.powerData || {};
        let totalUnitsKWh = 0;
        const relaysComputed = {};

        for (let i = 1; i <= 4; i++) {
            const key = `relay${i}`;
            const info = powerInfo[key] || {};
            const cumulativeWh = Number(info.cumulativeEnergy || info.cumulativeEnergyWh || info.cumulativeEnergyWh || 0);
            const unitsKWh = cumulativeWh / 1000.0;
            relaysComputed[key] = {
                powerRating: Number(info.powerRating || 0),
                cumulativeEnergyWh: cumulativeWh,
                unitsKWh: unitsKWh,
                isActive: !!info.isActive
            };
            totalUnitsKWh += unitsKWh;
        }

        // Get user's current electricity rate
        let rateObj = await ElectricityRate.getCurrentRate(userId);
        if (!rateObj) rateObj = ElectricityRate.getDefaultRate();
        const ratePerUnit = Number(rateObj.ratePerUnit || 0);

        const totalCost = Math.round(totalUnitsKWh * ratePerUnit * 100) / 100;

        return res.json({
            message: 'Device status retrieved',
            deviceId,
            lastSeen: (deviceState.lastSeen || null),
            status: deviceState.status || 'unknown',
            powerInfo: relaysComputed,
            totalUnitsKWh,
            totalCost,
            ratePerUnit,
            currency: rateObj.currency || 'INR',
            rawState: deviceState // include raw state for debugging (optional)
        });
    } catch (error) {
        console.error('Get device status error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;