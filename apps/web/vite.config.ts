import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Le monorepo est servi en dev par Vite. Les workers de calcul (maillage,
// CSG, solveurs) sont isolés dans /src/engine/workers et montés en module
// worker natif. Aucun appel localhost côté navigateur : tout passe par des
// URL relatives que ce serveur proxy vers l'API.
const pixelStreamingCommon = '@epicgames-ps/lib-pixelstreamingcommon-ue5.8';
const pixelStreamingBrowserEntry = fileURLToPath(
  new URL('./src/features/engines/pixelStreamingCommonBrowser.js', import.meta.url),
);

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    {
      name: 'pixel-streaming-browser-entry',
      enforce: 'pre',
      resolveId(source) {
        // Le barrel upstream contient un export Node `ws` inutilisé par le navigateur.
        if (source === pixelStreamingCommon) return pixelStreamingBrowserEntry;
        return null;
      },
    },
  ],
  // Les URL d’ateliers sont explicitement publiques ; aucune variable secrète n’est exposée.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      // Une seule source vivante pour Vite ; Node consomme le dist compilé.
      '@nexus-cad/ui/command-palette': fileURLToPath(
        new URL('../../packages/ui/src/CommandPalette.tsx', import.meta.url),
      ),
      '@nexus-cad/ui/button': fileURLToPath(new URL('../../packages/ui/src/Button.tsx', import.meta.url)),
      '@nexus-cad/ui/badge': fileURLToPath(new URL('../../packages/ui/src/Badge.tsx', import.meta.url)),
      '@nexus-cad/ui/styles.css': fileURLToPath(new URL('../../packages/ui/src/styles.css', import.meta.url)),
      '@nexus-cad/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
      '@nexus-cad/icons': fileURLToPath(new URL('../../packages/icons/src/index.ts', import.meta.url)),
      '@nexus-cad/motion/client': fileURLToPath(new URL('../../packages/motion/src/client.ts', import.meta.url)),
      '@nexus-cad/motion': fileURLToPath(new URL('../../packages/motion/src/index.ts', import.meta.url)),
      '@nexus-cad/sync': fileURLToPath(new URL('../../packages/sync/src/index.ts', import.meta.url)),
      '@nexus-cad/unified-kernel': fileURLToPath(
        new URL('../../packages/unified-kernel/src/index.ts', import.meta.url),
      ),
      '@nexus-cad/cad-kernel/client': fileURLToPath(
        new URL('../../packages/cad-kernel/src/client.ts', import.meta.url),
      ),
      '@nexus-cad/domain-kinematics': fileURLToPath(
        new URL('../../packages/domain-kinematics/src/index.ts', import.meta.url),
      ),
      '@nexus-cad/domain-electronics': fileURLToPath(
        new URL('../../packages/domain-electronics/src/index.ts', import.meta.url),
      ),
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', '@xyflow/react'],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // Arena expose le dev server sous un hôte e2b.app dynamique. Cette option
    // est limitée au serveur de développement ; la production reste derrière
    // Nginx avec une allowlist d’origines explicite.
    allowedHosts: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL ?? 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL ?? 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Keep the HTML entry distinct from dynamically imported `index-*`
        // chunks so the bundle budget measures the initial CADAM shell only.
        entryFileNames: 'assets/cadam-[hash].js',
        manualChunks: {
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  worker: {
    format: 'es',
  },
});
