const express = require('express');
const Schedule = require('../models/schedule');
const Device = require('../models/device');
const AWS = require('aws-sdk');
const router = express.Router();

// Initialize AWS IoT
const iotData = new AWS.IotData({ 
    endpoint: process.env.AWS_IOT_ENDPOINT,
    region: process.env.AWS_REGION || 'ap-south-1'
});

// In-memory storage for schedules
let schedulesStorage = [];

// Schedule checker function (runs every minute)
function checkSchedules() {
    const now = new Date();
    const currentTime = now.toTimeString().slice(0, 5); // HH:MM
    const currentDay = now.getDay(); // 0-6 (Sunday-Saturday)
    
    console.log('Checking schedules...', { currentTime, currentDay });
    
    schedulesStorage.forEach(schedule => {
        if (schedule.enabled && schedule.time === currentTime) {
            // Check if today is in the scheduled days
            const daysMap = { 'sun': 0, 'mon': 1, 'tue': 2, 'wed': 3, 'thu': 4, 'fri': 5, 'sat': 6 };
            const shouldRunToday = schedule.days.length === 0 || 
                                 schedule.days.some(day => daysMap[day.toLowerCase()] === currentDay);
            
            if (shouldRunToday) {
                console.log('Executing schedule:', schedule.scheduleId);
                executeSchedule(schedule);
            }
        }
    });
}

// Execute a schedule
function executeSchedule(schedule) {
    const topic = `devices/${schedule.deviceId}/control`;
    const state = schedule.action === 'on';
    const message = JSON.stringify({ [schedule.relay]: state });
    
    console.log('Executing schedule:', { topic, message });
    
    iotData.publish({
        topic: topic,
        payload: message,
        qos: 1
    }, (err) => {
        if (err) {
            console.error('Schedule execution error:', err);
        } else {
            console.log('Schedule executed successfully:', schedule.scheduleId);
        }
    });
}

// Start schedule checker (runs every minute)
setInterval(checkSchedules, 60000);

// Get all schedules for a user's devices
router.get('/', async (req, res) => {
  try {
    const userId = req.user.userId;
    
    // Use in-memory storage
    const userSchedules = schedulesStorage.filter(s => s.userId === userId);
    
    res.json({
      message: 'Schedules retrieved successfully',
      schedules: userSchedules
    });
  } catch (error) {
    console.error('Get schedules error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get schedules for a specific device
router.get('/device/:deviceId', async (req, res) => {
  try {
    const { deviceId } = req.params;
    const userId = req.user.userId;
    
    // Check device ownership
    const userSchedules = schedulesStorage.filter(s => 
        s.deviceId === deviceId && s.userId === userId
    );
    
    res.json({
      message: 'Schedules retrieved successfully',
      schedules: userSchedules
    });
  } catch (error) {
    console.error('Get device schedules error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create a new schedule
router.post('/', async (req, res) => {
  try {
    const { deviceId, relay, action, time, days, enabled } = req.body;
    const userId = req.user.userId;
    
    console.log('Creating schedule:', { deviceId, relay, action, time, days });
    
    // Validate input
    if (!deviceId || !relay || !action || !time) {
      return res.status(400).json({ error: 'Device ID, relay, action, and time are required' });
    }
    
    if (!['relay1', 'relay2', 'relay3', 'relay4'].includes(relay)) {
      return res.status(400).json({ error: 'Invalid relay' });
    }
    
    if (!['on', 'off'].includes(action)) {
      return res.status(400).json({ error: 'Action must be "on" or "off"' });
    }
    
    // Validate time format (HH:MM)
    if (!/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(time)) {
      return res.status(400).json({ error: 'Time must be in HH:MM format' });
    }
    
    // Create schedule
    const scheduleId = `schedule_${Date.now()}`;
    const scheduleData = {
      scheduleId,
      deviceId,
      userId,
      relay,
      action,
      time,
      days: days || [],
      enabled: enabled !== undefined ? enabled : true,
      createdAt: new Date().toISOString()
    };
    
    // Add to in-memory storage
    schedulesStorage.push(scheduleData);
    
    res.status(201).json({
      message: 'Schedule created successfully',
      schedule: scheduleData
    });
  } catch (error) {
    console.error('Create schedule error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update a schedule
router.put('/:scheduleId', async (req, res) => {
  try {
    const { scheduleId } = req.params;
    const updates = req.body;
    
    const scheduleIndex = schedulesStorage.findIndex(s => s.scheduleId === scheduleId);
    if (scheduleIndex === -1) {
      return res.status(404).json({ error: 'Schedule not found' });
    }
    
    // Check ownership
    if (schedulesStorage[scheduleIndex].userId !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    // Update schedule
    schedulesStorage[scheduleIndex] = {
      ...schedulesStorage[scheduleIndex],
      ...updates
    };
    
    res.json({
      message: 'Schedule updated successfully',
      schedule: schedulesStorage[scheduleIndex]
    });
  } catch (error) {
    console.error('Update schedule error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete a schedule
router.delete('/:scheduleId', async (req, res) => {
  try {
    const { scheduleId } = req.params;
    
    const scheduleIndex = schedulesStorage.findIndex(s => s.scheduleId === scheduleId);
    if (scheduleIndex === -1) {
      return res.status(404).json({ error: 'Schedule not found' });
    }
    
    // Check ownership
    if (schedulesStorage[scheduleIndex].userId !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    // Remove schedule
    schedulesStorage.splice(scheduleIndex, 1);
    
    res.json({
      message: 'Schedule deleted successfully'
    });
  } catch (error) {
    console.error('Delete schedule error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;