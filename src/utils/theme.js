export const THEME_COLORS = {
    dark: '#08101c',
    light: '#eef3f8'
};

export function normalizeTheme(theme) {
    return theme === 'light' ? 'light' : 'dark';
}

export function themeChrome(theme) {
    const next = normalizeTheme(theme);
    return {
        theme: next,
        colorScheme: next,
        themeColor: THEME_COLORS[next]
    };
}

export function applyDocumentTheme(theme, doc = typeof document !== 'undefined' ? document : null) {
    const chrome = themeChrome(theme);
    if (!doc?.documentElement) return chrome;
    doc.documentElement.setAttribute('data-theme', chrome.theme);
    if (doc.documentElement.style) doc.documentElement.style.colorScheme = chrome.colorScheme;
    const meta = doc.getElementById?.('theme-color');
    if (meta) {
        if (typeof meta.setAttribute === 'function') meta.setAttribute('content', chrome.themeColor);
        else meta.content = chrome.themeColor;
    }
    return chrome;
}
