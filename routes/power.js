const express = require('express');
const PowerConsumption = require('../models/powerConsumption');
const ElectricityRate = require('../models/electricityRate');
const router = express.Router();

// Require authentication for all handlers in this router (defensive)
router.use((req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  next();
});

// Helper function to format currency
const formatCurrency = (amount, currency = 'INR') => {
  if (currency === 'INR') {
    return `₹${amount.toFixed(2)}`;
  }
  return `$${amount.toFixed(2)}`;
};

// Helper function to calculate cost
const calculateCost = (energyKWh, ratePerUnit) => {
  return Math.round(energyKWh * ratePerUnit * 100) / 100;
};

// Convert watt-hours to kilowatt-hours (units)
const wattHoursToKiloWattHours = (wattHours) => {
  return wattHours / 1000;
};

// Receive advanced power data from IoT devices
router.post('/update', async (req, res) => {
  try {
    console.log('🔌 Power update received');
    
    const { deviceId, powerData, timestamp } = req.body;
    
    if (!deviceId || !powerData) {
      return res.status(400).json({ 
        success: false, 
        error: 'Device ID and power data are required' 
      });
    }
    
    // Get current rate or use default for India
    let currentRate = await ElectricityRate.getCurrentRate(req.user.userId);
    if (!currentRate) {
      currentRate = ElectricityRate.getDefaultRate();
    }
    
    const ratePerKWh = currentRate.ratePerUnit;
    const currency = currentRate.currency || 'INR';

    const powerRecords = powerData.map(devicePower => {
      const energyKWh = wattHoursToKiloWattHours(devicePower.energyConsumed || 0);
      const cost = calculateCost(energyKWh, ratePerKWh);

      return {
        recordId: `power_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        deviceId: deviceId,
        userId: req.user.userId,
        relay: devicePower.relay,
        powerRating: devicePower.powerRating || 0,
        energyConsumed: devicePower.energyConsumed || 0,
        energyKWh: energyKWh,
        cumulativeEnergy: devicePower.cumulativeEnergy || 0,
        hourlyEnergy: devicePower.hourlyEnergy || 0,
        totalActiveTime: devicePower.totalActiveTime || 0,
        cost: cost,
        ratePerKWh: ratePerKWh,
        currency: currency,
        timestamp: new Date().toISOString(),
        isActive: devicePower.isActive || false
      };
    });

    // Store all power records
    for (const record of powerRecords) {
      await PowerConsumption.create(record);
    }

    res.json({ 
      success: true, 
      message: 'Power data updated successfully',
      recordsProcessed: powerRecords.length,
      rateUsed: ratePerKWh,
      currency: currency
    });
  } catch (error) {
    console.error('Power update error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// Set electricity rate
router.post('/rate', async (req, res) => {
  try {
    const { ratePerUnit, currency = 'INR' } = req.body;
    
    if (!ratePerUnit || ratePerUnit <= 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'Valid rate per unit is required and must be greater than 0' 
      });
    }

    const rateData = {
      rateId: `rate_${Date.now()}`,
      ratePerUnit: parseFloat(ratePerUnit),
      currency: currency,
      isActive: 'true',
      createdAt: new Date().toISOString(),
      userId: req.user.userId
    };
    
    await ElectricityRate.create(rateData);

    res.json({ 
      success: true, 
      message: `Electricity rate updated to ${formatCurrency(ratePerUnit, currency)} per unit`,
      rate: rateData
    });
  } catch (error) {
    console.error('Rate update error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// Get current electricity rate
router.get('/rate/current', async (req, res) => {
  try {
    let currentRate = await ElectricityRate.getCurrentRate(req.user.userId);
    
    // If no rate set, return default Indian rate
    if (!currentRate) {
      currentRate = ElectricityRate.getDefaultRate();
    }
    
    res.json({ 
      success: true, 
      rate: currentRate
    });
  } catch (error) {
    console.error('Get rate error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// Get detailed power consumption summary
router.get('/summary', async (req, res) => {
  try {
    const { period = 'daily', deviceId } = req.query;
    const userId = req.user.userId;

    let startDate = new Date();
    let endDate = new Date();

    switch (period) {
      case 'hourly':
        startDate.setHours(startDate.getHours() - 1);
        break;
      case 'daily':
        startDate.setDate(startDate.getDate() - 1);
        break;
      case 'weekly':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case 'monthly':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      default:
        startDate.setDate(startDate.getDate() - 1);
    }

    let powerData;
    if (deviceId) {
      powerData = await PowerConsumption.getSummaryByDevice(deviceId, period);
    } else {
      powerData = await PowerConsumption.getByUserAndPeriod(userId, startDate.toISOString(), endDate.toISOString());
    }

    // Get current rate for currency formatting
    let currentRate = await ElectricityRate.getCurrentRate(userId);
    if (!currentRate) {
      currentRate = ElectricityRate.getDefaultRate();
    }
    const currency = currentRate.currency || 'INR';

    // Calculate detailed summary
    const summary = {};
    let totalEnergyWh = 0;
    let totalEnergyKWh = 0;
    let totalCost = 0;

    powerData.forEach(record => {
      if (!summary[record.deviceId]) {
        summary[record.deviceId] = {
          deviceId: record.deviceId,
          totalEnergyWh: 0,
          totalEnergyKWh: 0,
          totalCost: 0,
          totalCostFormatted: '',
          relays: {}
        };
      }

      if (!summary[record.deviceId].relays[record.relay]) {
        summary[record.deviceId].relays[record.relay] = {
          relay: record.relay,
          powerRating: record.powerRating || 0,
          energyWh: 0,
          energyKWh: 0,
          cost: 0,
          costFormatted: '',
          activeTime: record.totalActiveTime || 0
        };
      }

      const energyKWh = wattHoursToKiloWattHours(record.energyConsumed);
      const cost = calculateCost(energyKWh, currentRate.ratePerUnit);

      summary[record.deviceId].totalEnergyWh += record.energyConsumed;
      summary[record.deviceId].totalEnergyKWh += energyKWh;
      summary[record.deviceId].totalCost += cost;
      summary[record.deviceId].relays[record.relay].energyWh += record.energyConsumed;
      summary[record.deviceId].relays[record.relay].energyKWh += energyKWh;
      summary[record.deviceId].relays[record.relay].cost += cost;
      summary[record.deviceId].relays[record.relay].activeTime += record.totalActiveTime || 0;

      totalEnergyWh += record.energyConsumed;
      totalEnergyKWh += energyKWh;
      totalCost += cost;
    });

    // Format costs and add calculated fields
    Object.values(summary).forEach(device => {
      device.totalCostFormatted = formatCurrency(device.totalCost, currency);
      Object.values(device.relays).forEach(relay => {
        relay.costFormatted = formatCurrency(relay.cost, currency);
        relay.activeTimeHours = (relay.activeTime / 3600000).toFixed(2);
      });
    });

    res.json({
      success: true,
      period: period,
      summary: Object.values(summary),
      overall: {
        totalEnergyWh: totalEnergyWh,
        totalEnergyKWh: totalEnergyKWh,
        totalCost: totalCost,
        totalCostFormatted: formatCurrency(totalCost, currency),
        totalUnits: totalEnergyKWh,
        ratePerUnit: currentRate.ratePerUnit,
        currency: currency
      },
      fromDate: startDate.toISOString(),
      toDate: endDate.toISOString()
    });
  } catch (error) {
    console.error('Power summary error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// Configure device power ratings
router.post('/configure', async (req, res) => {
  try {
    const { deviceId, powerConfig } = req.body;
    
    if (!deviceId || !powerConfig || !Array.isArray(powerConfig)) {
      return res.status(400).json({ 
        success: false, 
        error: 'Device ID and powerConfig array are required' 
      });
    }

    // Prepare AWS IoT Data client
    const AWS = require('aws-sdk');
    const iotData = new AWS.IotData({ endpoint: process.env.AWS_IOT_ENDPOINT });

    // Get current user rate as default price-per-kWh
    let currentRate = {};
    try {
      currentRate = (await ElectricityRate.getCurrentRate(req.user.userId)) || ElectricityRate.getDefaultRate();
    } catch (err) {
      currentRate = ElectricityRate.getDefaultRate();
    }
    const defaultPrice = parseFloat(currentRate.ratePerUnit || 0);

    // Build arrays for batch /config (indexes 0..3 for relay1..relay4)
    const powerRatingsArr = [0, 0, 0, 0];
    const pricesArr = [defaultPrice, defaultPrice, defaultPrice, defaultPrice];

    // Normalize incoming config and publish per-relay messages
    const publishPromises = [];
    for (const cfg of powerConfig) {
      // Accept both "relay":"relay1" and "relay":1
      let relayIndex = -1;
      if (typeof cfg.relay === 'string' && cfg.relay.toLowerCase().startsWith('relay')) {
        relayIndex = parseInt(cfg.relay.replace(/[^0-9]/g, ''), 10) - 1;
      } else if (typeof cfg.relay === 'number') {
        relayIndex = cfg.relay - 1;
      }

      const powerRating = parseFloat(cfg.powerRating || 0);
      const pricePerKWh = (typeof cfg.pricePerKWh !== 'undefined') ? parseFloat(cfg.pricePerKWh) : defaultPrice;

      if (relayIndex >= 0 && relayIndex < 4) {
        powerRatingsArr[relayIndex] = powerRating;
        pricesArr[relayIndex] = pricePerKWh;

        // Publish per-relay message matching firmware expectation:
        // {"relay":1,"powerRating":60,"pricePerKWh":6.5}
        const topic = `devices/${deviceId}/powerconfig`;
        const payload = {
          relay: relayIndex + 1,
          powerRating: powerRating,
          pricePerKWh: pricePerKWh
        };
        publishPromises.push(iotData.publish({
          topic,
          payload: JSON.stringify(payload),
          qos: 1,
          retain: true
        }).promise());
      }
    }

    // Also publish a batch /config message the firmware accepts:
    // { "powerRatings":[60,100,0,0], "prices":[6.5,6.5,6.5,6.5] }
    const batchTopic = `devices/${deviceId}/config`;
    const batchPayload = {
      powerRatings: powerRatingsArr,
      prices: pricesArr,
      timestamp: new Date().toISOString()
    };
    publishPromises.push(iotData.publish({
      topic: batchTopic,
      payload: JSON.stringify(batchPayload),
      qos: 1,
      retain: true
    }).promise());

    await Promise.all(publishPromises);

    console.log(`Published power config to ${deviceId}:`, batchPayload);

    res.json({
      success: true,
      message: 'Power configuration published to device via MQTT',
      deviceId,
      powerConfig,
      batch: batchPayload
    });
  } catch (error) {
    console.error('Power configuration error:', error);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

module.exports = router;