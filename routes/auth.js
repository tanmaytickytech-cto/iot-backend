const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user'); 
const router = express.Router();
router.post('/register', async (req, res) => {
    try {
        const { phone, password, name } = req.body;
        if (!phone || !password || !name) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        const existingUser = await User.getByEmail(phone);
        if (existingUser) {
            return res.status(400).json({ error: 'User already exists' });
        }
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        const userData = {
            userId: phone,
            phone,
            password: hashedPassword,
            name,
            createdAt: new Date().toISOString(),
            devices: []
        };
        
        const user = await User.create(userData);
        const token = jwt.sign({ userId: phone }, process.env.JWT_SECRET || 'fallback-secret', {
            expiresIn: '24h'
        });
        delete user.password;
        
        res.status(201).json({ 
            message: 'User created successfully',
            token, 
            user 
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
router.post('/login', async (req, res) => {
    try {
        const { phone, password } = req.body;
        
        if (!phone || !password) {
            return res.status(400).json({ error: 'Phone and password are required' });
        }
        const user = await User.getByPhone(phone)
        if (!user) {
            return res.status(400).json({ error: 'Invalid credentials' });
        }
        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            return res.status(400).json({ error: 'Invalid credentials' });
        }
        const token = jwt.sign({ userId: user.userId }, process.env.JWT_SECRET || 'fallback-secret', {
            expiresIn: '24h'
        });
        delete user.password;
        
        res.json({ 
            message: 'Login successful',
            token, 
            user 
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;