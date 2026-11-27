import react from '@vitejs/plugin-react'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'

const apiProxyTarget = process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000'

function serveMalformedNewsRoutes({ middlewares }: ViteDevServer | PreviewServer) {
  middlewares.use((request, _response, next) => {
    const pathname = request.url?.split('?', 1)[0]
    if (pathname?.startsWith('/news/') && (request.method === 'GET' || request.method === 'HEAD')
      && request.headers.accept?.includes('text/html')) {
      // Vite skips the SPA fallback for malformed escapes. Let the app render the news not-found page.
      let decodedPath: string | null = null
      try { decodedPath = decodeURIComponent(pathname) } catch { /* The app handles a malformed path. */ }
      if (decodedPath === null) request.url = '/index.html'
    }
    next()
  })
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    { name: 'malformed-news-routes', configureServer: serveMalformedNewsRoutes, configurePreviewServer: serveMalformedNewsRoutes },
  ],
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api': apiProxyTarget,
      '/sanctum': apiProxyTarget,
    },
  },
})
