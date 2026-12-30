import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const require = createRequire(import.meta.url);

const packageJson = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version: string };

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' blob:",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "frame-src 'self' data: blob:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function dictionaryDevPlugin(): Plugin {
  return {
    name: 'crreader-dictionary-dev',
    apply: 'serve',
    configureServer(server) {
      const dbPath = path.resolve(process.cwd(), 'resources', 'dict', 'dictionary.db');
      let db: any = null;
      let attempted = false;

      const getDb = () => {
        if (db) return db;
        if (attempted) return null;
        attempted = true;
        if (!existsSync(dbPath)) return null;
        try {
          // Node 22+ built-in sqlite
          const { DatabaseSync } = require('node:sqlite');
          db = new DatabaseSync(dbPath, { readOnly: true });
          return db;
        } catch {
          return null;
        }
      };

      server.middlewares.use('/__dict/lookup', (req, res) => {
        try {
          const url = new URL(req.url ?? '', 'http://localhost');
          const word = (url.searchParams.get('word') ?? '').trim().toLowerCase();
          const wordNorm = (url.searchParams.get('wordNorm') ?? '').trim().toLowerCase();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          if (!word && !wordNorm) {
            res.end(JSON.stringify({ entries: [] }));
            return;
          }
          const database = getDb();
          if (!database) {
            res.end(JSON.stringify({ entries: [] }));
            return;
          }
          const stmt = database.prepare(
            `SELECT word, word_norm, pos, definition
             FROM entries
             WHERE word = ? OR word_norm = ?
             ORDER BY CASE WHEN word = ? THEN 0 ELSE 1 END, id
             LIMIT 12`
          );
          const rows = stmt.all(word, wordNorm || word, word);
          res.end(JSON.stringify({ entries: Array.isArray(rows) ? rows : [] }));
        } catch (error) {
          res.statusCode = 500;
          res.end(JSON.stringify({ entries: [], error: String(error) }));
        }
      });
    },
  };
}

function cspPlugin(): Plugin {
  return {
    name: 'crreader-inject-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const meta = `    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />\n`;
      return html.replace('<head>', `<head>\n${meta}`);
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  plugins: [react(), tailwindcss(), dictionaryDevPlugin(), cspPlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'sanitize-vendor', test: /node_modules[\\/]dompurify[\\/]/ },
            { name: 'capacitor-vendor', test: /node_modules[\\/]@capacitor[\\/]/ },
          ],
        },
      },
    },
  },
});
