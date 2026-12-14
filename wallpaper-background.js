const UNSPLASH_DAILY_URL = "https://sameerasw.com/unsplash-today.json";
const BING_ARCHIVE_URL =
  "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=en-US";
const WALLPAPER_CHECK_INTERVAL = 60 * 60 * 1000;
const WALLPAPER_RETRY_INTERVAL = 5 * 60 * 1000;

let wallpaperQueue = Promise.resolve();

function updateWallpaper(mode = "stale") {
  wallpaperQueue = wallpaperQueue
    .then(() => refreshWallpaper(mode))
    .catch((error) => console.error("Error updating wallpaper:", error));
  return wallpaperQueue;
}

async function refreshWallpaper(mode) {
  const settings = await getWallpaperSettings();
  if (!settings.enabled) return;

  const { source, bingResolution } = settings;
  const metaKey = wallpaperMetaKey(source);
  const meta = (await browser.storage.local.get(metaKey))[metaKey] || {};
  const now = Date.now();
  const today = new Date().toDateString();
  const isCached =
    !!meta.id && (source !== "bing" || meta.resolution === bingResolution);
  const elapsed = now - (meta.checkedAt || 0);

  if (mode !== "force") {
    if (mode === "missing" && isCached) return;
    if (meta.error && elapsed < WALLPAPER_RETRY_INTERVAL) return;
    const isFresh =
      meta.date === today &&
      (source === "bing" || elapsed < WALLPAPER_CHECK_INTERVAL);
    if (isCached && !meta.error && isFresh) return;
  }

  try {
    const next =
      source === "bing"
        ? await fetchBingWallpaper(bingResolution)
        : await fetchUnsplashWallpaper();
    const update = {
      [metaKey]: { ...next.meta, date: today, checkedAt: now },
    };
    if (mode === "force" || !isCached || meta.id !== next.meta.id) {
      update[wallpaperImageKey(source)] = await fetchAsDataUrl(next.imageUrl);
    }
    await browser.storage.local.set(update);
  } catch (error) {
    console.error("Error updating wallpaper:", error);
    await browser.storage.local.set({
      [metaKey]: { ...meta, checkedAt: now, error: error.message },
    });
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

async function fetchUnsplashWallpaper() {
  const data = await fetchJson(UNSPLASH_DAILY_URL);
  const imageUrl = data.url || data.url_full;
  if (!imageUrl) throw new Error("No image in the daily pick");
  return {
    imageUrl,
    meta: {
      id: data.id,
      author: data.author?.name || "",
      authorLink: data.author?.link || "",
      link: data.link || "",
    },
  };
}

async function fetchBingWallpaper(resolution) {
  const data = await fetchJson(BING_ARCHIVE_URL);
  const image = data.images?.[0];
  if (!image) throw new Error("No image from Bing");
  const suffix = resolution === "UHD" ? "_UHD.jpg" : "_1920x1080.jpg";
  const link = image.copyrightlink || "";
  return {
    imageUrl: `https://www.bing.com${image.urlbase}${suffix}`,
    meta: {
      id: image.urlbase,
      resolution,
      copyright: image.copyright || "",
      link: link && new URL(link, "https://www.bing.com").href,
    },
  };
}

async function fetchAsDataUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image download failed (${response.status})`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
