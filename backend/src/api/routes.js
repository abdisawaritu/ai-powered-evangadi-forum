import express from 'express';
import authRoutes from './auth/routes/auth.routes.js';
import answersRoutes from "../api/Answer/routes/answer.routes.js"

export const mainRouter = express.Router();

// Authentication routes
mainRouter.use('/auth', authRoutes);


// api/answers: answer route
mainRouter.use('/answers', answersRoutes);
