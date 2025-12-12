const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();
const TABLE_NAME = 'Schedules';

class Schedule {
  static async create(scheduleData) {
    const params = {
      TableName: TABLE_NAME,
      Item: scheduleData
    };
    
    await dynamoDB.put(params).promise();
    return scheduleData;
  }

  static async getById(scheduleId) {
    const params = {
      TableName: TABLE_NAME,
      Key: {
        scheduleId
      }
    };
    
    const result = await dynamoDB.get(params).promise();
    return result.Item;
  }

  static async getByDeviceId(deviceId) {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'deviceId-index',
      KeyConditionExpression: 'deviceId = :deviceId',
      ExpressionAttributeValues: {
        ':deviceId': deviceId
      }
    };
    
    const result = await dynamoDB.query(params).promise();
    return result.Items;
  }

  static async update(scheduleId, updateData) {
    let updateExpression = 'set';
    let expressionAttributeValues = {};
    let expressionAttributeNames = {};
    
    Object.keys(updateData).forEach((key, index) => {
      updateExpression += ` #${key} = :${key},`;
      expressionAttributeValues[`:${key}`] = updateData[key];
      expressionAttributeNames[`#${key}`] = key;
    });
    
    updateExpression = updateExpression.slice(0, -1);
    
    const params = {
      TableName: TABLE_NAME,
      Key: {
        scheduleId
      },
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: expressionAttributeValues,
      ExpressionAttributeNames: expressionAttributeNames,
      ReturnValues: 'ALL_NEW'
    };
    
    const result = await dynamoDB.update(params).promise();
    return result.Attributes;
  }

  static async delete(scheduleId) {
    const params = {
      TableName: TABLE_NAME,
      Key: {
        scheduleId
      }
    };
    
    await dynamoDB.delete(params).promise();
    return { message: 'Schedule deleted successfully' };
  }
}

module.exports = Schedule;