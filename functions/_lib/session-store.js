export const SESSION_VERSION_KEY = 'session_version';

export async function loadSessionVersion(db) {
    if (!db) return 1;
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(SESSION_VERSION_KEY).first();
    const value = Number(row?.value);
    return Number.isInteger(value) && value >= 1 ? value : 1;
}

export async function bumpSessionVersion(db) {
    const current = await loadSessionVersion(db);
    const next = current + 1;
    await db.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).bind(SESSION_VERSION_KEY, String(next)).run();
    return next;
}
