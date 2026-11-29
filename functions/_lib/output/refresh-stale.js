import { parseJson } from '../core/model.js';
import { loadProxy } from '../proxy-settings.js';
import { fetchSubscription, performRemoteRefresh, recordRefreshFailure } from '../remote-service.js';
import { isRemoteStale } from '../subscribe/traffic.js';
import { staleRefreshHours } from './build.js';
import { DEFAULT_UA, sanitizeUserAgent } from '../socks5.js';

function asSub(row) {
    return {
        ...row,
        info: parseJson(row.info, {}),
        params: parseJson(row.params, {})
    };
}

export async function refreshStaleMembers(db, subs, clashConfig, options = {}) {
    const hours = staleRefreshHours(clashConfig);
    if (hours <= 0) return { subs: (subs || []).map(asSub), refreshed: [] };
    const timeoutMs = options.timeoutMs || 8000;
    const proxy = options.proxy || await loadProxy(db);
    const now = options.now || Date.now();
    const targets = (subs || []).filter(row => row?.type === 'remote' && row.source_url && isRemoteStale(parseJson(row.info, {}), hours, now));
    if (!targets.length) return { subs: (subs || []).map(asSub), refreshed: [] };

    const results = await Promise.all(targets.map(async (row) => {
        const params = parseJson(row.params, {});
        const ua = sanitizeUserAgent(params.ua || DEFAULT_UA);
        try {
            const { content, subInfo } = await fetchSubscription(row.source_url, ua, proxy, { timeoutMs });
            const result = await performRemoteRefresh(db, row.id, content, subInfo);
            return { id: row.id, ok: result.ok === true, error: result.ok ? '' : (result.error || '刷新失败') };
        } catch (error) {
            const message = String(error?.message || '刷新失败').slice(0, 160);
            await recordRefreshFailure(db, row.id, message);
            return { id: row.id, ok: false, error: message };
        }
    }));

    const ids = [...new Set((subs || []).map(row => Number(row.id)).filter(id => Number.isInteger(id)))];
    if (!ids.length) return { subs: (subs || []).map(asSub), refreshed: results };
    const placeholders = ids.map(() => '?').join(',');
    const { results: latest } = await db.prepare(
        `SELECT id, name, url, type, source_url, params, info, snapshot FROM subscriptions WHERE id IN (${placeholders})`
    ).bind(...ids).all();
    const map = new Map((latest || []).map(row => [Number(row.id), asSub(row)]));
    const next = (subs || []).map(row => map.get(Number(row.id)) || asSub(row));
    return { subs: next, refreshed: results };
}
