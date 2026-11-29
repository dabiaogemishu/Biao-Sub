import assert from 'node:assert/strict';
import test from 'node:test';
import {
    formatBytes,
    hasTrafficInfo,
    isRemoteStale,
    mergeTrafficInfos,
    toUserinfoHeader,
    trafficSummary,
    withRefreshMeta
} from '../functions/_lib/subscribe/traffic.js';
import { mergedUserinfo } from '../functions/_lib/output/build.js';
import { planRestore, sanitizeProxyForBackup } from '../functions/_lib/backup.js';

test('多份流量信息会加总用量，到期取最早的一个', () => {
    const merged = mergeTrafficInfos([
        { upload: 100, download: 200, total: 1000, expire: 2000 },
        { upload: 50, download: 50, total: 800, expire: 1500 },
        { name: 'no traffic' }
    ]);
    assert.deepEqual(merged, { upload: 150, download: 250, total: 1800, expire: 1500 });
    assert.equal(toUserinfoHeader(merged), 'upload=150; download=250; total=1800; expire=1500');
    assert.match(trafficSummary(merged, 1000 * 1000), /已用|B/);
    assert.equal(formatBytes(1024), '1.00 KB');
    const header = mergedUserinfo([
        { info: { upload: 10, download: 20, total: 100, expire: 9 } },
        { info: { upload: 1, download: 2, total: 50, expire: 3 } }
    ]);
    assert.equal(header, 'upload=11; download=22; total=150; expire=3');
});

test('刷新元数据可以判断是否过期，失败也会记下时间以免反复拉取', () => {
    assert.equal(isRemoteStale({}, 6, Date.now()), true);
    const ok = withRefreshMeta({ upload: 1 }, true);
    assert.equal(ok.lastRefreshOk, true);
    assert.equal(isRemoteStale(ok, 6, Date.now()), false);
    assert.equal(isRemoteStale(ok, 6, Date.parse(ok.lastRefreshedAt) + 7 * 60 * 60 * 1000), true);
    const failed = withRefreshMeta({ upload: 1 }, false, {}, '超时');
    assert.equal(failed.lastRefreshOk, false);
    assert.equal(failed.lastRefreshError, '超时');
    assert.equal(hasTrafficInfo({ upload: 1 }), true);
});

test('备份里的代理设置不会带上密码', () => {
    const proxy = sanitizeProxyForBackup({
        enabled: true,
        host: '127.0.0.1',
        port: 1080,
        username: 'user',
        password: 'secret-pass'
    });
    assert.equal(Object.prototype.hasOwnProperty.call(proxy, 'password'), false);
    assert.equal(JSON.stringify(proxy).includes('secret-pass'), false);
    const plan = planRestore({
        items: [],
        groups: [],
        templates: [],
        proxy: { enabled: true, host: '10.0.0.1', port: 1080, username: 'u', password: 'secret-pass' }
    }, 'overwrite');
    assert.equal(plan.includeProxy, true);
    assert.equal(plan.proxy.host, '10.0.0.1');
    assert.equal(JSON.stringify(plan).includes('secret-pass'), false);
});
