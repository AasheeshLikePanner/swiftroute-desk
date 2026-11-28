import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import aiHandler from './api/ai.ts';

/**
 * Run the Vercel function inside `vite dev` so the AI path can be tested
 * locally when GROQ_API_KEY is set. Without a key it returns 503 and the app
 * falls back to rules, which is exactly the production failure mode.
 */
function aiDevPlugin(): Plugin {
  return {
    name: 'swiftroute-ai-dev',
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let raw = '';
        for await (const chunk of req) raw += chunk;
        let body: unknown = {};
        try {
          body = JSON.parse(raw || '{}');
        } catch {
          body = {};
        }
        const wrapped = {
          statusCode: 200,
          setHeader(name: string, value: string) {
            res.setHeader(name, value);
          },
          end(chunk?: string) {
            res.end(chunk);
          },
          status(code: number) {
            res.statusCode = code;
            return wrapped;
          },
          json(value: unknown) {
            res.setHeader('content-type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(value));
          },
        };
        try {
          await aiHandler(
            {
              method: req.method,
              headers: req.headers as Record<string, string | string[] | undefined>,
              body,
              socket: req.socket,
            },
            wrapped as never,
          );
        } catch {
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: 'Dev AI handler failed' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (env.GROQ_API_KEY && !process.env.GROQ_API_KEY) {
    process.env.GROQ_API_KEY = env.GROQ_API_KEY;
  }
  if (env.GROQ_MODEL && !process.env.GROQ_MODEL) {
    process.env.GROQ_MODEL = env.GROQ_MODEL;
  }

  return {
    plugins: [
      react(),
      aiDevPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'audio/*.m4a', 'sample-whatsapp.txt', 'eval-results.json', 'sample-shipments.csv'],
        manifest: {
          name: 'SwiftRoute Desk',
          short_name: 'SwiftRoute',
          description: 'Proactive delivery updates that keep working when the internet does not.',
          theme_color: '#161616',
          background_color: '#161616',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,m4a,mp3,txt,json,csv}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: {
      target: 'es2022',
      sourcemap: false,
    },
    server: {
      port: 5173,
      host: true,
    },
  };
});
