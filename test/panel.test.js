import assert from 'node:assert/strict';
import test from 'node:test';
import { canSwapVisible, defaultClashTemplate, draftGroupFromResources, EMPTY_GROUP_NO_RESOURCES, EMPTY_GROUP_ZERO_NODES, failureText, formatSqliteUtc, groupCountLabel, groupNeedsAttention, groupsUsingResource, importPreviewState, issueMessage, joinSubscriptionText, mergeSavedResources, moveItem, nextResourceView, patchNodeCount, previewIssuesText, resourceDeleteConfirmText, resourceNeedsAttention, resourceNodeCount, resourceUsageLabel, resourceUsageTitle, sameId, subscriptionLinks, subscriptionUrl, swapVisibleNeighbors, uniqueGroupName } from '../src/utils/panel.js';

test('失败响应优先用服务端错误，否则带上 HTTP 状态', () => {
    assert.equal(failureText({ success: false, error: '拉取失败' }, 502), '拉取失败');
    assert.equal(failureText({}, 502), '请求失败（HTTP 502）');
    assert.equal(failureText(null, 0, '导入失败'), '导入失败');
});

test('Clash 按钮链接钉死 format=clash，自动识别才用不带参数的地址', () => {
    const links = subscriptionLinks('https://biaosub.pages.dev/', 'abc');
    assert.equal(links.clash, 'https://biaosub.pages.dev/api/g/abc?format=clash');
    assert.equal(links.auto, 'https://biaosub.pages.dev/api/g/abc');
    assert.equal(links.base64, 'https://biaosub.pages.dev/api/g/abc?format=base64');
    assert.equal(links.singbox, 'https://biaosub.pages.dev/api/g/abc?format=singbox');
    assert.equal(links.list, 'https://biaosub.pages.dev/api/g/abc?format=list');
    assert.equal(subscriptionUrl(links, 'clash'), links.clash);
    assert.equal(subscriptionUrl(links, 'auto'), links.auto);
    assert.equal(subscriptionUrl(links, 'base64'), links.base64);
    assert.equal(subscriptionUrl(links, 'singbox'), links.singbox);
    assert.equal(subscriptionUrl(links, 'list'), links.list);
    assert.equal(subscriptionUrl(links, undefined), links.clash);
});

test('SQLite 无时区的 UTC 时间会按本地时区显示', () => {
    const label = formatSqliteUtc('2026-11-29 08:15:00');
    const expected = formatSqliteUtc('2026-11-29T08:15:00Z');
    assert.equal(label, expected);
    assert.match(label, /2026-11-29 \d{2}:\d{2}/);
    assert.equal(formatSqliteUtc(''), '');
});

test('拖拽按索引重排，越界时保持原顺序', () => {
    assert.deepEqual(moveItem([{ id: 1 }, { id: 2 }, { id: 3 }], 0, 2).map(item => item.id), [2, 3, 1]);
    assert.deepEqual(moveItem([{ id: 1 }, { id: 2 }], 5, 0).map(item => item.id), [1, 2]);
});

test('添加成功后，列表刷新没带上新行时仍把它补回来', () => {
    const current = [{ id: 2, name: '旧的', type: 'node', sort_order: 0 }];
    const saved = [{ id: 9, name: '新的', type: 'node', sort_order: 0, info: { nodeCount: 1 } }];
    const merged = mergeSavedResources([], saved);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].name, '新的');
    const withOld = mergeSavedResources(current, saved);
    assert.deepEqual(withOld.map(item => item.id), [9, 2]);
    const fresh = mergeSavedResources([{ id: 9, name: '新的', type: 'node', sort_order: 0 }, current[0]], saved);
    assert.deepEqual(fresh.map(item => item.id), [9, 2]);
    assert.equal(fresh[0].info.nodeCount, 1);
});

test('保存后立刻改资源上的节点数', () => {
    const resources = [{ id: '4', info: '{"nodeCount":2}' }];
    assert.equal(patchNodeCount(resources, 4, 1), true);
    assert.equal(resources[0].info.nodeCount, 1);
});

test('importPreviewState 汇总全部节点名和协议，不再截取预览详情', () => {
    const many = importPreviewState([
        { name: 'a', type: 'ss' },
        { name: 'b', type: 'ss' },
        { name: 'c', protocol: 'vmess' },
        { name: 'd', type: 'trojan' }
    ], '没有识别出节点');
    assert.equal(many.count, 4);
    assert.deepEqual(many.all.map(item => item.name), ['a', 'b', 'c', 'd']);
    assert.deepEqual(many.types, { ss: 2, vmess: 1, trojan: 1 });
    assert.equal(many.error, '');
    const empty = importPreviewState([], '内容为空');
    assert.equal(empty.count, 0);
    assert.equal(empty.error, '内容为空');
});

test('追加文本接在原有节点内容后面，空段会被丢掉', () => {
    assert.equal(joinSubscriptionText('ss://a#旧', '', 'ss://b#新'), 'ss://a#旧\nss://b#新');
    assert.equal(joinSubscriptionText('  ', ''), '');
});

test('resourceNodeCount 读取资源上的节点数', () => {
    assert.equal(resourceNodeCount({ info: { nodeCount: 3 } }), 3);
    assert.equal(resourceNodeCount({ info: { nodeCount: '0' } }), 0);
    assert.equal(resourceNodeCount({}), 0);
});

test('nextResourceView 在新资源会被筛选或搜索挡住时自动放开', () => {
    const saved = [{ id: 8, name: '机场A', type: 'remote' }];
    assert.deepEqual(nextResourceView('node', '', saved), { filter: 'remote', query: '' });
    assert.deepEqual(nextResourceView('remote', '机场', saved), { filter: 'remote', query: '机场' });
    assert.deepEqual(nextResourceView('all', '家里', saved), { filter: 'all', query: '' });
    const mixed = [{ id: 1, name: '自建', type: 'node' }, { id: 2, name: '一组', type: 'group' }];
    assert.deepEqual(nextResourceView('remote', '', mixed), { filter: 'all', query: '' });
});

test('筛选后上移下移只与可见项对调，隐藏项保持原位', () => {
    const list = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    const visible = [1, 3, 4];
    assert.equal(canSwapVisible(visible, 3, -1), true);
    assert.equal(canSwapVisible(visible, 1, -1), false);
    assert.equal(canSwapVisible(visible, 4, 1), false);
    assert.deepEqual(swapVisibleNeighbors(list, visible, 3, -1).map(item => item.id), [3, 2, 1, 4]);
    assert.deepEqual(swapVisibleNeighbors(list, visible, 3, 1).map(item => item.id), [1, 2, 4, 3]);
    assert.deepEqual(swapVisibleNeighbors(list, visible, 1, -1).map(item => item.id), [1, 2, 3, 4]);
});


test('流量将尽、已过期或刷新失败的资源需要关注', () => {
    const now = 1_700_000_000_000;
    const week = 7 * 24 * 3600 * 1000;
    assert.equal(resourceNeedsAttention({ info: { lastRefreshOk: false, lastRefreshedAt: '2026-01-01' } }, now), true);
    assert.equal(resourceNeedsAttention({ info: { total: 100, upload: 0, download: 95 } }, now), true);
    assert.equal(resourceNeedsAttention({ info: { expire: Math.floor((now - 1000) / 1000) } }, now), true);
    assert.equal(resourceNeedsAttention({ info: { expire: Math.floor((now + week - 1000) / 1000) } }, now), true);
    assert.equal(resourceNeedsAttention({ info: { total: 100, upload: 0, download: 10, expire: Math.floor((now + 30 * 24 * 3600 * 1000) / 1000) } }, now), false);
    const resources = [
        { id: 1, info: { lastRefreshOk: false } },
        { id: 2, info: { total: 100, upload: 0, download: 1 } }
    ];
    assert.equal(groupNeedsAttention({ config: [{ subId: 1 }] }, resources, now), true);
    assert.equal(groupNeedsAttention({ config: [{ subId: 2 }] }, resources, now), false);
    assert.equal(groupNeedsAttention({ config: [{ subId: 9 }] }, resources, now), false);
});

test('保存后若资源不再需要关注，会离开关注筛选', () => {
    const now = 1_700_000_000_000;
    const healthy = [{ id: 1, name: '机场A', type: 'remote', info: { total: 100, upload: 0, download: 1 } }];
    assert.deepEqual(nextResourceView('attention', '', healthy, now), { filter: 'remote', query: '' });
    const tired = [{ id: 1, name: '机场A', type: 'remote', info: { lastRefreshOk: false } }];
    assert.deepEqual(nextResourceView('attention', '机场', tired, now), { filter: 'attention', query: '机场' });
});

test('能找出资源被哪些聚合组使用，删除确认会列出名称', () => {
    const groups = [
        { id: 1, name: '家用', config: [{ subId: 8 }, { subId: 9 }] },
        { id: 2, name: '备用', config: [{ subId: 8 }] },
        { id: 3, name: '空组', config: [] }
    ];
    assert.deepEqual(groupsUsingResource(8, groups).map(item => item.name), ['家用', '备用']);
    assert.equal(resourceUsageLabel(8, groups), '用于 2 个聚合组');
    assert.equal(resourceUsageTitle(8, groups), '家用、备用');
    assert.equal(resourceUsageLabel(9, groups), '用于「家用」');
    assert.equal(resourceUsageLabel(99, groups), '');
    assert.equal(resourceDeleteConfirmText(8, groups), '确定删除这个资源？会从「家用」、「备用」中同时移除。');
    assert.equal(resourceDeleteConfirmText(99, groups), '确定删除这个资源？没有聚合组正在使用它。');
    assert.equal(resourceDeleteConfirmText([8, 9], groups), '确定删除选中的 2 个资源？会从「家用」、「备用」中同时移除。');
    assert.equal(resourceDeleteConfirmText([4, 5], groups), '确定删除选中的 2 个资源？没有聚合组正在使用它们。');
    const many = [1, 2, 3, 4].map(id => ({ id, name: `组${id}`, config: [{ subId: 8 }] }));
    assert.match(resourceDeleteConfirmText(8, many), /等 4 个聚合组/);
});

test('聚合组卡片优先展示已缓存的处理后节点数', () => {
    assert.equal(groupCountLabel({ config: [{ subId: 1 }, { subId: 2 }] }), '2个资源');
    assert.equal(groupCountLabel({ config: [{ subId: 1 }, { subId: 2 }], output_node_count: 12 }), '12个节点 · 2个资源');
    assert.equal(groupCountLabel({ config: [], output_node_count: 0 }), '0个节点');
    assert.equal(groupCountLabel({ clash_config: { mode: 'raw' } }), '托管 YAML');
    assert.equal(groupCountLabel({ clash_config: { mode: 'raw' }, output_node_count: 3 }), '托管 YAML · 3个节点');
});


test('编号比较不区分数字和字符串，空值不相等', () => {
    assert.equal(sameId(1, '1'), true);
    assert.equal(sameId(1, 1), true);
    assert.equal(sameId('8', 9), false);
    assert.equal(sameId(null, 0), false);
    assert.equal(sameId('', ''), false);
});

test('用已有资源预填聚合组时使用默认模板，并避开重名', () => {
    assert.equal(uniqueGroupName('家用', [{ name: '家用' }, { name: '家用 2' }]), '家用 3');
    assert.equal(uniqueGroupName('  ', []), '未命名聚合');
    const one = draftGroupFromResources([{ id: 8, name: '机场A' }], [{ name: '机场A' }]);
    assert.equal(one.name, '机场A 2');
    assert.deepEqual(one.config, [{ subId: 8, name: '机场A' }]);
    assert.equal(one.clash_config.mode, 'generate');
    assert.equal(one.clash_config.groups[0].name, 'Proxy');
    assert.equal(one.clash_config.groups[0].useAllProxies, true);
    const many = draftGroupFromResources([
        { id: 1, name: '甲' },
        { id: '2', name: '乙' }
    ], []);
    assert.equal(many.name, '我的订阅');
    assert.equal(many.config.length, 2);
    const template = defaultClashTemplate();
    assert.match(template.header, /mixed-port/);
    assert.match(template.rules, /MATCH/);
    assert.match(EMPTY_GROUP_NO_RESOURCES, /还没有勾选资源/);
    assert.match(EMPTY_GROUP_ZERO_NODES, /将没有节点/);
});


test('预览错误会取出 message，而不是把对象直接显示出来', () => {
    assert.equal(issueMessage({ message: '香港节点 无法导出' }), '香港节点 无法导出');
    assert.equal(issueMessage('正则无效'), '正则无效');
    assert.equal(issueMessage({}), '');
    assert.equal(
        previewIssuesText([{ message: '甲 无法导出' }, { message: '乙 无法识别' }]),
        '甲 无法导出；乙 无法识别'
    );
    assert.equal(
        previewIssuesText([{ message: '一' }, { message: '二' }, { message: '三' }, { message: '四' }]),
        '一；二；三（还有 1 条）'
    );
    assert.equal(previewIssuesText([{ nope: true }, null]), '');
});
