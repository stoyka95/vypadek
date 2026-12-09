import { appendFileSync, mkdirSync } from 'node:fs';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/** Vývojový server ukládá záznamy partií do logs/<hra>.jsonl. V produkčním sestavení není. */
function gameLog(): Plugin {
  return {
    name: 'game-log', apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__log', (req, res) => {
        const end = (code: number) => { res.statusCode = code; res.end(); };
        // Jen z vlastní stránky: JSON vynutí u cizího webu předběžný dotaz a Origin musí sedět.
        const origin = req.headers.origin;
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json' || (origin && new URL(origin).host !== req.headers.host)) return end(403);
        let body = '';
        req.on('data', x => { body += x; if (body.length > 2_000_000) req.destroy(); });
        req.on('end', () => {
          try {
            const { id, lines } = JSON.parse(body) as { id: string; lines: string[] };
            if (!/^[\w-]{1,40}$/.test(id) || !Array.isArray(lines)) return end(400);
            mkdirSync('logs', { recursive: true });
            appendFileSync(`logs/${id}.jsonl`, lines.map(l => JSON.stringify(JSON.parse(l))).join('\n') + '\n');
            end(204);
          } catch { end(400); }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    gameLog(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'Výpadek', short_name: 'Výpadek', lang: 'cs', description: 'Desková hra v opuštěné výzkumné stanici pro 2 až 4 hráče.',
        theme_color: '#010304', background_color: '#010304', display: 'standalone', start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
});
