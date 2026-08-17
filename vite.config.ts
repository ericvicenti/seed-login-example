import react from '@vitejs/plugin-react'
import {defineConfig} from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // The vault requires client_id to be a bare origin, and allows plain HTTP
    // only for localhost — so use localhost (not 127.0.0.1) in dev.
    host: 'localhost',
    port: 5173,
  },
})
