import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApiApp } from './src/server-app.ts';

async function startServer() {
  const app = createApiApp();
  const rootDir = process.cwd();
  const PORT = Number(process.env.PORT ?? 3000);

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', errorAr: 'نقطة نهاية API غير موجودة.' });
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('Unhandled /api route error');
    res.status(500).json({ error: 'Internal server error.', errorAr: 'حدث خطأ داخلي في الخادم.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(rootDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Itejahat Phase 2 platform listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});
