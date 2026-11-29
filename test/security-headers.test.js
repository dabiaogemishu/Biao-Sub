import assert from 'node:assert/strict';
import test from 'node:test';
import { applySecurityHeaders, SECURITY_HEADERS } from '../functions/_lib/security-headers.js';

test('接口响应会补上常用安全头，已有的同名头不覆盖', () => {
    const headers = new Headers();
    applySecurityHeaders(headers);
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(headers.get('X-Frame-Options'), 'DENY');
    assert.equal(headers.get('Referrer-Policy'), 'same-origin');
    assert.equal(headers.get('X-Robots-Tag'), 'noindex');
    assert.equal(Object.keys(SECURITY_HEADERS).length, 4);

    const keep = new Headers({ 'X-Frame-Options': 'SAMEORIGIN' });
    applySecurityHeaders(keep);
    assert.equal(keep.get('X-Frame-Options'), 'SAMEORIGIN');
    assert.equal(keep.get('X-Content-Type-Options'), 'nosniff');
});
