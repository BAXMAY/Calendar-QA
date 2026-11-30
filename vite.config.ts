import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8',
};

function serveDocsPlugin(): Plugin {
  const docsDir = path.resolve(process.cwd(), 'docs');
  const distDocsDir = path.resolve(process.cwd(), 'dist', 'docs');

  return {
    name: 'serve-docs',
    configureServer(server) {
      server.middlewares.use('/docs', (req, res, next) => {
        const rawPath = (req.url || '/').split('?')[0];
        const relPath = rawPath === '/' || rawPath === '' ? 'index.html' : rawPath.replace(/^\/+/, '');
        const filePath = path.resolve(docsDir, relPath);
        if (!filePath.startsWith(docsDir)) return next();
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath).toLowerCase();
          res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });
    },
    closeBundle() {
      if (fs.existsSync(docsDir) && fs.existsSync(path.dirname(distDocsDir))) {
        fs.cpSync(docsDir, distDocsDir, { recursive: true });
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), serveDocsPlugin()],
});
