import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
export default defineConfig({
    plugins: [
        react(),
        // PWA temporarily disabled - selfDestroying mode caused infinite reload loop
        // TODO: Re-enable PWA after the blank screen issue is resolved
    ],
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
    },
    optimizeDeps: {
        exclude: ['sql.js'], // Don't pre-bundle WASM dependencies
    },
    worker: {
        format: 'es',
    },
    build: {
        target: 'esnext',
        rollupOptions: {
            output: {
                manualChunks: {
                    'gis-libs': ['shpjs', 'geotiff', 'proj4'],
                    'map': ['leaflet', 'react-leaflet'],
                },
            },
        },
    },
    server: {
        port: 5173,
        headers: {
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
        },
    },
});
