const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();
const TABLE_NAME = 'PowerConsumption';

class PowerConsumption {
  static async create(powerData) {
    const params = {
      TableName: TABLE_NAME,
      Item: powerData
    };
    
    await dynamoDB.put(params).promise();
    return powerData;
  }

  static async getByDeviceId(deviceId) {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'deviceId-timestamp-index', // USING THE NEW INDEX
      KeyConditionExpression: 'deviceId = :deviceId',
      ExpressionAttributeValues: {
        ':deviceId': deviceId
      },
      ScanIndexForward: false // Get latest first
    };
    
    const result = await dynamoDB.query(params).promise();
    return result.Items;
  }

  static async getByUserAndPeriod(userId, startDate, endDate) {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'userId-timestamp-index', // USING THE NEW INDEX
      KeyConditionExpression: 'userId = :userId AND #timestamp BETWEEN :start AND :end',
      ExpressionAttributeNames: {
        '#timestamp': 'timestamp'
      },
      ExpressionAttributeValues: {
        ':userId': userId,
        ':start': startDate,
        ':end': endDate
      }
    };
    
    const result = await dynamoDB.query(params).promise();
    return result.Items;
  }

  static async getSummaryByDevice(deviceId, period = 'daily') {
    let startDate = new Date();
    
    switch (period) {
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

    const params = {
      TableName: TABLE_NAME,
      IndexName: 'deviceId-timestamp-index', // USING THE NEW INDEX
      KeyConditionExpression: 'deviceId = :deviceId AND #timestamp >= :startDate',
      ExpressionAttributeNames: {
        '#timestamp': 'timestamp'
      },
      ExpressionAttributeValues: {
        ':deviceId': deviceId,
        ':startDate': startDate.toISOString()
      }
    };

    const result = await dynamoDB.query(params).promise();
    return result.Items;
  }

  static async getDailyConsumption(deviceId, days = 7) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'deviceId-timestamp-index', // USING THE NEW INDEX
      KeyConditionExpression: 'deviceId = :deviceId AND #timestamp >= :startDate',
      ExpressionAttributeNames: {
        '#timestamp': 'timestamp'
      },
      ExpressionAttributeValues: {
        ':deviceId': deviceId,
        ':startDate': startDate.toISOString()
      }
    };

    const result = await dynamoDB.query(params).promise();
    return result.Items;
  }
}

module.exports = PowerConsumption;