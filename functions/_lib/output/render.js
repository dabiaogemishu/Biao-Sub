import { parseJson } from '../core/model.js';
import { parseSubscription } from '../subscribe/parse.js';
import { chainRejection, finalizeNodes, mergedUserinfo, policyGroupNames, renderHostedSubscription, renderSubscription, selectNodes } from './build.js';
import { refreshStaleMembers } from './refresh-stale.js';

export function entriesFrom(group, subsById) {
    const clashConfig = group.clash_config || {};
    const items = Array.isArray(group.config) ? group.config : [];
    const entries = [];
    for (const item of items) {
        if (!item || item.subId == null) continue;
        const sub = subsById.get(Number(item.subId));
        if (!sub || !sub.url) continue;
        const parsed = parseSubscription(sub.url);
        entries.push({
            subId: Number(item.subId),
            nodes: parsed.nodes,
            include: item.include,
            selectedNodes: item.include?.length ? undefined : item.selectedNodes,
            dialerProxy: item.dialerProxy,
            resourceName: sub.name || ''
        });
    }
    return { entries, clashConfig };
}

export async function chainProblem(db, config, clashConfig) {
    const items = Array.isArray(config) ? config : [];
    if (!items.some(item => item?.dialerProxy?.enabled)) return '';
    const ids = [...new Set(items.map(item => Number(item.subId)).filter(id => Number.isInteger(id)))];
    let subs = [];
    if (ids.length) {
        const placeholders = ids.map(() => '?').join(',');
        const { results } = await db.prepare(
            `SELECT id, name, url, type, source_url, params, info, snapshot FROM subscriptions WHERE id IN (${placeholders})`
        ).bind(...ids).all();
        subs = results || [];
    }
    const map = new Map(subs.map(sub => [Number(sub.id), sub]));
    const { entries } = entriesFrom({ config: items, clash_config: clashConfig || {} }, map);
    return chainRejection(entries, policyGroupNames(clashConfig || {}), clashConfig?.process);
}

export function buildGroupFromRows(group, subs) {
    const clashConfig = parseJson(group.clash_config, {});
    const config = parseJson(group.config, []);
    const map = new Map((subs || []).map(sub => [Number(sub.id), sub]));
    const { entries } = entriesFrom({ config, clash_config: clashConfig }, map);
    if (clashConfig.mode === 'raw') return renderHostedSubscription(clashConfig.raw_yaml || '', finalizeNodes(entries, clashConfig.process));
    return renderSubscription({ entries, clashConfig });
}

export async function loadMemberSubs(db, config) {
    const ids = [...new Set((Array.isArray(config) ? config : []).map(item => Number(item?.subId)).filter(id => Number.isInteger(id)))];
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    const { results } = await db.prepare(
        `SELECT id, name, url, type, source_url, params, info, snapshot FROM subscriptions WHERE id IN (${placeholders})`
    ).bind(...ids).all();
    return results || [];
}

export async function buildGroupOutput(db, group, options = {}) {
    const clashConfig = parseJson(group.clash_config, {});
    const config = parseJson(group.config, []);
    let subs = await loadMemberSubs(db, config);
    if (options.refreshStale !== false) {
        const refreshed = await refreshStaleMembers(db, subs, clashConfig, options);
        subs = refreshed.subs;
    }
    const built = buildGroupFromRows({ config, clash_config: clashConfig }, subs);
    built.userinfo = mergedUserinfo(subs);
    return built;
}

export async function previewGroupConfig(db, config, clashConfig) {
    const subs = await loadMemberSubs(db, config || []);
    const built = buildGroupFromRows({ config: config || [], clash_config: clashConfig || {} }, subs);
    return {
        nodes: (built.nodes || []).map(node => ({
            name: node.name,
            type: node.type,
            server: node.server,
            port: node.port
        })),
        count: (built.nodes || []).length,
        errors: built.errors || []
    };
}

export function outputNodeCount(built) {
    return Array.isArray(built?.nodes) ? built.nodes.length : 0;
}

export function saveGroupCache(db, built, key) {
    const yaml = built?.clash || '';
    const count = outputNodeCount(built);
    if (key?.token) {
        return db.prepare('UPDATE groups SET cached_yaml = ?, output_node_count = ? WHERE token = ?')
            .bind(yaml, count, key.token)
            .run();
    }
    return db.prepare('UPDATE groups SET cached_yaml = ?, output_node_count = ? WHERE id = ?')
        .bind(yaml, count, key.id)
        .run();
}

export async function rebuildCachesFor(db, resourceIds) {
    const wanted = new Set((resourceIds || []).map(id => String(id)));
    const { results } = await db.prepare('SELECT id, config, clash_config FROM groups WHERE status = 1').all();
    for (const row of results || []) {
        const config = parseJson(row.config, []);
        const used = !wanted.size || config.some(item => wanted.has(String(item.subId)));
        if (!used) continue;
        const built = await buildGroupOutput(db, row, { refreshStale: false });
        await saveGroupCache(db, built, { id: row.id });
    }
}
