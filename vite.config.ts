/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { balancePlugin } from './scripts/balancePlugin';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), balancePlugin()],
  server: {
    host: true,
    port: 5173,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/logs/balance/**'] },
  }
});
