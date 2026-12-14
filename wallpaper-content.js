const zenWallpaper = (() => {
  const CANVAS_ID = "zeninternet-wallpaper";
  const lightScheme = window.matchMedia("(prefers-color-scheme: light)");
  let canvas = null;
  let observer = null;
  let wanted = false;
  let busy = false;
  let dirty = false;
  let incoming = null;
  let bitmap = null;
  let shown = null;

  function remove() {
    observer?.disconnect();
    observer = null;
    canvas?.remove();
    canvas = null;
    bitmap?.close();
    bitmap = null;
    shown = null;
    incoming = null;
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

  function draw(tint) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    if (!tint) return;
    const shade = lightScheme.matches ? "255, 255, 255" : "17, 17, 17";
    context.fillStyle = `rgba(${shade}, ${tint / 100})`;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  async function loadBitmap(source) {
    let next = incoming;
    incoming = null;
    if (next?.source !== source) {
      if (shown?.source === source) return;
      const data = await browser.storage.local.get(WALLPAPER_RENDER_KEY);
      next = data[WALLPAPER_RENDER_KEY];
    }
    if (next?.source !== source) return;
    const isSameImage = source !== "custom" || shown?.id === next.id;
    if (shown?.variant === next.variant && isSameImage) return;

    const decoded = await decode(next.image);
    bitmap?.close();
    bitmap = decoded;
    shown = { source, variant: next.variant, id: next.id };
  }

  async function paint() {
    if (!wanted) return remove();

    const settings = await getWallpaperSettings();
    if (!settings.enabled) return remove();

    await loadBitmap(settings.source);
    if (!wanted) return remove();
    if (!bitmap) return;

    if (!canvas) {
      document.getElementById(CANVAS_ID)?.remove();
      canvas = createCanvas();
    }
    draw(settings.tint);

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
  }

  async function render() {
    dirty = true;
    if (busy) return;
    busy = true;
    while (dirty) {
      dirty = false;
      try {
        await paint();
      } catch (error) {
        remove();
      }
    }
    busy = false;
  }

  lightScheme.addEventListener("change", () => {
    if (wanted) render();
  });

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !wanted) return;
    const rendered = changes[WALLPAPER_RENDER_KEY];
    if (rendered) incoming = rendered.newValue;
    if (changes[WALLPAPER_SETTINGS_KEY] || rendered) {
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
