import express from 'express';
import authRoutes from './auth/routes/auth.routes.js';
import questionRoutes from './question/routes/question.routes.js';
import { Router } from 'express';
import ragRoutes from './rag/routes/rag.routes.js';
import express from "express";
import authRoutes from "./auth/routes/auth.routes.js";
import questionRoutes from "./question/routes/question.routes.js";
import answerRoutes from "./answer/routes/answer.routes.js";
import ragRoutes from "./rag/routes/rag.routes.js";

export const mainRouter = express.Router();

// Authentication routes
mainRouter.use("/auth", authRoutes);

// Questions routes
mainRouter.use('/questions', questionRoutes);

// mounting the imported documents in rag.routes.js
const router = Router();
router.use('/rag', ragRoutes);
mainRouter.use("/questions", questionRoutes);

// Answers routes
mainRouter.use("/answers", answerRoutes);

// RAG routes
mainRouter.use("/rag", ragRoutes);
