import assert from 'node:assert/strict';
import test from 'node:test';
import { writeClipboardText } from '../src/utils/helpers.js';

test('系统剪贴板可用时直接写入，否则用选中文本的方式', async () => {
    const written = [];
    const ok = await writeClipboardText('https://example.pages.dev/api/g/abc?format=clash', {
        clipboard: { writeText: async (value) => { written.push(value); } }
    });
    assert.equal(ok, true);
    assert.deepEqual(written, ['https://example.pages.dev/api/g/abc?format=clash']);

    const calls = [];
    const doc = {
        body: {
            appendChild(el) { this.child = el; },
        },
        createElement() {
            return {
                value: '',
                style: {},
                setAttribute() {},
                select() { calls.push('select'); },
                remove() { calls.push('remove'); }
            };
        }
    };
    doc.body.appendChild = function appendChild(el) { calls.push(`append:${el.value}`); };
    const fallback = await writeClipboardText('plain-url', {
        clipboard: null,
        document: doc,
        execCommand: (name) => { calls.push(name); return true; }
    });
    assert.equal(fallback, true);
    assert.equal(calls.includes('copy'), true);

    const missing = await writeClipboardText('x', { clipboard: null, document: {} });
    assert.equal(missing, false);
});
