const UNSPLASH_DAILY_URL = "https://sameerasw.com/unsplash-today.json";
const BING_ARCHIVE_URL =
  "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=en-US";
const WALLPAPER_CHECK_INTERVAL = 60 * 60 * 1000;
const WALLPAPER_RETRY_INTERVAL = 5 * 60 * 1000;
const RENDER_MAX_WIDTH = 2560;
const RENDER_MIN_WIDTH = 320;
const RENDER_REFERENCE_WIDTH = 1440;

let wallpaperQueue = Promise.resolve();

const WALLPAPER_MODE_PRIORITY = { missing: 0, stale: 1, force: 2 };
let queuedMode = null;

function updateWallpaper(mode = "stale") {
  if (queuedMode) {
    if (WALLPAPER_MODE_PRIORITY[mode] > WALLPAPER_MODE_PRIORITY[queuedMode]) {
      queuedMode = mode;
    }
    return wallpaperQueue;
  }
  queuedMode = mode;
  wallpaperQueue = wallpaperQueue
    .then(() => {
      const nextMode = queuedMode;
      queuedMode = null;
      return refreshWallpaper(nextMode);
    })
    .then(renderWallpaper)
    .catch((error) => console.error("Error updating wallpaper:", error));
  return wallpaperQueue;
}

async function refreshWallpaper(mode) {
  const settings = await getWallpaperSettings();
  if (!settings.enabled || settings.source === "custom") return;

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
  return blobToDataUrl(await response.blob());
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function renderWallpaper() {
  const settings = await getWallpaperSettings();
  if (!settings.enabled) return;

  const { source, blur, tint } = settings;
  const metaKey = wallpaperMetaKey(source);
  const stored = await browser.storage.local.get([metaKey, WALLPAPER_RENDER_KEY]);
  const meta = stored[metaKey];
  if (!meta?.id) return;

  const variant = wallpaperVariant(settings);
  const id = `${meta.id}|${meta.resolution || ""}`;
  const current = stored[WALLPAPER_RENDER_KEY];
  if (current?.variant === variant && current.id === id) return;

  const imageKey = wallpaperImageKey(source);
  const original = (await browser.storage.local.get(imageKey))[imageKey];
  if (!original) return;

  await browser.storage.local.set({
    [WALLPAPER_RENDER_KEY]: {
      source,
      variant,
      id,
      image: blur || tint ? await shrinkWallpaper(original, blur, tint) : original,
    },
  });
}

async function shrinkWallpaper(dataUrl, blur, tint) {
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const scale = Math.max(0.2, 4 / (4 + blur)) * (1 - tint / 200);
  const width = Math.max(
    RENDER_MIN_WIDTH,
    Math.round(Math.min(bitmap.width, RENDER_MAX_WIDTH) * scale)
  );
  const height = Math.round((width * bitmap.height) / bitmap.width);
  const radius = Math.round((blur * width) / RENDER_REFERENCE_WIDTH);

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  if (radius) {
    const pixels = context.getImageData(0, 0, width, height);
    blurPixels(pixels.data, width, height, radius);
    context.putImageData(pixels, 0, 0);
  }
  return blobToDataUrl(
    await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 })
  );
}

// Canvas filters are unsupported in WebKit; three box passes approximate a gaussian.
function blurPixels(data, width, height, radius) {
  const line = new Uint8ClampedArray(Math.max(width, height) * 4);
  const size = radius * 2 + 1;

  const pass = (start, step, length) => {
    for (let i = 0; i < length; i++) {
      const from = start + i * step;
      line[i * 4] = data[from];
      line[i * 4 + 1] = data[from + 1];
      line[i * 4 + 2] = data[from + 2];
    }
    for (let channel = 0; channel < 3; channel++) {
      const at = (i) => line[Math.min(length - 1, Math.max(0, i)) * 4 + channel];
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < length; i++) {
        data[start + i * step + channel] = sum / size;
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
  };

  for (let repeat = 0; repeat < 3; repeat++) {
    for (let y = 0; y < height; y++) pass(y * width * 4, 4, width);
    for (let x = 0; x < width; x++) pass(x * 4, width * 4, height);
  }
}
