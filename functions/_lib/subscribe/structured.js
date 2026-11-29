import { createNode } from '../core/model.js';
import { clashProxyToNode } from '../clash/convert.js';

const SKIP_TYPES = new Set([
    'selector', 'urltest', 'url-test', 'dns', 'block', 'direct', 'reject',
    'chooserandom', 'loadbalance', 'load-balance', 'fallback', 'relay',
    'urltest-unurltest', 'pass', 'compatible', 'default'
]);

const TYPE_MAP = {
    shadowsocks: 'ss',
    shadowsocksr: 'ssr',
    ss: 'ss',
    ssr: 'ssr',
    vmess: 'vmess',
    vless: 'vless',
    trojan: 'trojan',
    hysteria2: 'hysteria2',
    hy2: 'hysteria2',
    hysteria: 'hysteria',
    tuic: 'tuic',
    anytls: 'anytls',
    wireguard: 'wireguard',
    wg: 'wireguard',
    socks: 'socks',
    socks5: 'socks',
    socks4: 'socks',
    http: 'http',
    https: 'http',
    ssh: 'ssh',
    snell: 'snell',
    shadowtls: 'shadowtls',
    naive: 'naive',
    naiveproxy: 'naive'
};

function textOf(value) {
    if (value == null) return '';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '';
}

function firstPeer(obj) {
    return Array.isArray(obj?.peers) && obj.peers[0] && typeof obj.peers[0] === 'object' ? obj.peers[0] : null;
}

function hostOf(value) {
    if (Array.isArray(value)) return textOf(value[0]);
    if (value && typeof value === 'object') return textOf(value.Host || value.host);
    return textOf(value);
}

function looksLikeSingbox(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    if (obj.protocol && (obj.settings || obj.streamSettings)) return false;
    const type = String(obj.type || '').toLowerCase();
    if (!type || SKIP_TYPES.has(type)) return false;
    return Boolean(obj.server || obj.server_port || obj.tag || obj.peers || obj.private_key);
}

function looksLikeXray(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    return Boolean(obj.protocol && (obj.settings || obj.streamSettings));
}

function applyTls(node, tls) {
    if (!tls || typeof tls !== 'object' || tls.enabled === false) return;
    node.tls = true;
    if (tls.server_name) node.sni = textOf(tls.server_name);
    if (tls.insecure === true) node.skipCertVerify = true;
    if (tls.alpn) node.alpn = (Array.isArray(tls.alpn) ? tls.alpn : [tls.alpn]).map(textOf).filter(Boolean);
    if (tls.utls?.fingerprint) node.fingerprint = textOf(tls.utls.fingerprint);
    else if (tls.fingerprint) node.fingerprint = textOf(tls.fingerprint);
    const reality = tls.reality;
    if (reality && (reality.enabled || reality.public_key)) {
        node.security = 'reality';
        node.reality = {
            publicKey: textOf(reality.public_key),
            shortId: textOf(reality.short_id),
            spiderX: textOf(reality.spider_x)
        };
    } else {
        node.security = 'tls';
    }
}

function applyTransport(node, transport) {
    if (!transport || typeof transport !== 'object') return;
    const kind = String(transport.type || '').toLowerCase();
    if (!kind) return;
    if (kind === 'ws') {
        node.network = 'ws';
        node.ws = { path: textOf(transport.path) || '/', host: hostOf(transport.headers) || textOf(transport.host) };
    } else if (kind === 'grpc') {
        node.network = 'grpc';
        node.grpc = { serviceName: textOf(transport.service_name) };
    } else if (kind === 'httpupgrade') {
        node.network = 'httpupgrade';
        node.httpupgrade = { path: textOf(transport.path) || '/', host: textOf(transport.host) || hostOf(transport.headers) };
    } else if (kind === 'http' || kind === 'h2') {
        node.network = kind === 'h2' ? 'h2' : 'http';
        node.http = {
            path: textOf(transport.path) || '/',
            host: hostOf(transport.host) || hostOf(transport.headers),
            method: textOf(transport.method) || 'GET'
        };
    }
}

export function singboxToNode(obj) {
    if (!looksLikeSingbox(obj)) throw new Error('不是 sing-box 出站或端点');
    const rawType = String(obj.type || '').toLowerCase();
    const type = TYPE_MAP[rawType] || rawType;
    if (SKIP_TYPES.has(type) || !type) throw new Error('不是可用的出站类型');
    const peer = firstPeer(obj);
    const server = textOf(obj.server) || textOf(peer?.address) || textOf(peer?.server);
    const port = obj.server_port ?? obj.port ?? peer?.port;
    const name = textOf(obj.tag) || textOf(obj.name);
    const base = { name, type, server, port };
    let node;
    if (type === 'ss') {
        node = createNode({ ...base, type: 'ss', cipher: textOf(obj.method || obj.cipher), password: textOf(obj.password) });
        const plugin = textOf(obj.plugin);
        if (plugin) node.plugin = plugin === 'obfs-local' ? 'obfs' : plugin;
        if (obj.plugin_opts) node.pluginOpts = typeof obj.plugin_opts === 'object' ? obj.plugin_opts : { raw: textOf(obj.plugin_opts) };
    } else if (type === 'ssr') {
        node = createNode({
            ...base,
            type: 'ssr',
            cipher: textOf(obj.method || obj.cipher),
            password: textOf(obj.password),
            protocol: textOf(obj.protocol),
            protocolParam: textOf(obj.protocol_param),
            obfs: textOf(obj.obfs),
            obfsParam: textOf(obj.obfs_param)
        });
    } else if (type === 'vmess') {
        node = createNode({
            ...base,
            type: 'vmess',
            uuid: textOf(obj.uuid),
            alterId: Number(obj.alter_id || obj.alterId || 0),
            cipher: textOf(obj.security || obj.cipher) || 'auto'
        });
    } else if (type === 'vless') {
        node = createNode({
            ...base,
            type: 'vless',
            uuid: textOf(obj.uuid),
            encryption: textOf(obj.encryption) || 'none',
            flow: textOf(obj.flow)
        });
    } else if (type === 'trojan') {
        node = createNode({ ...base, type: 'trojan', password: textOf(obj.password), tls: true, security: 'tls' });
    } else if (type === 'hysteria2') {
        node = createNode({
            ...base,
            type: 'hysteria2',
            password: textOf(obj.password),
            obfs: textOf(obj.obfs?.type || obj.obfs),
            obfsPassword: textOf(obj.obfs?.password || obj.obfs_password),
            ports: textOf(obj.server_ports || obj.ports),
            tls: true,
            security: 'tls'
        });
    } else if (type === 'hysteria') {
        node = createNode({
            ...base,
            type: 'hysteria',
            auth: textOf(obj.auth_str || obj.auth || obj.password),
            password: textOf(obj.auth_str || obj.password),
            up: textOf(obj.up_mbps || obj.up),
            down: textOf(obj.down_mbps || obj.down),
            tls: true,
            security: 'tls'
        });
    } else if (type === 'tuic') {
        node = createNode({
            ...base,
            type: 'tuic',
            uuid: textOf(obj.uuid),
            password: textOf(obj.password),
            token: textOf(obj.token),
            congestion: textOf(obj.congestion_control),
            udpRelayMode: textOf(obj.udp_relay_mode),
            tls: true,
            security: 'tls'
        });
    } else if (type === 'anytls') {
        node = createNode({ ...base, type: 'anytls', password: textOf(obj.password), tls: true, security: 'tls' });
    } else if (type === 'socks') {
        const version = textOf(obj.version) || (rawType === 'socks4' ? '4' : '5');
        node = createNode({
            ...base,
            type: 'socks',
            version,
            username: textOf(obj.username),
            password: textOf(obj.password)
        });
    } else if (type === 'http') {
        node = createNode({
            ...base,
            type: 'http',
            username: textOf(obj.username),
            password: textOf(obj.password),
            tls: Boolean(obj.tls) || rawType === 'https'
        });
    } else if (type === 'ssh') {
        node = createNode({
            ...base,
            type: 'ssh',
            username: textOf(obj.user || obj.username),
            password: textOf(obj.password),
            privateKey: textOf(obj.private_key),
            hostKey: Array.isArray(obj.host_key) ? textOf(obj.host_key[0]) : textOf(obj.host_key)
        });
    } else if (type === 'snell') {
        node = createNode({
            ...base,
            type: 'snell',
            password: textOf(obj.psk || obj.password),
            version: textOf(obj.version) || '4',
            obfs: textOf(obj.obfs_mode || obj.obfs),
            obfsParam: textOf(obj.obfs_host)
        });
    } else if (type === 'shadowtls') {
        node = createNode({
            ...base,
            type: 'shadowtls',
            password: textOf(obj.password),
            version: textOf(obj.version) || '3',
            tls: true,
            security: 'tls'
        });
    } else if (type === 'naive') {
        node = createNode({
            ...base,
            type: 'naive',
            username: textOf(obj.username),
            password: textOf(obj.password),
            network: obj.quic ? 'quic' : 'tcp',
            tls: true,
            security: 'tls'
        });
    } else if (type === 'wireguard') {
        const addresses = Array.isArray(obj.address) ? obj.address.map(textOf).filter(Boolean).join(',') : textOf(obj.address);
        const reserved = Array.isArray(peer?.reserved) ? peer.reserved.join(',') : textOf(peer?.reserved || obj.reserved);
        node = createNode({
            ...base,
            type: 'wireguard',
            privateKey: textOf(obj.private_key || obj.privateKey),
            publicKey: textOf(peer?.public_key || obj.public_key || obj.publicKey),
            presharedKey: textOf(peer?.pre_shared_key || obj.pre_shared_key || obj.presharedKey),
            address: addresses,
            mtu: obj.mtu || 0,
            reserved
        });
    } else {
        throw new Error(`无法识别的出站类型 ${rawType || type}`);
    }
    applyTls(node, obj.tls);
    applyTransport(node, obj.transport);
    return node;
}

function xrayUser(settings, protocol) {
    const vnext = settings?.vnext?.[0];
    const server = settings?.servers?.[0];
    const user = vnext?.users?.[0] || {};
    return {
        server: textOf(vnext?.address || server?.address),
        port: vnext?.port ?? server?.port,
        uuid: textOf(user.id || server?.id),
        password: textOf(user.password || server?.password || settings?.password),
        alterId: Number(user.alterId || user.alter_id || 0),
        cipher: textOf(user.security || user.method || settings?.method),
        encryption: textOf(user.encryption),
        flow: textOf(user.flow),
        username: textOf(user.user || user.username || server?.user)
    };
}

function applyXrayStream(node, stream) {
    if (!stream || typeof stream !== 'object') return;
    const network = String(stream.network || node.network || 'tcp').toLowerCase();
    if (network === 'ws') {
        node.network = 'ws';
        const ws = stream.wsSettings || {};
        node.ws = { path: textOf(ws.path) || '/', host: hostOf(ws.headers) };
    } else if (network === 'grpc') {
        node.network = 'grpc';
        node.grpc = { serviceName: textOf(stream.grpcSettings?.serviceName) };
    } else if (network === 'httpupgrade') {
        node.network = 'httpupgrade';
        const httpupgrade = stream.httpupgradeSettings || {};
        node.httpupgrade = { path: textOf(httpupgrade.path) || '/', host: textOf(httpupgrade.host) };
    } else if (network === 'xhttp') {
        node.network = 'xhttp';
        const xhttp = stream.xhttpSettings || {};
        node.xhttp = {
            path: textOf(xhttp.path) || '/',
            host: textOf(xhttp.host),
            mode: textOf(xhttp.mode) || 'auto',
            extra: xhttp.extra || null
        };
    } else if (network === 'kcp') {
        node.network = 'kcp';
        const kcp = stream.kcpSettings || {};
        node.kcp = { headerType: textOf(kcp.header?.type) || 'none', seed: textOf(kcp.seed) };
    } else if (network === 'hysteria') {
        node.network = 'hysteria';
    } else if (network === 'http' || network === 'h2') {
        node.network = network === 'h2' ? 'h2' : 'http';
        const http = stream.httpSettings || {};
        node.http = { path: textOf(http.path) || '/', host: hostOf(http.host) };
    }
    const security = String(stream.security || '').toLowerCase();
    if (security === 'tls') {
        const tls = stream.tlsSettings || {};
        node.tls = true;
        node.security = 'tls';
        if (tls.serverName) node.sni = textOf(tls.serverName);
        if (tls.allowInsecure === true) node.skipCertVerify = true;
        if (tls.fingerprint) node.fingerprint = textOf(tls.fingerprint);
        if (tls.alpn) node.alpn = (Array.isArray(tls.alpn) ? tls.alpn : [tls.alpn]).map(textOf).filter(Boolean);
    } else if (security === 'reality') {
        const reality = stream.realitySettings || {};
        node.tls = true;
        node.security = 'reality';
        node.sni = textOf(reality.serverName);
        node.fingerprint = textOf(reality.fingerprint);
        node.reality = {
            publicKey: textOf(reality.publicKey),
            shortId: textOf(reality.shortId),
            spiderX: textOf(reality.spiderX)
        };
    }
}

export function xrayToNode(obj) {
    if (!looksLikeXray(obj)) throw new Error('不是 Xray 出站');
    const protocol = String(obj.protocol || '').toLowerCase();
    const type = TYPE_MAP[protocol] || protocol;
    const extracted = xrayUser(obj.settings || {}, protocol);
    const name = textOf(obj.tag) || textOf(obj.name);
    const base = { name, type, server: extracted.server, port: extracted.port };
    let node;
    if (type === 'vmess') {
        node = createNode({ ...base, type: 'vmess', uuid: extracted.uuid, alterId: extracted.alterId, cipher: extracted.cipher || 'auto' });
    } else if (type === 'vless') {
        node = createNode({
            ...base,
            type: 'vless',
            uuid: extracted.uuid,
            encryption: extracted.encryption || 'none',
            flow: extracted.flow
        });
    } else if (type === 'trojan') {
        node = createNode({ ...base, type: 'trojan', password: extracted.password, tls: true, security: 'tls' });
    } else if (type === 'ss') {
        node = createNode({ ...base, type: 'ss', cipher: extracted.cipher, password: extracted.password });
    } else if (type === 'socks') {
        node = createNode({ ...base, type: 'socks', username: extracted.username, password: extracted.password, version: '5' });
    } else if (type === 'http') {
        node = createNode({ ...base, type: 'http', username: extracted.username, password: extracted.password });
    } else {
        throw new Error(`无法识别的 Xray 协议 ${protocol}`);
    }
    applyXrayStream(node, obj.streamSettings);
    return node;
}

function convertOne(item) {
    if (looksLikeXray(item)) return { node: xrayToNode(item), format: 'xray' };
    if (looksLikeSingbox(item)) return { node: singboxToNode(item), format: 'singbox' };
    const clash = clashProxyToNode(item);
    if (clash) return { node: clash, format: 'clash' };
    return null;
}

function collect(items, format) {
    const nodes = [];
    const errors = [];
    (items || []).forEach((item, index) => {
        const label = item?.tag || item?.name || item?.protocol || `第 ${index + 1} 个`;
        try {
            const converted = convertOne(item);
            if (converted?.node) nodes.push(converted.node);
        } catch (error) {
            const message = String(error?.message || '').trim();
            errors.push({ message: message && message.length <= 160 ? `${label}：${message}` : `${label} 无法识别` });
        }
    });
    return { nodes, errors, format: format || (nodes.length ? 'json' : 'unknown'), notStructured: false };
}

export function parseStructuredDoc(doc) {
    if (Array.isArray(doc)) {
        const items = doc.filter(item => item && typeof item === 'object' && !Array.isArray(item));
        if (!items.length || !items.some(item => item.type || item.protocol || item.tag || item.name || item.server)) {
            return { nodes: [], errors: [], notStructured: true };
        }
        return collect(items, 'json');
    }
    if (!doc || typeof doc !== 'object') return { nodes: [], errors: [], notStructured: true };
    const bundled = [];
    if (Array.isArray(doc.outbounds)) bundled.push(...doc.outbounds);
    if (Array.isArray(doc.endpoints)) bundled.push(...doc.endpoints);
    if (bundled.length) {
        const items = bundled.filter(item => item && typeof item === 'object' && !SKIP_TYPES.has(String(item.type || '').toLowerCase()));
        return collect(items, 'singbox');
    }
    if (Array.isArray(doc.proxies) || Array.isArray(doc.Proxies) || Array.isArray(doc.Proxy)) {
        return { nodes: [], errors: [], notStructured: true };
    }
    if (looksLikeXray(doc) || looksLikeSingbox(doc)) return collect([doc], looksLikeXray(doc) ? 'xray' : 'singbox');
    return { nodes: [], errors: [], notStructured: true };
}

export function parseStructured(text) {
    const raw = String(text || '').trim();
    if (!(raw.startsWith('{') || raw.startsWith('['))) return { nodes: [], errors: [], notStructured: true };
    let doc;
    try {
        doc = JSON.parse(raw);
    } catch {
        return { nodes: [], errors: [], notStructured: true };
    }
    return parseStructuredDoc(doc);
}
