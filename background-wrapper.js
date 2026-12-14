try {
    importScripts(
        'shared/polyfill.js',
        'shared/wallpaper.js',
        'wallpaper-background.js',
        'background.js'
    );
} catch (e) {
    console.error(e);
}
