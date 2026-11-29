export function asNumber(value) {
    if (value == null || value === '') return 0;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function readTrafficInfo(info) {
    const source = info && typeof info === 'object' && !Array.isArray(info) ? info : {};
    return {
        upload: asNumber(source.upload),
        download: asNumber(source.download),
        total: asNumber(source.total),
        expire: asNumber(source.expire),
        lastRefreshedAt: source.lastRefreshedAt || source.updatedAt || '',
        lastRefreshOk: source.lastRefreshOk !== false,
        lastRefreshError: source.lastRefreshError ? String(source.lastRefreshError) : ''
    };
}

export function hasTrafficInfo(info) {
    const current = readTrafficInfo(info);
    return current.upload > 0 || current.download > 0 || current.total > 0 || current.expire > 0;
}

export function mergeTrafficInfos(infos) {
    const list = (Array.isArray(infos) ? infos : []).map(readTrafficInfo).filter(hasTrafficInfo);
    if (!list.length) return null;
    const expireValues = list.map(item => item.expire).filter(value => value > 0);
    return {
        upload: list.reduce((sum, item) => sum + item.upload, 0),
        download: list.reduce((sum, item) => sum + item.download, 0),
        total: list.reduce((sum, item) => sum + item.total, 0),
        expire: expireValues.length ? Math.min(...expireValues) : 0
    };
}

export function formatBytes(bytes) {
    const value = asNumber(bytes);
    if (!value) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit += 1;
    }
    const digits = size >= 100 || unit === 0 ? 0 : size >= 10 ? 1 : 2;
    return `${size.toFixed(digits)} ${units[unit]}`;
}

export const TRAFFIC_EXPIRE_SOON_MS = 7 * 24 * 60 * 60 * 1000;
export const TRAFFIC_NEARLY_USED_RATIO = 0.9;

export function expireTimestamp(expire) {
    const ts = asNumber(expire);
    if (!ts) return 0;
    return ts > 1e12 ? ts : ts * 1000;
}

export function formatExpire(expire, now = Date.now()) {
    const ms = expireTimestamp(expire);
    if (!ms) return '';
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const label = `${y}-${m}-${d}`;
    if (ms < now) return `${label} 已过期`;
    if (ms - now <= TRAFFIC_EXPIRE_SOON_MS) return `${label} 即将到期`;
    return `到期 ${label}`;
}

export function trafficAlert(info, now = Date.now()) {
    if (!hasTrafficInfo(info)) {
        return { level: '', expireStatus: '', usageStatus: '' };
    }
    const current = readTrafficInfo(info);
    const used = current.upload + current.download;
    const total = current.total;
    const ratio = total > 0 ? used / total : 0;
    const ms = expireTimestamp(current.expire);
    let expireStatus = '';
    if (ms) {
        if (ms < now) expireStatus = 'expired';
        else if (ms - now <= TRAFFIC_EXPIRE_SOON_MS) expireStatus = 'soon';
    }
    let usageStatus = '';
    if (total > 0 && used >= total) usageStatus = 'exhausted';
    else if (total > 0 && ratio >= TRAFFIC_NEARLY_USED_RATIO) usageStatus = 'nearly';
    let level = '';
    if (expireStatus === 'expired' || usageStatus === 'exhausted') level = 'danger';
    else if (expireStatus === 'soon' || usageStatus === 'nearly') level = 'warning';
    return { level, expireStatus, usageStatus };
}

export function trafficBadgeClass(info, now = Date.now()) {
    const level = trafficAlert(info, now).level;
    if (level === 'danger') return 'badge-error';
    if (level === 'warning') return 'badge-warning';
    return 'badge-ghost';
}

export function trafficSummary(info, now = Date.now()) {
    if (!hasTrafficInfo(info)) return '';
    const current = readTrafficInfo(info);
    const used = current.upload + current.download;
    const usedText = formatBytes(used);
    const totalText = current.total ? formatBytes(current.total) : '';
    const usage = trafficAlert(info, now).usageStatus;
    let usageText = totalText ? `${usedText} / ${totalText}` : `已用 ${usedText}`;
    if (usage === 'exhausted') usageText += ' 流量已用尽';
    else if (usage === 'nearly') usageText += ' 流量将尽';
    const parts = [usageText];
    const expireText = formatExpire(current.expire, now);
    if (expireText) parts.push(expireText);
    return parts.join(' · ');
}

export function toUserinfoHeader(info) {
    const current = info && typeof info === 'object' ? info : readTrafficInfo(info);
    if (!hasTrafficInfo(current)) return '';
    const parts = [
        `upload=${asNumber(current.upload)}`,
        `download=${asNumber(current.download)}`,
        `total=${asNumber(current.total)}`
    ];
    if (asNumber(current.expire) > 0) parts.push(`expire=${asNumber(current.expire)}`);
    return parts.join('; ');
}

export function withRefreshMeta(info, ok, extra = {}, error = '') {
    const base = info && typeof info === 'object' ? { ...info } : {};
    const now = new Date().toISOString();
    return {
        ...base,
        ...(extra && typeof extra === 'object' ? extra : {}),
        lastRefreshedAt: now,
        lastRefreshOk: ok === true,
        lastRefreshError: ok ? '' : String(error || '刷新失败').slice(0, 160)
    };
}

export function isRemoteStale(info, hours = 6, now = Date.now()) {
    const windowMs = Number(hours);
    if (!Number.isFinite(windowMs) || windowMs <= 0) return false;
    const stamp = String(readTrafficInfo(info).lastRefreshedAt || '').trim();
    if (!stamp) return true;
    const then = Date.parse(stamp);
    if (!Number.isFinite(then)) return true;
    return (now - then) >= windowMs * 60 * 60 * 1000;
}
