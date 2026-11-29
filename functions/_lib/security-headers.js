export const SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex'
};

export function applySecurityHeaders(headers) {
    if (!headers) return headers;
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        if (typeof headers.has === 'function' && headers.has(name)) continue;
        if (typeof headers.set === 'function') headers.set(name, value);
    }
    return headers;
}
