import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreBackup, sanitizeProxyForBackup } from '../functions/_lib/backup.js';

function fakeDb(seed = {}) {
    const tables = {
        subscriptions: [...(seed.subscriptions || [])],
        groups: [...(seed.groups || [])],
        templates: [...(seed.templates || [])],
        settings: { ...(seed.settings || {}) }
    };
    const seq = {
        subscriptions: Math.max(0, ...tables.subscriptions.map(row => Number(row.id) || 0)),
        groups: Math.max(0, ...tables.groups.map(row => Number(row.id) || 0)),
        templates: Math.max(0, ...tables.templates.map(row => Number(row.id) || 0))
    };
    const api = {
        tables,
        prepare(sql) {
            const stmt = {
                sql,
                args: [],
                bind(...args) { stmt.args = args; return stmt; },
                async run() {
                    if (/^DELETE FROM (subscriptions|groups|templates)/.test(sql)) {
                        tables[RegExp.$1] = [];
                        return { success: true };
                    }
                    if (sql.startsWith('UPDATE groups SET cached_yaml')) {
                        const key = stmt.args[stmt.args.length - 1];
                        const row = tables.groups.find(item => String(item.id) === String(key) || item.token === key);
                        if (row) {
                            row.cached_yaml = stmt.args[0];
                            if (stmt.args.length > 2) row.output_node_count = stmt.args[1];
                        }
                        return { success: true };
                    }
                    const insert = sql.match(/^INSERT INTO (subscriptions|groups|templates) \(([^)]+)\)/);
                    if (insert) {
                        const table = insert[1];
                        const cols = insert[2].split(',').map(item => item.trim());
                        const row = {};
                        cols.forEach((col, i) => { row[col] = stmt.args[i]; });
                        if (row.id == null) row.id = ++seq[table];
                        else seq[table] = Math.max(seq[table], Number(row.id) || 0);
                        tables[table].push(row);
                        return { success: true, meta: { last_row_id: row.id } };
                    }
                    if (sql.startsWith('SELECT') && sql.includes('settings') || sql.includes('proxy')) {
                        return { success: true };
                    }
                    return { success: true };
                },
                async first() {
                    if (sql.includes('FROM settings') || sql.toLowerCase().includes('proxy')) return tables.settings.proxy || null;
                    return null;
                },
                async all() {
                    if (sql.includes('FROM groups')) {
                        const rows = tables.groups.filter(row => !sql.includes('status = 1') || Number(row.status ?? 1) === 1);
                        return { results: rows };
                    }
                    if (sql.includes('FROM subscriptions')) {
                        const ids = new Set(stmt.args.map(Number));
                        const rows = tables.subscriptions.filter(row => !ids.size || ids.has(Number(row.id)));
                        return { results: rows };
                    }
                    return { results: [] };
                }
            };
            return stmt;
        },
        async batch(statements) { return Promise.all(statements.map(item => item.run())); }
    };
    return api;
}

test('追加备份会重新分配资源 ID，并给聚合组新的订阅 token', async () => {
    const db = fakeDb({
        subscriptions: [{ id: 1, name: '已有', url: 'ss://old' }],
        groups: [{ id: 1, name: '旧组', token: 'oldtoken' }]
    });
    const plan = await restoreBackup(db, {
        items: [{ id: 1, name: '备份节点', url: 'ss://new' }],
        groups: [{
            id: 1,
            name: '备份聚合',
            token: 'oldtoken',
            config: [{ subId: 1, include: '' }],
            clash_config: { mode: 'generate', resources: [{ subId: 1, include: '' }] }
        }]
    }, 'append');
    assert.equal(plan.mode, 'append');
    assert.equal(db.tables.subscriptions.length, 2);
    assert.equal(db.tables.groups.length, 2);
    const added = db.tables.subscriptions.find(row => row.name === '备份节点');
    const addedGroup = db.tables.groups.find(row => row.name === '备份聚合');
    assert.ok(added);
    assert.ok(addedGroup);
    assert.notEqual(added.id, 1);
    assert.notEqual(addedGroup.token, 'oldtoken');
    assert.match(String(addedGroup.token), /^[A-Za-z0-9]+$/);
    const config = JSON.parse(addedGroup.config);
    const clash = JSON.parse(addedGroup.clash_config);
    assert.equal(config[0].subId, added.id);
    assert.equal(clash.resources[0].subId, added.id);
    assert.equal(db.tables.subscriptions[0].name, '已有');
    assert.equal(db.tables.groups[0].token, 'oldtoken');
});

test('覆盖备份仍会删除现有数据并保留原 token', async () => {
    const db = fakeDb({
        subscriptions: [{ id: 9, name: '旧', url: 'ss://old' }],
        groups: [{ id: 3, name: '旧组', token: 'keep-me' }]
    });
    await restoreBackup(db, {
        items: [{ id: 4, name: '新节点', url: 'ss://new' }],
        groups: [{ id: 8, name: '新组', token: 'keep-me', config: [{ subId: 4 }] }]
    }, 'overwrite');
    assert.equal(db.tables.subscriptions.length, 1);
    assert.equal(db.tables.subscriptions[0].id, 4);
    assert.equal(db.tables.groups.length, 1);
    assert.equal(db.tables.groups[0].token, 'keep-me');
    assert.equal(JSON.parse(db.tables.groups[0].config)[0].subId, 4);
});

test('恢复备份后会重建缓存并补上处理后的节点数', async () => {
    const db = fakeDb();
    await restoreBackup(db, {
        items: [{ id: 4, name: '新节点', url: 'ss://YWVzLTI1Ni1nY206cGFzcw@1.1.1.1:8388#home' }],
        groups: [{ id: 8, name: '新组', token: 'keep-me', config: [{ subId: 4 }], status: 1 }]
    }, 'overwrite');
    assert.equal(db.tables.groups.length, 1);
    assert.equal(db.tables.groups[0].output_node_count, 1);
    assert.ok(String(db.tables.groups[0].cached_yaml || '').includes('proxies:'));
});

test('sanitizeProxyForBackup 去掉密码字段', () => {
    const sanitized = sanitizeProxyForBackup({ host: '127.0.0.1', port: 1080, username: 'u', password: 'secret', enabled: true });
    assert.equal(sanitized.host, '127.0.0.1');
    assert.equal(sanitized.username, 'u');
    assert.equal(sanitized.password, undefined);
    assert.ok(!Object.prototype.hasOwnProperty.call(sanitized, 'password'));
});
