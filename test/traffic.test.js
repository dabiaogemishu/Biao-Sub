import assert from 'node:assert/strict';
import test from 'node:test';
import {
    formatBytes,
    formatExpire,
    hasTrafficInfo,
    isRemoteStale,
    mergeTrafficInfos,
    toUserinfoHeader,
    trafficAlert,
    trafficBadgeClass,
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

test('流量将尽和到期提醒会进入文案，并给出警示级别', () => {
    const now = Date.UTC(2026, 10, 29, 8, 0, 0);
    const soon = Math.floor((now + 3 * 24 * 60 * 60 * 1000) / 1000);
    const later = Math.floor((now + 30 * 24 * 60 * 60 * 1000) / 1000);
    const expired = Math.floor((now - 24 * 60 * 60 * 1000) / 1000);

    const nearly = { upload: 8, download: 1, total: 10, expire: later };
    assert.match(trafficSummary(nearly, now), /流量将尽/);
    assert.equal(trafficAlert(nearly, now).level, 'warning');
    assert.equal(trafficAlert(nearly, now).usageStatus, 'nearly');
    assert.equal(trafficBadgeClass(nearly, now), 'badge-warning');

    const full = { upload: 6, download: 4, total: 10, expire: later };
    assert.match(trafficSummary(full, now), /流量已用尽/);
    assert.doesNotMatch(trafficSummary(full, now), /流量将尽/);
    assert.equal(trafficAlert(full, now).level, 'danger');
    assert.equal(trafficBadgeClass(full, now), 'badge-error');

    const expiring = { upload: 1, download: 1, total: 100, expire: soon };
    assert.match(trafficSummary(expiring, now), /即将到期/);
    assert.equal(trafficAlert(expiring, now).expireStatus, 'soon');
    assert.equal(trafficAlert(expiring, now).level, 'warning');
    assert.equal(formatExpire(soon, now).includes('即将到期'), true);

    const gone = { upload: 1, download: 1, total: 100, expire: expired };
    assert.match(trafficSummary(gone, now), /已过期/);
    assert.equal(trafficAlert(gone, now).level, 'danger');
    assert.equal(trafficBadgeClass(gone, now), 'badge-error');

    const ok = { upload: 1, download: 1, total: 100, expire: later };
    assert.equal(trafficAlert(ok, now).level, '');
    assert.equal(trafficBadgeClass(ok, now), 'badge-ghost');
    assert.match(trafficSummary(ok, now), /到期 2026-12-29/);
    assert.doesNotMatch(trafficSummary(ok, now), /流量将尽|已过期|即将到期/);
});

