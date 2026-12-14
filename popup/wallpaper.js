document.addEventListener("DOMContentLoaded", async () => {
  const $ = (id) => document.getElementById(id);
  const toggleButton = $("toggle-wallpaper");
  const content = $("wallpaper-content");
  const enabledToggle = $("wallpaper-enabled");
  const options = $("wallpaper-options");
  const sourceInputs = [...document.querySelectorAll('[name="wallpaper-source"]')];
  const resolutionRow = $("wallpaper-resolution-row");
  const resolutionInputs = [...document.querySelectorAll('[name="wallpaper-resolution"]')];
  const preview = $("wallpaper-preview");
  const previewImage = $("wallpaper-preview-image");
  const placeholder = $("wallpaper-preview-placeholder");
  const credit = $("wallpaper-credit");
  const blurSlider = $("wallpaper-blur");
  const blurValue = $("wallpaper-blur-value");
  const checkButton = $("wallpaper-check-now");
  const chooseButton = $("wallpaper-choose");
  const tintSlider = $("wallpaper-tint");
  const tintValue = $("wallpaper-tint-value");
  const tintLayer = $("wallpaper-preview-tint");

  const notice = $("wallpaper-notice");
  const transparencyButton = $("wallpaper-enable-transparency");
  const ZEN_SETTINGS_KEY = "transparentZenSettings";

  let settings = await getWallpaperSettings();
  let saveTimer = null;

  const isOpen = () => !content.classList.contains("collapsed");

  function save(changes) {
    settings = { ...settings, ...changes };
    return browser.storage.local.set({ [WALLPAPER_SETTINGS_KEY]: settings });
  }

  async function getZenSettings() {
    const data = await browser.storage.local.get(ZEN_SETTINGS_KEY);
    return data[ZEN_SETTINGS_KEY] || {};
  }

  async function enableTransparency() {
    const zen = await getZenSettings();
    if (!zen.disableTransparency) return;
    await browser.storage.local.set({
      [ZEN_SETTINGS_KEY]: { ...zen, disableTransparency: false },
    });
  }

  async function renderNotice() {
    const zen = await getZenSettings();
    notice.hidden = !settings.enabled || !zen.disableTransparency;
  }

  function link(text, href) {
    if (!href?.startsWith("https://")) return document.createTextNode(text);
    const anchor = document.createElement("a");
    anchor.textContent = text;
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noreferrer";
    return anchor;
  }

  function renderBlur() {
    blurValue.textContent = `${blurSlider.value}px`;
    const radius =
      (Number(blurSlider.value) * preview.clientWidth) / window.screen.width;
    previewImage.style.filter = radius ? `blur(${radius}px)` : "none";
    previewImage.style.transform = `scale(${1 + radius / 40})`;
  }

  function renderTint() {
    tintValue.textContent = `${tintSlider.value}%`;
    tintLayer.style.opacity = previewImage.hidden ? 0 : tintSlider.value / 100;
  }

  function renderCredit(meta) {
    credit.replaceChildren();
    if (meta.error) {
      credit.textContent = `Could not update the wallpaper: ${meta.error}`;
    } else if (settings.source === "bing" && meta.id) {
      credit.append(link(meta.copyright || "Bing image of the day", meta.link));
    } else if (meta.name) {
      credit.textContent = meta.name;
    } else if (meta.author) {
      credit.append(
        "Photo by ",
        link(meta.author, meta.authorLink),
        " on ",
        link("Unsplash", meta.link)
      );
    }
  }

  async function renderImage() {
    if (!settings.enabled || !isOpen()) return;
    const { source } = settings;
    const imageKey = wallpaperImageKey(source);
    const metaKey = wallpaperMetaKey(source);
    const data = await browser.storage.local.get([imageKey, metaKey]);
    if (source !== settings.source) return;

    const meta = data[metaKey] || {};
    const image = data[imageKey];
    previewImage.hidden = !image;
    placeholder.hidden = !!image;
    if (source === "custom") {
      placeholder.textContent = "No image chosen";
    } else {
      placeholder.textContent = meta.error ? "No wallpaper yet" : "Fetching wallpaper…";
    }
    if (image && previewImage.src !== image) previewImage.src = image;
    renderCredit(meta);
    renderBlur();
    renderTint();
  }

  function renderControls() {
    enabledToggle.checked = settings.enabled;
    options.hidden = !settings.enabled;
    sourceInputs.forEach((input) => (input.checked = input.value === settings.source));
    resolutionInputs.forEach(
      (input) => (input.checked = input.value === settings.bingResolution)
    );
    resolutionRow.hidden = settings.source !== "bing";
    chooseButton.hidden = settings.source !== "custom";
    checkButton.hidden = settings.source === "custom";
    blurSlider.value = settings.blur;
    tintSlider.value = settings.tint;
    renderNotice();
    renderImage();
  }

  toggleButton.addEventListener("click", () => {
    content.classList.toggle("collapsed");
    toggleButton.classList.toggle("active", isOpen());
    renderImage();
  });

  enabledToggle.addEventListener("change", async () => {
    if (enabledToggle.checked) await enableTransparency();
    await save({ enabled: enabledToggle.checked });
    renderControls();
  });

  sourceInputs.forEach((input) =>
    input.addEventListener("change", async () => {
      await save({ source: input.value });
      renderControls();
    })
  );

  resolutionInputs.forEach((input) =>
    input.addEventListener("change", () => save({ bingResolution: input.value }))
  );

  function saveSliders() {
    saveTimer ??= setTimeout(() => {
      saveTimer = null;
      save({
        blur: Number(blurSlider.value),
        tint: Number(tintSlider.value),
      });
    }, 80);
  }

  blurSlider.addEventListener("input", () => {
    renderBlur();
    saveSliders();
  });

  tintSlider.addEventListener("input", () => {
    renderTint();
    saveSliders();
  });

  transparencyButton.addEventListener("click", enableTransparency);

  chooseButton.addEventListener("click", () => {
    browser.tabs.create({
      url: browser.runtime.getURL("popup/custom-image.html"),
    });
  });

  checkButton.addEventListener("click", async () => {
    checkButton.disabled = true;
    try {
      await browser.runtime.sendMessage({ action: "refreshWallpaper" });
    } catch (error) {}
    setTimeout(() => (checkButton.disabled = false), 2000);
  });

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[ZEN_SETTINGS_KEY]) renderNotice();
    const next = changes[WALLPAPER_SETTINGS_KEY]?.newValue;
    if (
      next &&
      (next.source !== settings.source || next.enabled !== settings.enabled)
    ) {
      settings = { ...settings, ...next };
      renderControls();
    } else if (
      changes[wallpaperImageKey(settings.source)] ||
      changes[wallpaperMetaKey(settings.source)]
    ) {
      renderImage();
    }
  });

  renderControls();
});
