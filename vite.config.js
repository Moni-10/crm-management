import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Use the same API_PORT as the Express server (.env), so the proxy always points at it.
  const env = loadEnv(mode, process.cwd(), '')
  const apiPort = env.API_PORT || 3001
  return {
    plugins: [react()],
    server: {
      // Open on the office network too, for phones and iPads on the same Wi-Fi.
      host: true,
      // Forward API calls to the Express backend (see server/)
      proxy: { '/api': `http://localhost:${apiPort}` },
    },
  }
})
