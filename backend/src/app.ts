import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { query } from './config/db';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { requestLogger } from './middlewares/requestLogger';
import { adminRoutes } from './routes/adminRoutes';
import { authRoutes } from './routes/authRoutes';
import { meetupRoutes } from './routes/meetupRoutes';
import { venueRoutes } from './routes/venueRoutes';
import { reviewRoutes } from './routes/reviewRoutes';

import fs from 'node:fs';
import path from 'node:path';

export const app = express();

if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        // Map tiles for Leaflet. Only this host is allowed, nothing else.
        'img-src': ["'self'", 'data:', 'https://tile.openstreetmap.org'],
        // Address search on the meetup page (OpenStreetMap Nominatim geocoder).
        'connect-src': ["'self'", 'https://nominatim.openstreetmap.org'],
      },
    },
    // OpenStreetMap tile servers reject requests that carry no Referer header.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }),
);
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json());
app.use(requestLogger);

app.get('/api/v1/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ data: { status: 'ok', db: 'up' } });
  } catch {
    res.status(503).json({
      error: {
        code: 'DB_UNAVAILABLE',
        message: 'Database is down',
        details: { db: 'down' },
      },
    });
  }
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1', venueRoutes);
app.use('/api/v1', meetupRoutes);
app.use('/api/v1', reviewRoutes);

// Production: serve the built frontend from the same origin as the API.
if (env.NODE_ENV === 'production') {
  const frontendDist = path.resolve(process.cwd(), '..', 'frontend', 'dist');
  if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
    app.use(express.static(frontendDist));
    app.use((req, res, next) => {
      const isPageRequest =
        (req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api');
      if (!isPageRequest) {
        next();
        return;
      }
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }
}

app.use(notFound);
app.use(errorHandler);

