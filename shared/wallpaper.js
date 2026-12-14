const WALLPAPER_SETTINGS_KEY = "wallpaperSettings";
const WALLPAPER_RENDER_KEY = "wallpaperRender";
const wallpaperImageKey = (source) => `wallpaperImage.${source}`;
const wallpaperMetaKey = (source) => `wallpaperMeta.${source}`;

const DEFAULT_WALLPAPER_SETTINGS = {
  enabled: false,
  source: "unsplash",
  bingResolution: "1920x1080",
  blur: 0,
  tint: 20,
};

async function getWallpaperSettings() {
  const data = await browser.storage.local.get(WALLPAPER_SETTINGS_KEY);
  return { ...DEFAULT_WALLPAPER_SETTINGS, ...data[WALLPAPER_SETTINGS_KEY] };
}

const wallpaperVariant = ({ source, blur, tint }) => `${source}|${blur}|${tint}`;
