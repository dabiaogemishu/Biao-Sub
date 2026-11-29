import assert from 'node:assert/strict';
import test from 'node:test';
import { parseUri } from '../functions/_lib/uri/index.js';
import { nodeViews } from '../functions/_lib/preview/view.js';
import { parseSubscription } from '../functions/_lib/subscribe/parse.js';
import { resolveFormat, renderClash, profileTitleValue } from '../functions/_lib/output/build.js';

const UUID = 'b831381d-6324-4d53-ad4f-8cda48b30811';

function vless(name = '测试节点') {
    return parseUri(`vless://${UUID}@1.2.3.4:443?encryption=none&security=tls&type=ws&sni=example.com&host=example.com&path=%2Fpath#${encodeURIComponent(name)}`);
}

test('单条 Clash YAML 和预览里的 YAML 可以再导入', () => {
    const yaml = `name: 单条
type: ss
server: example.com
port: 8388
cipher: aes-256-gcm
password: secret
`;
    const parsed = parseSubscription(yaml);
    assert.equal(parsed.format, 'clash');
    assert.equal(parsed.nodes.length, 1, parsed.errors.map(item => item.message).join(';'));
    assert.equal(parsed.nodes[0].type, 'ss');
    assert.equal(parsed.nodes[0].server, 'example.com');
    assert.equal(parsed.nodes[0].port, 8388);
    assert.equal(parsed.nodes[0].cipher, 'aes-256-gcm');

    const views = nodeViews(vless());
    const again = parseSubscription(views.yaml);
    assert.equal(again.nodes.length, 1, again.errors.map(item => item.message).join(';'));
    assert.equal(again.nodes[0].type, 'vless');
    assert.equal(again.nodes[0].server, '1.2.3.4');
    assert.equal(again.nodes[0].network, 'ws');
    assert.equal(again.nodes[0].sni, 'example.com');
});

test('sing-box 出站 JSON 和出站数组可以导入', () => {
    const views = nodeViews(vless('箱子'));
    const single = parseSubscription(views.json);
    assert.equal(single.format, 'singbox');
    assert.equal(single.nodes.length, 1, single.errors.map(item => item.message).join(';'));
    assert.equal(single.nodes[0].name, '箱子');
    assert.equal(single.nodes[0].type, 'vless');
    assert.equal(single.nodes[0].server, '1.2.3.4');
    assert.equal(single.nodes[0].port, 443);
    assert.equal(single.nodes[0].network, 'ws');

    const bundled = {
        outbounds: [JSON.parse(views.json), { type: 'selector', tag: 'proxy', outbounds: ['箱子'] }]
    };
    const parsed = parseSubscription(JSON.stringify(bundled, null, 2));
    assert.equal(parsed.format, 'singbox');
    assert.equal(parsed.nodes.length, 1);
    assert.equal(parsed.nodes[0].name, '箱子');
});

test('Xray 出站 JSON 可以导入', () => {
    const node = parseUri(`vless://${UUID}@8.8.8.8:443?encryption=none&security=tls&type=xhttp&path=%2Fx&sni=x.example#XHTTP`);
    const views = nodeViews(node);
    assert.match(views.jsonLabel, /Xray/);
    const parsed = parseSubscription(views.json);
    assert.equal(parsed.format, 'xray');
    assert.equal(parsed.nodes.length, 1, parsed.errors.map(item => item.message).join(';'));
    assert.equal(parsed.nodes[0].type, 'vless');
    assert.equal(parsed.nodes[0].network, 'xhttp');
    assert.equal(parsed.nodes[0].server, '8.8.8.8');
});

test('WireGuard 端点 JSON 可以导入', () => {
    const json = JSON.stringify({
        type: 'wireguard',
        tag: '家园',
        mtu: 1280,
        address: ['10.0.0.2/32'],
        private_key: 'PRIVATEKEY',
        peers: [{ address: '1.1.1.1', port: 51820, public_key: 'PUBLICKEY', reserved: [1, 2, 3] }]
    });
    const parsed = parseSubscription(json);
    assert.equal(parsed.format, 'singbox');
    assert.equal(parsed.nodes.length, 1, parsed.errors.map(item => item.message).join(';'));
    assert.equal(parsed.nodes[0].type, 'wireguard');
    assert.equal(parsed.nodes[0].server, '1.1.1.1');
    assert.equal(parsed.nodes[0].port, 51820);
    assert.equal(parsed.nodes[0].privateKey, 'PRIVATEKEY');
    assert.equal(parsed.nodes[0].publicKey, 'PUBLICKEY');
});

test('没有 format 参数时按 User-Agent 猜测，有参数时以 format 为准', () => {
    assert.equal(resolveFormat(undefined), 'clash');
    assert.equal(resolveFormat('', 'sing-box/1.11'), 'singbox');
    assert.equal(resolveFormat('', 'v2rayN/7.0'), 'base64');
    assert.equal(resolveFormat('clash', 'sing-box/1.11'), 'clash');
    assert.equal(resolveFormat('singbox', 'v2rayN/7.0'), 'singbox');
    assert.match(profileTitleValue('家用'), /^base64:/);
});

test('开启按地区分组时会生成地区策略组，默认不影响原配置', () => {
    const hongkong = vless('香港 1');
    const japan = parseUri(`vless://${UUID}@2.2.2.2:443?encryption=none&security=tls&type=tcp#${encodeURIComponent('日本 1')}`);
    const plain = renderClash([hongkong, japan], { groups: [{ name: 'Proxy', type: 'select', useAllProxies: true }] });
    assert.equal(plain.includes('地区选择'), false);
    const withRegions = renderClash([hongkong, japan], {
        autoRegionGroups: true,
        groups: [{ name: 'Proxy', type: 'select', useAllProxies: true }]
    });
    assert.match(withRegions, /地区选择/);
    assert.match(withRegions, /香港/);
    assert.match(withRegions, /日本/);
});
