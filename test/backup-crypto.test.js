import assert from 'node:assert/strict';
import test from 'node:test';
import { ENCRYPTED_BACKUP_ERROR, isEncryptedBackupPayload, planRestore } from '../functions/_lib/backup.js';
import { decryptBackup, encryptBackup, isEncryptedBackup } from '../src/utils/backup-crypto.js';

test('备份可在本机加密解密，口令错误会失败', async () => {
    const payload = { items: [{ id: 1, name: '机场' }], groups: [], templates: [], proxy: { host: 'example.com' } };
    const envelope = await encryptBackup(payload, 'correct-horse');
    assert.equal(isEncryptedBackup(envelope), true);
    assert.equal(JSON.stringify(envelope).includes('机场'), false);
    assert.equal(JSON.stringify(envelope).includes('example.com'), false);
    const opened = await decryptBackup(envelope, 'correct-horse');
    assert.deepEqual(opened, payload);
    await assert.rejects(decryptBackup(envelope, 'wrong-password'), /口令不对/);
    await assert.rejects(encryptBackup(payload, ''), /请输入加密口令/);
});

test('服务端拒绝尚未解密的加密备份，避免覆盖成空数据', () => {
    const envelope = {
        kind: 'biaosub-backup',
        encrypted: true,
        ciphertext: 'aaaa',
        items: []
    };
    assert.equal(isEncryptedBackupPayload(envelope), true);
    assert.throws(() => planRestore(envelope, 'overwrite'), { message: ENCRYPTED_BACKUP_ERROR });
    assert.equal(isEncryptedBackupPayload({ items: [], groups: [] }), false);
});
