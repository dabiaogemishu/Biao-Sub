import { parseJson } from '../core/model.js';
import { restoreBackup, sanitizeProxyForBackup, hasProxyConfig } from '../backup.js';
import { GENERIC_SERVER_ERROR } from '../safe-error.js';
import { loadProxy } from '../proxy-settings.js';

export function registerBackupRoutes(app) {
    app.get('/backup', async (c) => {
        const subs = (await c.env.DB.prepare('SELECT * FROM subscriptions').all()).results || [];
        const groups = (await c.env.DB.prepare('SELECT * FROM groups').all()).results || [];
        const templates = (await c.env.DB.prepare('SELECT * FROM templates').all()).results || [];
        const proxy = sanitizeProxyForBackup(await loadProxy(c.env.DB));
        return c.json({
            success: true,
            data: {
                items: subs.map(row => ({ ...row, info: parseJson(row.info, {}), params: parseJson(row.params, {}) })),
                groups: groups.map(row => ({
                    ...row,
                    config: parseJson(row.config, []),
                    clash_config: parseJson(row.clash_config, {})
                })),
                templates: templates.map(row => ({ ...row, groups: parseJson(row.groups, []) })),
                proxy: hasProxyConfig(proxy) ? proxy : null,
                includesProxy: hasProxyConfig(proxy),
                proxyPasswordIncluded: false
            }
        });
    });

    app.post('/restore', async (c) => {
        const body = await c.req.json();
        try {
            const plan = await restoreBackup(c.env.DB, body, body.mode);
            return c.json({ success: true, mode: plan.mode });
        } catch (error) {
            const message = String(error?.message || '').trim();
            const safe = message && !/https?:\/\/|[a-z][a-z0-9+.-]*:\/\//i.test(message) && message.length <= 160
                ? message
                : GENERIC_SERVER_ERROR;
            return c.json({ success: false, error: safe }, 400);
        }
    });
}
