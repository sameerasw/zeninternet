const MAX_WIDTH = 2560;
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("image-file");
const preview = document.getElementById("image-preview");
const status = document.getElementById("status");

async function toWallpaper(file) {
  const bitmap = await createImageBitmap(file);
  const width = Math.min(bitmap.width, MAX_WIDTH);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round((width * bitmap.height) / bitmap.width);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.9);
}

async function save(file) {
  if (!file?.type.startsWith("image/")) {
    status.textContent = "That file is not an image.";
    return;
  }
  status.textContent = "Saving…";
  try {
    const image = await toWallpaper(file);
    const settings = await getWallpaperSettings();
    await browser.storage.local.set({
      [wallpaperImageKey("custom")]: image,
      [wallpaperMetaKey("custom")]: { id: String(Date.now()), name: file.name },
      [WALLPAPER_SETTINGS_KEY]: { ...settings, enabled: true, source: "custom" },
    });
    preview.src = image;
    preview.hidden = false;
    status.textContent = "Wallpaper saved. You can close this tab.";
  } catch (error) {
    status.textContent = `Could not use that image: ${error.message}`;
  }
}

fileInput.addEventListener("change", () => save(fileInput.files[0]));

["dragenter", "dragover"].forEach((name) =>
  dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  })
);

["dragleave", "drop"].forEach((name) =>
  dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  })
);

dropZone.addEventListener("drop", (event) => save(event.dataTransfer.files[0]));
