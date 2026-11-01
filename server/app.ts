import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { authRouter } from './routes/auth.js';
import { semestersRouter } from './routes/semesters.js';
import { attendanceRouter } from './routes/attendance.js';
import { timetableRouter } from './routes/timetable.js';
import { calendarRouter } from './routes/calendar.js';
import { plannerRouter } from './routes/planner.js';
import { vaultRouter } from './routes/vault.js';

export const app = express();

// Security headers
app.use(
  helmet({
    contentSecurityPolicy: env.NODE_ENV === 'production',
    crossOriginEmbedderPolicy: false,
  })
);

// CORS configuration for local development and production
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, or same-origin server-side proxy)
      if (!origin) return callback(null, true);
      
      const allowedOrigins = [env.CLIENT_ORIGIN, 'http://localhost:3000', 'http://127.0.0.1:3000'];
      if (allowedOrigins.includes(origin) || env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      return callback(new Error('Blocked by CORS policy'));
    },
    credentials: true,
  })
);

// Body and cookie parsing
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

// CSRF / Origin validation for state-changing mutations
app.use((req: Request, res: Response, next: NextFunction) => {
  const isMutation = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method);
  if (isMutation && env.NODE_ENV === 'production') {
    const origin = req.headers.origin;
    if (origin && origin !== env.CLIENT_ORIGIN) {
      return res.status(403).json({ error: 'Cross-origin mutation rejected' });
    }
  }
  next();
});

// Health check endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Application API routes
app.use('/api/auth', authRouter);
app.use('/api/semesters', semestersRouter);
app.use('/api/timetable', timetableRouter);
app.use('/api/calendar', calendarRouter);
app.use('/api/planner', plannerRouter);
app.use('/api/vault', vaultRouter);
app.use('/api', attendanceRouter);

// 404 fallback for unmatched API routes
app.use('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Centralized error handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled server error:', err);
  const status = err.status || 500;
  const message = env.NODE_ENV === 'production' && status === 500
    ? 'An unexpected error occurred'
    : err.message || 'Internal server error';
  
  res.status(status).json({ error: message });
});
