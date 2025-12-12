const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();
const TABLE_NAME = 'ElectricityRates';

class ElectricityRate {
  static async create(rateData) {
    // Deactivate old rates
    await this.deactivateAllRates(rateData.userId);
    
    const params = {
      TableName: TABLE_NAME,
      Item: rateData
    };
    
    await dynamoDB.put(params).promise();
    return rateData;
  }

  static async getCurrentRate(userId) {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'userId-isActive-index',
      KeyConditionExpression: 'userId = :userId AND isActive = :isActive',
      ExpressionAttributeValues: {
        ':userId': userId,
        ':isActive': 'true'
      }
    };
    
    const result = await dynamoDB.query(params).promise();
    return result.Items[0] || null;
  }

  static async deactivateAllRates(userId) {
    // First get all active rates for this user
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'userId-isActive-index',
      KeyConditionExpression: 'userId = :userId AND isActive = :isActive',
      ExpressionAttributeValues: {
        ':userId': userId,
        ':isActive': 'true'
      }
    };
    
    const activeRates = await dynamoDB.query(params).promise();
    
    // Deactivate each one
    for (const rate of activeRates.Items) {
      const updateParams = {
        TableName: TABLE_NAME,
        Key: { rateId: rate.rateId },
        UpdateExpression: 'SET isActive = :isActive',
        ExpressionAttributeValues: {
          ':isActive': 'false'
        }
      };
      await dynamoDB.update(updateParams).promise();
    }
  }

  static async getRatesByUser(userId) {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'userId-createdAt-index',
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: {
        ':userId': userId
      },
      ScanIndexForward: false // Get latest first
    };
    
    const result = await dynamoDB.query(params).promise();
    return result.Items;
  }

  // Get default rate for India
  static getDefaultRate() {
    return {
      ratePerUnit: 6.0, // Default Indian rate: ₹6 per unit
      currency: 'INR',
      isActive: 'true',
      isDefault: true
    };
  }
}

module.exports = ElectricityRate;