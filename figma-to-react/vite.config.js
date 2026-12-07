import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // `npm run dev` opens the browser straight on the login page
    open: '/login',
  },
  preview: {
    port: 4173,
    open: '/login',
  },
})
