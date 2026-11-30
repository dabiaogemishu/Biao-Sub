(function () {
    try {
        var theme = localStorage.getItem('theme') === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.style.colorScheme = theme;
        var meta = document.getElementById('theme-color');
        if (meta) meta.setAttribute('content', theme === 'light' ? '#eef3f8' : '#08101c');
    } catch (e) {}
})();
