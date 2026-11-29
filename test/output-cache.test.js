import assert from 'node:assert/strict';
import test from 'node:test';
import { outputNodeCount, saveGroupCache } from '../functions/_lib/output/render.js';

test('缓存聚合组结果时会一并记下处理后的节点数', async () => {
    assert.equal(outputNodeCount({ nodes: [{}, {}] }), 2);
    assert.equal(outputNodeCount({}), 0);
    const calls = [];
    const db = {
        prepare(sql) {
            return {
                bind(...args) {
                    calls.push({ sql, args });
                    return { async run() { return { success: true }; } };
                }
            };
        }
    };
    await saveGroupCache(db, { clash: 'proxies: []', nodes: [{ name: 'a' }] }, { id: 7 });
    assert.equal(calls[0].sql, 'UPDATE groups SET cached_yaml = ?, output_node_count = ? WHERE id = ?');
    assert.deepEqual(calls[0].args, ['proxies: []', 1, 7]);
    await saveGroupCache(db, { clash: 'x', nodes: [] }, { token: 'abcd' });
    assert.equal(calls[1].sql, 'UPDATE groups SET cached_yaml = ?, output_node_count = ? WHERE token = ?');
    assert.deepEqual(calls[1].args, ['x', 0, 'abcd']);
});
