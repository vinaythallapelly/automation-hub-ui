import { createServer } from 'node:https';
import { request as httpsRequest } from 'node:https';
import tls from 'node:tls';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const listenPort = Number(process.env.CIAM_PROXY_PORT || 443);
const targetPort = Number(process.env.VITE_PORT || 5173);
const hybrisHost = process.env.LOCAL_HYBRIS_HOST || '127.0.0.1';
const hybrisPort = Number(process.env.LOCAL_HYBRIS_PORT || 9002);

const KEY_NAME = 'dev.ishopchangi.com-key.pem';
const CERT_NAME = 'dev.ishopchangi.com.pem';
const HOST = 'dev.ishopchangi.com';

function candidateCertDirs() {
    const fromEnv = process.env.CIAM_CERT_DIR;
    const list = [];
    if (fromEnv) list.push(path.resolve(fromEnv));
    // Local UI certs/
    list.push(path.resolve(dir, '../certs'));
    // Sibling automation-be (UI and BE under same parent) — current expected layout
    list.push(path.resolve(dir, '../../automation-be/certs'));
    // Nested Downloads/automation/... layout variants
    list.push(path.resolve(dir, '../../../automation-be/certs'));
    list.push(path.resolve(dir, '../../automation/automation-be/certs'));
    return [...new Set(list)];
}

function findExistingCertDir() {
    for (const candidate of candidateCertDirs()) {
        if (existsSync(path.join(candidate, KEY_NAME)) && existsSync(path.join(candidate, CERT_NAME))) {
            return candidate;
        }
    }
    return null;
}

function generateCerts(outDir) {
    mkdirSync(outDir, { recursive: true });
    const keyPath = path.join(outDir, KEY_NAME);
    const certPath = path.join(outDir, CERT_NAME);
    const mkcert = spawnSync('mkcert', ['-cert-file', certPath, '-key-file', keyPath, HOST, 'localhost', '127.0.0.1'], { encoding: 'utf8' });
    if (mkcert.status === 0 && existsSync(keyPath) && existsSync(certPath)) {
        console.log(`[proxy] Generated certs with mkcert in ${outDir}`);
        return outDir;
    }
    const openssl = spawnSync('openssl', [
        'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '825', '-nodes',
        '-keyout', keyPath, '-out', certPath,
        '-subj', `/CN=${HOST}`,
        '-addext', `subjectAltName=DNS:${HOST},DNS:localhost,IP:127.0.0.1`
    ], { encoding: 'utf8' });
    if (openssl.status === 0 && existsSync(keyPath) && existsSync(certPath)) {
        console.log(`[proxy] Generated self-signed certs with openssl in ${outDir}`);
        console.log('[proxy] Trust this cert in your browser/OS, or install mkcert and re-run scripts/generate-dev-certs.mjs');
        return outDir;
    }
    console.error('[proxy] Failed to generate TLS certs.');
    if (mkcert.stderr) console.error(mkcert.stderr);
    if (openssl.stderr) console.error(openssl.stderr);
    process.exit(1);
}

let certDir = findExistingCertDir();
if (!certDir) {
    const localCertDir = path.resolve(dir, '../certs');
    console.warn('[proxy] No existing certs found. Searched:');
    for (const c of candidateCertDirs()) console.warn(`  - ${c}`);
    console.warn(`[proxy] Creating certs in ${localCertDir}`);
    certDir = generateCerts(localCertDir);
} else {
    console.log(`[proxy] Using certs from ${certDir}`);
}

const options = {
    key: readFileSync(path.join(certDir, KEY_NAME)),
    cert: readFileSync(path.join(certDir, CERT_NAME))
};

function headerLines(headers) {
    return Object.entries(headers)
        .filter(([, value]) => value != null)
        .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}\r\n`)
        .join('');
}

function pathnameOf(url = '') {
    return (url.split('?')[0] || '').replace(/\/+$/, '') || '/';
}

function isPaymentCallback(url = '') {
    const path = pathnameOf(url);
    return path === '/payment-callback' || path === '/en/payment-callback';
}

function isOrdersPostCapture(url = '') {
    const path = pathnameOf(url);
    return path === '/orders' || path === '/en/orders' || isPaymentCallback(url);
}

function paymentReturnHtml(paymentResponse, raw) {
    return `<!doctype html><meta charset="utf-8"><title>Returning from 2C2P</title>
<script>
sessionStorage.setItem('cagPaymentResponse', ${JSON.stringify(paymentResponse || '')});
sessionStorage.setItem('cagPaymentRaw', ${JSON.stringify(raw || '')});
location.replace('/orders?paid=1');
</script>`;
}

function pathnameOnly(url = '') {
    return url.split('?')[0] || '/';
}

function isHybrisOcc(url = '') {
    const path = pathnameOnly(url);
    return path.startsWith('/cagcommercewebservices')
        || path.startsWith('/defaultauthorizationserver')
        || path.startsWith('/authorizationserver');
}

function isHybrisUi(url = '') {
    const path = pathnameOnly(url);
    return path === '/backoffice' || path.startsWith('/backoffice/')
        || path === '/hac' || path.startsWith('/hac/');
}

function rewriteHybrisUrl(value) {
    if (value == null) {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map(rewriteHybrisUrl);
    }
    return String(value).replace(/https?:\/\/(localhost|127\.0\.0\.1):9002/gi, 'https://dev.ishopchangi.com');
}

function rewriteHybrisHeaders(headers) {
    const out = { ...headers };
    for (const [key, value] of Object.entries(out)) {
        const name = key.toLowerCase();
        if (name === 'location') {
            out[key] = rewriteHybrisUrl(value);
        }
        if (name === 'set-cookie') {
            const cookies = Array.isArray(value) ? value : [value];
            out[key] = cookies.map(cookie => String(cookie)
                .replace(/;\s*Domain=[^;]*/ig, '')
                .replace(/https?:\/\/(localhost|127\.0\.0\.1):9002/gi, 'https://dev.ishopchangi.com'));
        }
    }
    return out;
}

function capturePaymentReturn(req, res) {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let paymentResponse = raw;
        try {
            const params = new URLSearchParams(raw);
            paymentResponse = params.get('paymentResponse') || params.get('response') || raw;
        } catch {
            /* keep raw */
        }
        try {
            const json = JSON.parse(raw);
            paymentResponse = json.paymentResponse || json.response || paymentResponse;
        } catch {
            /* not json */
        }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(paymentReturnHtml(paymentResponse, raw));
    });
}

function bouncePaymentCallbackGet(req, res) {
    const url = req.url || '';
    const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
    const params = new URLSearchParams(query);
    const paymentResponse = params.get('paymentResponse') || params.get('response') || '';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(paymentReturnHtml(paymentResponse, query));
}

function forward(req, res) {
    if (isPaymentCallback(req.url) && (req.method === 'GET' || req.method === 'HEAD')) {
        bouncePaymentCallbackGet(req, res);
        return;
    }
    if (isOrdersPostCapture(req.url) && (req.method === 'POST' || req.method === 'PUT')) {
        capturePaymentReturn(req, res);
        return;
    }
    const ui = isHybrisUi(req.url);
    const toHybris = ui || isHybrisOcc(req.url);
    const hostname = toHybris ? hybrisHost : '127.0.0.1';
    const port = toHybris ? hybrisPort : targetPort;
    const headers = { ...req.headers };
    if (ui) {
        headers.host = 'dev.ishopchangi.com';
        headers['x-forwarded-proto'] = 'https';
        headers['x-forwarded-host'] = 'dev.ishopchangi.com';
        headers['x-forwarded-port'] = '443';
    } else {
        headers.host = `${hostname}:${port}`;
    }
    const proxy = httpsRequest({
        hostname,
        port,
        path: req.url,
        method: req.method,
        headers,
        rejectUnauthorized: false,
        servername: 'localhost'
    }, proxyRes => {
        const outHeaders = ui ? rewriteHybrisHeaders(proxyRes.headers) : proxyRes.headers;
        res.writeHead(proxyRes.statusCode || 502, outHeaders);
        proxyRes.pipe(res);
    });
    proxy.on('error', err => {
        res.writeHead(502, { 'content-type': 'text/plain' });
        res.end(toHybris
            ? `Hub proxy could not reach local Hybris on ${hybrisHost}:${hybrisPort}: ${err.message}`
            : 'Hub proxy could not reach Vite on 5173: ' + err.message);
    });
    req.pipe(proxy);
}

const server = createServer(options, forward);

server.on('upgrade', (req, socket, head) => {
    const ui = isHybrisUi(req.url);
    const host = ui ? hybrisHost : '127.0.0.1';
    const port = ui ? hybrisPort : targetPort;
    const headers = { ...req.headers };
    headers.host = ui ? 'dev.ishopchangi.com' : `127.0.0.1:${targetPort}`;
    if (ui) {
        headers['x-forwarded-proto'] = 'https';
        headers['x-forwarded-host'] = 'dev.ishopchangi.com';
    }
    const proxySocket = tls.connect({
        host,
        port,
        rejectUnauthorized: false,
        servername: 'localhost'
    }, () => {
        proxySocket.write(`${req.method} ${req.url} HTTP/1.1\r\n${headerLines(headers)}\r\n`);
        if (head && head.length) {
            proxySocket.write(head);
        }
        proxySocket.pipe(socket);
        socket.pipe(proxySocket);
    });
    proxySocket.on('error', () => socket.destroy());
    socket.on('error', () => proxySocket.destroy());
});

server.listen(listenPort, '0.0.0.0', () => {
    console.log(`Hub https://dev.ishopchangi.com -> Vite :${targetPort}`);
    console.log(`OCC  /cagcommercewebservices /defaultauthorizationserver -> https://${hybrisHost}:${hybrisPort}`);
    console.log(`BO   /backoffice /hac -> https://${hybrisHost}:${hybrisPort}`);
});
server.on('error', err => {
    console.error(err);
    if (err && typeof err === 'object' && 'code' in err && err.code === 'EACCES') {
        console.error(`Port ${listenPort} needs elevated privileges. Prefer: CIAM_PROXY_PORT=8443 npm run dev:hub`);
        console.error('(or: CIAM_PROXY_PORT=8443 node scripts/dev-ishopchangi-proxy.mjs)');
    }
    process.exit(1);
});
