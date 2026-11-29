export const ENCRYPTED_BACKUP_KIND = 'biaosub-backup'
export const BACKUP_KDF_ITERATIONS = 210000

function bytesToBase64(bytes) {
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    let binary = ''
    for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i])
    return btoa(binary)
}

function base64ToBytes(text) {
    const binary = atob(String(text || ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
}

export function isEncryptedBackup(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false
    return data.encrypted === true && data.kind === ENCRYPTED_BACKUP_KIND && Boolean(data.ciphertext)
}

async function deriveKey(password, salt, iterations) {
    const material = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(String(password)),
        'PBKDF2',
        false,
        ['deriveKey']
    )
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    )
}

export async function encryptBackup(payload, password) {
    const secret = String(password || '')
    if (!secret) throw new Error('请输入加密口令')
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const key = await deriveKey(secret, salt, BACKUP_KDF_ITERATIONS)
    const plaintext = new TextEncoder().encode(JSON.stringify(payload ?? {}))
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
    return {
        kind: ENCRYPTED_BACKUP_KIND,
        version: 1,
        encrypted: true,
        alg: 'AES-GCM',
        kdf: 'PBKDF2-SHA-256',
        iter: BACKUP_KDF_ITERATIONS,
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        ciphertext: bytesToBase64(cipher)
    }
}

export async function decryptBackup(envelope, password) {
    if (!isEncryptedBackup(envelope)) return envelope
    const secret = String(password || '')
    if (!secret) throw new Error('这是加密备份，请输入导出时的口令')
    const iterations = Number(envelope.iter)
    const iter = Number.isInteger(iterations) && iterations >= 10000 && iterations <= 5_000_000
        ? iterations
        : BACKUP_KDF_ITERATIONS
    try {
        const key = await deriveKey(secret, base64ToBytes(envelope.salt), iter)
        const iv = base64ToBytes(envelope.iv)
        const data = base64ToBytes(envelope.ciphertext)
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
        const parsed = JSON.parse(new TextDecoder().decode(plain))
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad')
        if (isEncryptedBackup(parsed)) throw new Error('bad')
        return parsed
    } catch {
        throw new Error('口令不对，或文件已损坏')
    }
}
