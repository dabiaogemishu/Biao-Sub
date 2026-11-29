import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentTheme, themeChrome } from '../src/utils/theme.js';

test('主题会同步颜色方案和浏览器工具栏颜色', () => {
    assert.deepEqual(themeChrome('light'), { theme: 'light', colorScheme: 'light', themeColor: '#eef3f8' });
    assert.deepEqual(themeChrome('dark'), { theme: 'dark', colorScheme: 'dark', themeColor: '#08101c' });
    assert.deepEqual(themeChrome('unknown'), { theme: 'dark', colorScheme: 'dark', themeColor: '#08101c' });

    const attrs = new Map();
    const style = {};
    const meta = { content: '' };
    const doc = {
        documentElement: {
            style,
            setAttribute(name, value) { attrs.set(name, value); }
        },
        getElementById(id) { return id === 'theme-color' ? meta : null }
    };
    applyDocumentTheme('light', doc);
    assert.equal(attrs.get('data-theme'), 'light');
    assert.equal(style.colorScheme, 'light');
    assert.equal(meta.content, '#eef3f8');
});
