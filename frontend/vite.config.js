import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: '../static/react',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/login': 'http://127.0.0.1:5000',
      '/logout': 'http://127.0.0.1:5000',
      '/add_patient': 'http://127.0.0.1:5000',
      '/get_all_patients': 'http://127.0.0.1:5000',
      '/delete_patient': 'http://127.0.0.1:5000',
      '/dashboard_stats': 'http://127.0.0.1:5000',
      '/book_appointment': 'http://127.0.0.1:5000',
      '/delete_appointment': 'http://127.0.0.1:5000',
      '/get_appointments': 'http://127.0.0.1:5000',
      '/add_visit': 'http://127.0.0.1:5000',
      '/get_visits': 'http://127.0.0.1:5000',
      '/search_patient': 'http://127.0.0.1:5000',
      '/download_csv': 'http://127.0.0.1:5000',
      '/admin': 'http://127.0.0.1:5000',
      '/patient': 'http://127.0.0.1:5000',
    },
  },
})
