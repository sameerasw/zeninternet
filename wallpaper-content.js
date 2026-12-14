const zenWallpaper = (() => {
  const CANVAS_ID = "zeninternet-wallpaper";
  const MAX_WIDTH = 2560;
  let canvas = null;
  let observer = null;
  let wanted = false;
  let renderToken = 0;
  let bitmap = null;
  let bitmapSource = null;

  function remove() {
    observer?.disconnect();
    observer = null;
    canvas?.remove();
    canvas = null;
    bitmap = null;
    bitmapSource = null;
  }

  function decode(dataUrl) {
    const [header, body] = dataUrl.split(",");
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const type = header.slice(5, header.indexOf(";"));
    return createImageBitmap(new Blob([bytes], { type }));
  }

  function createCanvas() {
    const el = document.createElement("canvas");
    el.id = CANVAS_ID;
    el.setAttribute("aria-hidden", "true");
    const styles = {
      display: "block",
      position: "fixed",
      top: "0",
      left: "0",
      width: "100vw",
      height: "100vh",
      "max-width": "none",
      "max-height": "none",
      margin: "0",
      padding: "0",
      border: "0",
      "object-fit": "cover",
      "z-index": "-2147483647",
      "pointer-events": "none",
    };
    for (const [property, value] of Object.entries(styles)) {
      el.style.setProperty(property, value, "important");
    }
    return el;
  }

  function draw(blur) {
    const shownWidth = Math.max(
      window.innerWidth,
      (window.innerHeight * bitmap.width) / bitmap.height,
      1
    );
    const downscale = Math.max(0.2, 4 / (4 + blur));
    const width = Math.round(Math.min(bitmap.width, MAX_WIDTH) * downscale);
    const height = Math.round((width * bitmap.height) / bitmap.width);
    const radius = (blur * width) / shownWidth;

    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.filter = radius ? `blur(${radius}px)` : "none";
    const overscan = radius * 2;
    context.drawImage(
      bitmap,
      -overscan,
      -overscan,
      width + overscan * 2,
      height + overscan * 2
    );
  }

  async function render() {
    const token = ++renderToken;
    try {
      if (!wanted) return remove();

      const settings = await getWallpaperSettings();
      if (token !== renderToken) return;
      if (!settings.enabled) return remove();

      if (bitmapSource !== settings.source) {
        const key = wallpaperImageKey(settings.source);
        const data = await browser.storage.local.get(key);
        if (token !== renderToken) return;
        if (!data[key]) return remove();

        const decoded = await decode(data[key]);
        if (token !== renderToken) return;
        bitmap = decoded;
        bitmapSource = settings.source;
      }

      if (!canvas) {
        document.getElementById(CANVAS_ID)?.remove();
        canvas = createCanvas();
      }
      draw(settings.blur);

      const root = document.documentElement;
      if (!canvas.isConnected) root.appendChild(canvas);
      if (!observer) {
        observer = new MutationObserver(() => {
          if (canvas && !canvas.isConnected) {
            document.documentElement.appendChild(canvas);
          }
        });
        observer.observe(root, { childList: true });
      }
    } catch (error) {
      remove();
    }
  }

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !wanted) return;
    const isMissingImageHere =
      !canvas &&
      Object.keys(changes).some((key) => key.startsWith("wallpaperImage."));
    if (changes[WALLPAPER_SETTINGS_KEY] || isMissingImageHere) {
      render();
    }
  });

  return {
    setVisible(visible) {
      if (visible === wanted && (canvas || !visible)) return;
      wanted = visible;
      render();
    },
  };
})();
