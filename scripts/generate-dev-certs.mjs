#!/usr/bin/env node
/**
 * Generate TLS certs for the local CIAM / hub proxy (dev.ishopchangi.com).
 * Prefer mkcert; fall back to openssl self-signed.
 * Writes into UI-local ../certs and, when present, sibling ../../automation-be/certs.
 * Do not commit private keys.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const KEY_NAME = 'dev.ishopchangi.com-key.pem';
const CERT_NAME = 'dev.ishopchangi.com.pem';
const HOST = 'dev.ishopchangi.com';

function generateInto(outDir) {
    mkdirSync(outDir, { recursive: true });
    const keyPath = path.join(outDir, KEY_NAME);
    const certPath = path.join(outDir, CERT_NAME);

    const mkcert = spawnSync(
        'mkcert',
        ['-cert-file', certPath, '-key-file', keyPath, HOST, 'localhost', '127.0.0.1'],
        { encoding: 'utf8' }
    );
    if (mkcert.status === 0 && existsSync(keyPath) && existsSync(certPath)) {
        console.log(`[certs] mkcert -> ${outDir}`);
        return true;
    }

    const openssl = spawnSync(
        'openssl',
        [
            'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '825', '-nodes',
            '-keyout', keyPath, '-out', certPath,
            '-subj', `/CN=${HOST}`,
            '-addext', `subjectAltName=DNS:${HOST},DNS:localhost,IP:127.0.0.1`
        ],
        { encoding: 'utf8' }
    );
    if (openssl.status === 0 && existsSync(keyPath) && existsSync(certPath)) {
        console.log(`[certs] openssl self-signed -> ${outDir}`);
        console.log('[certs] Trust this cert in your browser/OS, or install mkcert and re-run.');
        return true;
    }

    console.error(`[certs] Failed to generate into ${outDir}`);
    if (mkcert.stderr) console.error(mkcert.stderr);
    if (openssl.stderr) console.error(openssl.stderr);
    return false;
}

const targets = [];
const localCerts = path.resolve(dir, '../certs');
targets.push(localCerts);

const siblingBe = path.resolve(dir, '../../automation-be');
if (existsSync(siblingBe)) {
    targets.push(path.join(siblingBe, 'certs'));
}

let ok = true;
for (const outDir of targets) {
    if (!generateInto(outDir)) ok = false;
}

if (!ok) {
    process.exit(1);
}
console.log('[certs] Done. Files:', KEY_NAME, CERT_NAME);
console.log('[certs] Do not commit private keys.');
