import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const certDir = path.resolve(rootDir, '../automation-be/certs')
const certFile = path.join(certDir, 'dev.ishopchangi.com.pem')
const keyFile = path.join(certDir, 'dev.ishopchangi.com-key.pem')
const https = fs.existsSync(certFile) && fs.existsSync(keyFile)
    ? { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }
    : undefined

function ordersPathname(url = '') {
  return (url.split('?')[0] || '').replace(/\/+$/, '') || '/'
}

function isPaymentCallback(url = '') {
  const path = ordersPathname(url)
  return path === '/payment-callback' || path === '/en/payment-callback'
}

function isOrdersPostCapture(url = '') {
  const path = ordersPathname(url)
  return path === '/orders' || path === '/en/orders' || isPaymentCallback(url)
}

function isOrdersSpa(url = '') {
  const path = ordersPathname(url)
  return path === '/orders' || path.startsWith('/orders/')
    || path === '/en/orders' || path.startsWith('/en/orders/')
    || isPaymentCallback(url)
}

function paymentReturnHtml(paymentResponse, raw) {
  return `<!doctype html><meta charset="utf-8"><title>Returning from 2C2P</title>
<script>
sessionStorage.setItem('cagPaymentResponse', ${JSON.stringify(paymentResponse || '')});
sessionStorage.setItem('cagPaymentRaw', ${JSON.stringify(raw || '')});
location.replace('/orders?paid=1');
</script>`
}

function orders2c2pPlugin() {
  return {
    name: 'cag-orders-2c2p',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.method === 'GET' || req.method === 'HEAD') && isPaymentCallback(req.url || '')) {
          const query = (req.url || '').includes('?') ? (req.url || '').slice((req.url || '').indexOf('?') + 1) : ''
          const params = new URLSearchParams(query)
          const paymentResponse = params.get('paymentResponse') || params.get('response') || ''
          res.statusCode = 200
          res.setHeader('content-type', 'text/html; charset=utf-8')
          res.end(paymentReturnHtml(paymentResponse, query))
          return
        }
        if (req.method === 'GET' || req.method === 'HEAD') {
          if (isOrdersSpa(req.url || '')) {
            req.url = '/index.html'
          }
          next()
          return
        }
        if (!isOrdersPostCapture(req.url || '')) {
          next()
          return
        }
        if (req.method !== 'POST' && req.method !== 'PUT') {
          next()
          return
        }
        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => chunks.push(chunk))
        req.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8')
          let paymentResponse = raw
          try {
            const params = new URLSearchParams(raw)
            paymentResponse = params.get('paymentResponse') || params.get('response') || raw
          } catch {
            /* keep raw */
          }
          try {
            const json = JSON.parse(raw)
            paymentResponse = json.paymentResponse || json.response || paymentResponse
          } catch {
            /* not json */
          }
          res.statusCode = 200
          res.setHeader('content-type', 'text/html; charset=utf-8')
          res.end(paymentReturnHtml(paymentResponse, raw))
        })
      })
    }
  }
}

function hybrisUiProxy(proxy) {
  const rewrite = (value) => {
    if (value == null) {
      return value
    }
    if (Array.isArray(value)) {
      return value.map(rewrite)
    }
    return String(value).replace(/https?:\/\/(localhost|127\.0\.0\.1):9002/gi, 'https://dev.ishopchangi.com')
  }
  proxy.on('proxyReq', (proxyReq) => {
    proxyReq.setHeader('host', 'dev.ishopchangi.com')
    proxyReq.setHeader('x-forwarded-proto', 'https')
    proxyReq.setHeader('x-forwarded-host', 'dev.ishopchangi.com')
    proxyReq.setHeader('x-forwarded-port', '443')
  })
  proxy.on('proxyRes', (proxyRes) => {
    if (proxyRes.headers.location) {
      proxyRes.headers.location = rewrite(proxyRes.headers.location)
    }
    const cookies = proxyRes.headers['set-cookie']
    if (cookies) {
      const list = Array.isArray(cookies) ? cookies : [cookies]
      proxyRes.headers['set-cookie'] = list.map(cookie => String(cookie).replace(/;\s*Domain=[^;]*/ig, ''))
    }
  })
}

export default defineConfig({
  appType: 'spa',
  plugins: [react(), orders2c2pPlugin()],
  server: {
    host: true,
    port: 5173,
    https,
    origin: 'https://dev.ishopchangi.com',
    allowedHosts: true,
    hmr: {
      host: 'dev.ishopchangi.com',
      protocol: 'wss',
      clientPort: 443
    },
    proxy: {
      '/api': {
        target: 'https://localhost:8083',
        changeOrigin: true,
        secure: false,
        timeout: 420_000,
        proxyTimeout: 420_000
      },
      '/artifacts': {
        target: 'https://localhost:8083',
        changeOrigin: true,
        secure: false
      },
      '/cagcommercewebservices': {
        target: 'https://localhost:9002',
        changeOrigin: true,
        secure: false
      },
      '/defaultauthorizationserver': {
        target: 'https://localhost:9002',
        changeOrigin: true,
        secure: false
      },
      '/authorizationserver': {
        target: 'https://localhost:9002',
        changeOrigin: true,
        secure: false
      },
      '/backoffice': {
        target: 'https://localhost:9002',
        changeOrigin: false,
        secure: false,
        ws: true,
        configure: hybrisUiProxy
      },
      '/hac': {
        target: 'https://localhost:9002',
        changeOrigin: false,
        secure: false,
        ws: true,
        configure: hybrisUiProxy
      }
    }
  }
})
