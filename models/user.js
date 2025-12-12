const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();
const TABLE_NAME = 'Users';

class User {
  static async create(userData) {
    const params = {
      TableName: TABLE_NAME,
      Item: userData
    };
    
    await dynamoDB.put(params).promise();
    return userData;
  }

  static async getById(userId) {
    const params = {
      TableName: TABLE_NAME,
      Key: {
        userId
      }
    };
    
    const result = await dynamoDB.get(params).promise();
    return result.Item;
  }

  static async getByEmail(email) {
    const params = {
      TableName: TABLE_NAME,
      FilterExpression: 'email = :email',
      ExpressionAttributeValues: {
        ':email': email
      }
    };
    
    const result = await dynamoDB.scan(params).promise();
    return result.Items[0];
  }
    static async getByPhone(phone) {
    const params = {
      TableName: TABLE_NAME,
      FilterExpression: 'phone = :phone',
      ExpressionAttributeValues: {
        ':phone': phone
      }
    };

    const result = await dynamoDB.scan(params).promise();
    return result.Items[0]; 
  }

  static async update(userId, updateData) {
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
        userId
      },
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: expressionAttributeValues,
      ExpressionAttributeNames: expressionAttributeNames,
      ReturnValues: 'ALL_NEW'
    };
    
    const result = await dynamoDB.update(params).promise();
    return result.Attributes;
  }

  static async delete(userId) {
    const params = {
      TableName: TABLE_NAME,
      Key: {
        userId
      }
    };
    
    await dynamoDB.delete(params).promise();
    return { message: 'User deleted successfully' };
  }
}

module.exports = User;