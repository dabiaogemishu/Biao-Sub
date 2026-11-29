import { parseJson } from '../core/model.js';
import { loadProxy } from '../proxy-settings.js';
import { fetchSubscription, performRemoteRefresh, recordRefreshFailure } from '../remote-service.js';
import { safeRemoteError } from '../safe-error.js';
import { DEFAULT_UA, sanitizeUserAgent } from '../socks5.js';
import { canonicalize } from '../subscribe/store.js';
import { withRefreshMeta } from '../subscribe/traffic.js';
import { createdResource } from './subscription.js';

async function refreshOne(db, id, proxy) {
    const row = await db.prepare("SELECT id, name, source_url, params FROM subscriptions WHERE id = ? AND type = 'remote'").bind(id).first();
    if (!row) return { ok: false, status: 404, error: '资源不存在或不是远程订阅', id };
    if (!row.source_url) return { ok: false, status: 400, error: '这条远程订阅没有来源地址', id, name: row.name };
    try {
        const params = parseJson(row.params, {});
        const ua = sanitizeUserAgent(params.ua || DEFAULT_UA);
        const { content, subInfo } = await fetchSubscription(row.source_url, ua, proxy);
        const result = await performRemoteRefresh(db, id, content, subInfo);
        return { ...result, id: Number(row.id), name: row.name };
    } catch (error) {
        const message = safeRemoteError(error);
        await recordRefreshFailure(db, id, message);
        return { ok: false, status: 502, error: message, id: Number(row.id), name: row.name };
    }
}

export function registerRemoteRoutes(app) {
    app.post('/remote', async (c) => {
        const body = await c.req.json();
        const sourceUrl = (body.url || '').trim();
        if (!sourceUrl) return c.json({ success: false, error: '请输入订阅链接' }, 400);
        const ua = sanitizeUserAgent(body.ua || DEFAULT_UA);
        try {
            const proxy = await loadProxy(c.env.DB);
            const { content, subInfo } = await fetchSubscription(sourceUrl, ua, proxy);
            const stored = canonicalize(content);
            if (!stored.ok) return c.json({ success: false, error: stored.error }, 422);
            const name = body.name || subInfo.fileName || `远程订阅 (${stored.parsed.nodes.length}个节点)`;
            const info = withRefreshMeta({ ...subInfo, nodeCount: stored.parsed.nodes.length, format: stored.parsed.format }, true);
            const inserted = await c.env.DB.prepare(
                'INSERT INTO subscriptions (name, url, source_url, type, params, info, snapshot, sort_order, status) VALUES (?, ?, ?, ?, ?, ?, ?, 9999, 1)'
            ).bind(name, stored.url, sourceUrl, 'remote', JSON.stringify({ ua }), JSON.stringify(info), '').run();
            const resources = [createdResource(
                inserted?.meta?.last_row_id,
                name,
                stored.url,
                'remote',
                JSON.stringify(info),
                9999,
                { source_url: sourceUrl, params: JSON.stringify({ ua }) }
            )].filter(Boolean);
            return c.json({ success: true, data: { name, nodeCount: stored.parsed.nodes.length, subInfo: info }, warnings: stored.warnings, resources });
        } catch (error) {
            return c.json({ success: false, error: safeRemoteError(error) }, 502);
        }
    });

    app.post('/remote/refresh-all', async (c) => {
        const body = await c.req.json().catch(() => ({}));
        const { results } = await c.env.DB.prepare(
            "SELECT id, name, source_url FROM subscriptions WHERE type = 'remote' ORDER BY sort_order ASC, id DESC"
        ).all();
        let rows = results || [];
        if (Array.isArray(body?.ids) && body.ids.length) {
            const allow = new Set(body.ids.map(String));
            rows = rows.filter(row => allow.has(String(row.id)));
        }
        const proxy = await loadProxy(c.env.DB);
        const outcomes = [];
        for (const row of rows) {
            const result = await refreshOne(c.env.DB, row.id, proxy);
            outcomes.push({
                id: Number(row.id),
                name: row.name,
                success: result.ok === true,
                nodeCount: result.nodeCount || 0,
                error: result.ok ? '' : (result.error || '刷新失败'),
                subInfo: result.subInfo || null
            });
        }
        const ok = outcomes.filter(item => item.success).length;
        const fail = outcomes.filter(item => !item.success).length;
        return c.json({
            success: true,
            results: outcomes,
            ok,
            fail,
            data: { results: outcomes, ok, fail }
        });
    });

    app.post('/remote/refresh/:id', async (c) => {
        const id = c.req.param('id');
        const proxy = await loadProxy(c.env.DB);
        const result = await refreshOne(c.env.DB, id, proxy);
        if (!result.ok) return c.json({ success: false, error: result.error }, result.status || 422);
        return c.json({ success: true, data: { nodeCount: result.nodeCount, subInfo: result.subInfo, id: result.id, name: result.name }, warnings: result.warnings || [] });
    });
}
