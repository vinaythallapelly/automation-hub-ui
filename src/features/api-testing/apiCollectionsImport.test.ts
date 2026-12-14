import assert from 'node:assert/strict';
import test from 'node:test';
import {
    catalogSlug,
    looksLikeCurl,
    parseCurl,
    parseImport,
    toCurlCommand
} from './apiCollectionsImport.ts';

test('parses chrome-style curl with headers and json body', () => {
    const parsed = parseCurl(`curl 'https://uat.example/cag/users/current/carts' \\
  -H 'authorization: Bearer tok' \\
  -H 'content-type: application/json' \\
  --data-raw '{"code":"SKU1"}'`);
    assert.equal(parsed.method, 'POST');
    assert.equal(parsed.url, 'https://uat.example/cag/users/current/carts');
    assert.equal(parsed.headers.authorization, 'Bearer tok');
    assert.equal(parsed.body, '{"code":"SKU1"}');
});

test('defaults to GET when curl has no data', () => {
    const parsed = parseCurl('curl --location https://example.com/health');
    assert.equal(parsed.method, 'GET');
    assert.equal(parsed.url, 'https://example.com/health');
});

test('round-trips curl quoting', () => {
    const curl = toCurlCommand({
        method: 'PUT',
        url: "https://ex.test/a?q=1",
        headers: { 'Content-Type': 'application/json' },
        body: `{"name":"O'Brien"}`
    });
    const parsed = parseCurl(curl);
    assert.equal(parsed.method, 'PUT');
    assert.equal(parsed.body, `{"name":"O'Brien"}`);
    assert.equal(parsed.headers['Content-Type'], 'application/json');
});

test('imports postman environment values', () => {
    const parsed = parseImport(JSON.stringify({
        name: 'WeChat UAT',
        values: [
            { key: 'occWs', value: 'https://wechat.example', enabled: true },
            { key: 'skip', value: 'no', enabled: false }
        ]
    }));
    assert.equal(parsed.kind, 'environment');
    if (parsed.kind !== 'environment') {
        return;
    }
    assert.equal(parsed.environment.id, 'wechat-uat');
    assert.equal(parsed.environment.variables.occWs, 'https://wechat.example');
    assert.equal(parsed.environment.variables.skip, undefined);
});

test('imports postman collection folders as request folders', () => {
    const parsed = parseImport(JSON.stringify({
        info: { name: 'Guest flow', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
        item: [{
            name: 'Auth',
            item: [{
                name: 'Token',
                request: {
                    method: 'POST',
                    header: [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }],
                    url: '{{occWs}}/authorizationserver/oauth/token',
                    body: { mode: 'raw', raw: 'grant_type=client_credentials' }
                }
            }]
        }]
    }));
    assert.equal(parsed.kind, 'collection');
    if (parsed.kind !== 'collection') {
        return;
    }
    assert.equal(parsed.collections.length, 1);
    assert.equal(parsed.collections[0].requests[0].folder, 'Auth');
    assert.equal(parsed.collections[0].requests[0].method, 'POST');
    assert.equal(parsed.collections[0].requests[0].body, 'grant_type=client_credentials');
});

test('looksLikeCurl and slug helpers', () => {
    assert.equal(looksLikeCurl('  CURL https://x'), true);
    assert.equal(looksLikeCurl('{'), false);
    assert.equal(catalogSlug('WeChat UAT'), 'wechat-uat');
});
