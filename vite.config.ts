import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function pruneUnusedAssets(): Plugin {
  return {
    name: 'prune-unused-assets',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;
      const unused = [
        path.join(distDir, 'assets', 'iso_rooftop_terrazzo.jpg'),
        path.join(distDir, 'assets', 'miniature_plaster_grain.jpg'),
        path.join(distDir, 'assets', 'tabletop_walnut_brass.jpg'),
        path.join(distDir, 'assets', 'audio', 'foley_footstep_step.wav'),
        path.join(distDir, 'assets', 'audio', 'combat_hit_impact.wav'),
      ];
      for (const target of unused) {
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), pruneUnusedAssets()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules\\three')) {
            return 'vendor-three';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    host: true,
  },
});
