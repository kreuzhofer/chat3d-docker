import express from 'express';
import cors from 'cors';
import passport from 'passport';
import { configurePassport } from './middleware/passport';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import generateRoutes from './routes/generate';
import renderRoutes from './routes/render';
import renderImageRoutes from './routes/renderImage';
import examplesRoutes from './routes/examples';
import uploadRoutes from './routes/upload';
import { seedInitialAdmin } from './services/seed';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());
app.use(passport.initialize());

// Configure Passport
configurePassport();

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/generate', generateRoutes);
app.use('/api/render', renderRoutes);
app.use('/api/render/image', renderImageRoutes);
app.use('/api/examples', examplesRoutes);
app.use('/api/upload', uploadRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Error handler
app.use(errorHandler);

// Start server
async function start() {
  // Seed initial admin if needed
  await seedInitialAdmin();

  app.listen(PORT, () => {
    console.log(`API server running on port ${PORT}`);
  });
}

start().catch(console.error);
