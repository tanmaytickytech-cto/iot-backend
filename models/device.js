const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();
const TABLE_NAME = 'Devices';

class Device {
  static async create(deviceData) {
    const params = {
      TableName: TABLE_NAME,
      Item: deviceData
    };
    
    await dynamoDB.put(params).promise();
    return deviceData;
  }

  static async getById(deviceId) {
    // Try multiple key options since we don't know the exact schema
    const keyOptions = [
      { deviceId: deviceId },
      { id: deviceId },
      { DeviceID: deviceId }
    ];
    
    for (const key of keyOptions) {
      try {
        const params = {
          TableName: TABLE_NAME,
          Key: key
        };
        
        console.log('Trying DynamoDB get with key:', key);
        const result = await dynamoDB.get(params).promise();
        
        if (result.Item) {
          console.log('Device found with key:', key);
          return result.Item;
        }
      } catch (error) {
        console.log('Failed with key', key, ':', error.message);
      }
    }
    
    // If all key options fail, try a scan
    try {
      console.log('Trying scan operation...');
      const scanParams = {
        TableName: TABLE_NAME,
        FilterExpression: 'deviceId = :deviceId OR id = :deviceId OR DeviceID = :deviceId',
        ExpressionAttributeValues: {
          ':deviceId': deviceId
        }
      };
      
      const result = await dynamoDB.scan(scanParams).promise();
      return result.Items[0] || null;
    } catch (scanError) {
      console.log('Scan also failed:', scanError.message);
      return null;
    }
  }

  static async getByUserId(userId) {
    // For now, we'll handle this in the route using scan
    try {
      const params = {
        TableName: TABLE_NAME,
        FilterExpression: 'userId = :userId',
        ExpressionAttributeValues: {
          ':userId': userId
        }
      };
      
      const result = await dynamoDB.scan(params).promise();
      return result.Items;
    } catch (error) {
      console.log('DynamoDB scan failed:', error.message);
      return [];
    }
  }

  static async update(deviceId, updateData) {
    // Try multiple key options
    const keyOptions = [
      { deviceId: deviceId },
      { id: deviceId },
      { DeviceID: deviceId }
    ];
    
    for (const key of keyOptions) {
      try {
        let updateExpression = 'set';
        let expressionAttributeValues = {};
        let expressionAttributeNames = {};

        Object.keys(updateData).forEach((key) => {
            updateExpression += ` #${key} = :${key},`;
            expressionAttributeNames[`#${key}`] = key;
            expressionAttributeValues[`:${key}`] = updateData[key];
        });

        updateExpression = updateExpression.slice(0, -1);

        const params = {
            TableName: TABLE_NAME,
            Key: key,
            UpdateExpression: updateExpression,
            ExpressionAttributeNames: expressionAttributeNames,
            ExpressionAttributeValues: expressionAttributeValues
        };

        await dynamoDB.update(params).promise();
        console.log('Update successful with key:', key);
        return;
      } catch (error) {
        console.log('Update failed with key', key, ':', error.message);
      }
    }
    
    throw new Error('All update attempts failed');
  }

  static async delete(deviceId) {
    // Try multiple key options
    const keyOptions = [
      { deviceId: deviceId },
      { id: deviceId },
      { DeviceID: deviceId }
    ];
    
    for (const key of keyOptions) {
      try {
        const params = {
          TableName: TABLE_NAME,
          Key: key
        };
        
        await dynamoDB.delete(params).promise();
        console.log('Delete successful with key:', key);
        return { message: 'Device deleted successfully' };
      } catch (error) {
        console.log('Delete failed with key', key, ':', error.message);
      }
    }
    
    throw new Error('All delete attempts failed');
  }
}

module.exports = Device;