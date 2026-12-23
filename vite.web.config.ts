import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Transforms index.html exclusively for the public web companion build:
 * - Allows Google Identity Services (GIS) and Sheets/Drive v4 REST endpoints.
 * - Adds PWA manifest, Apple touch icon, theme-color, and viewport-fit=cover.
 * - Keeps Electron's index.html & offline CSP completely untouched.
 */
function webHeadPlugin(): Plugin {
  const webCsp = [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    "frame-src https://accounts.google.com/gsi/",
    "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://sheets.googleapis.com https://www.googleapis.com https://generativelanguage.googleapis.com",
  ].join('; ');

  return {
    name: 'filebase-web-head',
    transformIndexHtml(html, ctx) {
      const csp = ctx.server
        ? webCsp
            .replace(
              "script-src 'self'",
              "script-src 'self' 'unsafe-inline' http://127.0.0.1:5174 http://localhost:5174",
            )
            .replace(
              "connect-src 'self'",
              "connect-src 'self' ws://127.0.0.1:5174 ws://localhost:5174 http://127.0.0.1:5174 http://localhost:5174",
            )
        : webCsp;

      const withCsp = html.replace(
        /content="default-src 'self';[^"]*"/,
        `content="${csp}"`,
      );
      const withViewport = withCsp.replace(
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        [
          '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />',
          '    <meta name="google-site-verification" content="KW5cFVsbeELOaPMIkfspOpNR0ECOZPOgO1pgJvRFoaY" />',
          '    <meta name="theme-color" content="#131718" />',
          '    <meta name="description" content="FileBase is a fast, offline-ready business ledger synced directly with Google Sheets." />',
          '    <meta name="apple-mobile-web-app-capable" content="yes" />',
          '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
          '    <meta name="apple-mobile-web-app-title" content="FileBase" />',
          '    <link rel="manifest" href="/manifest.json" />',
          '    <link rel="ai-catalog" href="/.well-known/ai-catalog.json" />',
          '    <link rel="preconnect" href="https://accounts.google.com" crossorigin />',
          '    <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />',
          '    <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />',
          '    <script src="https://accounts.google.com/gsi/client" async></script>',
        ].join('\n'),
      );
      return withViewport.replace(
        '<html lang="en">',
        '<html lang="en" class="dark">',
      ).replace(
        '</head>',
        [
          '    <style>',
          '      html, body { margin: 0; background-color: #131718; color: #e7eceb; }',
          '      html:not(.dark), html:not(.dark) body { background-color: #f4f6f5; color: #16211c; }',
          '    </style>',
          '  </head>',
        ].join('\n'),
      );
    },
  };
}

export default defineConfig({
  base: '/',
  publicDir: 'public',
  plugins: [react(), tailwindcss(), webHeadPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
  build: {
    outDir: 'dist-web',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'framer-motion', 'lucide-react'],
        },
      },
    },
  },
});
