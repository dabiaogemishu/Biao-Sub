import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('资源池「做成订阅」已导入 startGroupFromResources', () => {
    const text = readFileSync(join(root, 'src/components/resource/ResourceList.vue'), 'utf8');
    assert.match(text, /startGroupFromResources\(/);
    assert.match(text, /import \{[^}]*startGroupFromResources[^}]*\} from ['\"]\.\.\/\.\.\/utils\/helpers\.js['\"]/);
});

test('主题引导脚本是独立文件，能通过 CSP script-src self', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.equal(html.includes('<script src="/theme-init.js"></script>'), true);
    assert.equal(/<script>\s*\(function \(\)/.test(html), false);
    const headers = readFileSync(join(root, 'public/_headers'), 'utf8');
    assert.match(headers, /script-src 'self'/);
    assert.match(headers, /X-Robots-Tag:\s*noindex/);
    const boot = readFileSync(join(root, 'public/theme-init.js'), 'utf8');
    assert.match(boot, /data-theme/);
    const robots = readFileSync(join(root, 'public/robots.txt'), 'utf8');
    assert.match(robots, /Disallow: \//);
});
