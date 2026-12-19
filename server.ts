import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import { gameManager } from './src/server/gameManager.ts';
import { apiRouter } from './src/server/routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));
  app.use(cookieParser());

  // Basic CSRF origin check on cookie-authenticated mutations when Origin header is present
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.headers.authorization) {
      const origin = req.headers.origin;
      const rawHost = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
      const host = rawHost?.split(',')[0]?.trim();
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host && !originHost.includes('localhost') && !originHost.includes('127.0.0.1')) {
            res.status(403).json({ error: 'Invalid request origin.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Malformed origin header.' });
          return;
        }
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlineCount: gameManager.getOnlineCount() });
  });

  app.use('/api', apiRouter);

  const httpServer = http.createServer(app);
  gameManager.init(httpServer);

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LUDO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LUDO server:', err);
  process.exit(1);
});
