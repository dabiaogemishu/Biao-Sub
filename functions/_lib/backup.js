import { loadProxy, normalizeProxy, saveProxy } from './proxy-settings.js';
import { generateToken } from './core/token.js';
import { rebuildCachesFor } from './output/render.js';

export function sanitizeProxyForBackup(proxy) {
    const current = normalizeProxy({ ...(proxy || {}), password: '' });
    return {
        enabled: current.enabled,
        host: current.host,
        port: current.port,
        username: current.username
    };
}

export function hasProxyConfig(proxy) {
    if (!proxy || typeof proxy !== 'object') return false;
    return Boolean(proxy.enabled || proxy.host || proxy.username);
}

export const ENCRYPTED_BACKUP_ERROR = '这是加密备份，请先在面板里用口令解密后再导入';

export function isEncryptedBackupPayload(payload) {
    return Boolean(
        payload
        && typeof payload === 'object'
        && payload.encrypted === true
        && (payload.ciphertext || payload.kind === 'biaosub-backup')
    );
}

export function planRestore(payload, mode) {
    if (isEncryptedBackupPayload(payload)) throw new Error(ENCRYPTED_BACKUP_ERROR);
    const action = mode === 'append' ? 'append' : 'overwrite';
    const proxy = payload?.proxy && typeof payload.proxy === 'object'
        ? sanitizeProxyForBackup(payload.proxy)
        : null;
    return {
        mode: action,
        items: Array.isArray(payload?.items) ? payload.items : [],
        groups: Array.isArray(payload?.groups) ? payload.groups : [],
        templates: Array.isArray(payload?.templates) ? payload.templates : [],
        proxy,
        includeProxy: payload?.includeProxy !== false && hasProxyConfig(proxy)
    };
}


function asList(value) {
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
    }
    return Array.isArray(value) ? value : [];
}

function asObject(value, fallback = {}) {
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
        } catch { return fallback; }
    }
    return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
}

function asJson(value, fallback) {
    if (typeof value === 'string') return value;
    return JSON.stringify(value ?? fallback);
}

async function runBatch(db, statements) {
    const size = 40;
    for (let i = 0; i < statements.length; i += size) {
        await db.batch(statements.slice(i, i + size));
    }
}

export async function restoreBackup(db, payload, mode) {
    const plan = planRestore(payload, mode);
    const statements = [];
    if (plan.mode === 'overwrite') {
        statements.push(db.prepare('DELETE FROM subscriptions'));
        statements.push(db.prepare('DELETE FROM groups'));
        statements.push(db.prepare('DELETE FROM templates'));
    }
    if (plan.mode === 'overwrite') {
    const keepId = plan.mode === 'overwrite';
    for (const item of plan.items) {
        const fields = [
            item.name || '未命名资源',
            item.url || '',
            item.source_url || null,
            item.type || 'node',
            asJson(item.info, {}),
            asJson(item.params, {}),
            item.status ?? 1,
            item.sort_order ?? 0,
            item.snapshot || null
        ];
        if (keepId && item.id != null) {
            statements.push(db.prepare(
                'INSERT INTO subscriptions (id, name, url, source_url, type, info, params, status, sort_order, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(item.id, ...fields));
        } else {
            statements.push(db.prepare(
                'INSERT INTO subscriptions (name, url, source_url, type, info, params, status, sort_order, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(...fields));
        }
    }
    for (const group of plan.groups) {
        const fields = [
            group.name || '未命名聚合',
            group.token,
            asJson(group.config, []),
            asJson(group.clash_config, {}),
            group.cached_yaml || null,
            group.access_count || 0,
            group.last_accessed || null,
            group.status ?? 1,
            group.sort_order ?? 0
        ];
        if (!group.token) continue;
        if (keepId && group.id != null) {
            statements.push(db.prepare(
                'INSERT INTO groups (id, name, token, config, clash_config, cached_yaml, access_count, last_accessed, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(group.id, ...fields));
        } else {
            statements.push(db.prepare(
                'INSERT INTO groups (name, token, config, clash_config, cached_yaml, access_count, last_accessed, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(...fields));
        }
    }
    for (const template of plan.templates) {
        const fields = [
            template.name || '未命名模板',
            template.header || '',
            asJson(template.groups, []),
            template.rules || ''
        ];
        if (keepId && template.id != null) {
            statements.push(db.prepare(
                'INSERT INTO templates (id, name, header, groups, rules) VALUES (?, ?, ?, ?, ?)'
            ).bind(template.id, ...fields));
        } else {
            statements.push(db.prepare(
                'INSERT INTO templates (name, header, groups, rules) VALUES (?, ?, ?, ?)'
            ).bind(...fields));
        }
    }
    }
    if (plan.mode === 'append') {
        const idMap = new Map();
        for (const item of plan.items) {
            const fields = [
                item.name || '未命名资源',
                item.url || '',
                item.source_url || null,
                item.type || 'node',
                asJson(item.info, {}),
                asJson(item.params, {}),
                item.status ?? 1,
                item.sort_order ?? 0,
                item.snapshot || null
            ];
            const inserted = await db.prepare(
                'INSERT INTO subscriptions (name, url, source_url, type, info, params, status, sort_order, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(...fields).run();
            const newId = Number(inserted?.meta?.last_row_id);
            if (item.id != null && Number.isInteger(newId) && newId > 0) {
                idMap.set(String(item.id), newId);
            }
        }
        const remapMembers = (list) => asList(list).map(item => {
            if (!item || item.subId == null) return null;
            const nextId = idMap.get(String(item.subId));
            if (nextId == null) return null;
            return { ...item, subId: nextId };
        }).filter(Boolean);
        for (const group of plan.groups) {
            if (!group) continue;
            const config = remapMembers(group.config);
            const currentClash = asObject(group.clash_config, {});
            const clashConfig = { ...currentClash, resources: remapMembers(currentClash.resources) };
            statements.push(db.prepare(
                'INSERT INTO groups (name, token, config, clash_config, cached_yaml, access_count, last_accessed, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(
                group.name || '未命名聚合',
                generateToken(),
                asJson(config, []),
                asJson(clashConfig, {}),
                group.cached_yaml || null,
                group.access_count || 0,
                group.last_accessed || null,
                group.status ?? 1,
                group.sort_order ?? 0
            ));
        }
        for (const template of plan.templates) {
            statements.push(db.prepare(
                'INSERT INTO templates (name, header, groups, rules) VALUES (?, ?, ?, ?)'
            ).bind(
                template.name || '未命名模板',
                template.header || '',
                asJson(template.groups, []),
                template.rules || ''
            ));
        }
    }
    await runBatch(db, statements);
    if (plan.mode === 'overwrite') {
        for (const table of ['subscriptions', 'groups', 'templates']) {
            try {
                await db.prepare(
                    `UPDATE sqlite_sequence SET seq = IFNULL((SELECT MAX(id) FROM ${table}), 0) WHERE name = ?`
                ).bind(table).run();
            } catch { /* 新库可能还没有 sqlite_sequence */ }
        }
    }
    if (plan.includeProxy && plan.proxy) {
        const stored = await loadProxy(db);
        if (plan.mode === 'overwrite' || (!stored.enabled && !stored.host && !stored.username && !stored.password)) {
            await saveProxy(db, {
                ...plan.proxy,
                password: stored.password || ''
            });
        }
    }
    try {
        await rebuildCachesFor(db);
    } catch {
        /* 数据已写入，节点数可在下次保存或客户端拉取时补上 */
    }
    return plan;
}
