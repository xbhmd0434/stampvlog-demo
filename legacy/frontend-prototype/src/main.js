import "./styles.css";

const app = document.querySelector("#app");
const fallbackPoster = "/assets/ec1732d429856945aa9e94f8340eb67f(1).png";
const frameDefaults = {
  x: 0.14,
  y: 0.22,
  width: 0.72,
  height: 0.42,
};

const SHAPES = [
  { id: "square", label: "方形", icon: "◻" },
  { id: "heart", label: "爱心", icon: "♡" },
  { id: "circle", label: "圆形", icon: "○" },
  { id: "arch", label: "拱门", icon: "⌒" },
];

const state = {
  mode: "home",
  creator: {
    sourceType: "",
    sourceLabel: "",
    statusText: "",
    errorText: "",
    frameShape: "square",
    frame: { ...frameDefaults },
  },
  location: {
    city: "珠海",
    district: "香洲",
    loading: true,
  },
};

const runtime = {
  stream: null,
  mediaUrl: "",
  rafId: 0,
  mediaLoopEnabled: false,
  lastRenderAt: 0,
  dragging: null,
  elements: {},
  bufferCanvas: document.createElement("canvas"),
  paintCanvas: document.createElement("canvas"),
  recorder: null,
  isRecording: false,
};

window.addEventListener("resize", () => {
  if (state.mode === "creator") {
    renderFilterFrame();
  }
});

renderApp();
initLocation();

function renderApp() {
  app.innerHTML = `
    ${
      state.mode === "home"
        ? renderHome()
        : state.mode === "archive"
        ? renderArchive()
        : renderCreator()
    }
  `;

  if (state.mode === "home") {
    bindHomeEvents();
    return;
  }

  if (state.mode === "archive") {
    bindArchiveEvents();
    return;
  }

  bindCreatorEvents();
  applyFrameStyle();
}

function renderHome() {
  return `
    <main class="screen">
      <div class="screen__bg screen__bg--scene" aria-hidden="true"></div>
      <div class="screen__bg screen__bg--bloom" aria-hidden="true"></div>

      <section class="hero">
        <div class="hero__top">
          <div class="brand-copy">
            <h1>StampVlog</h1>
            <h2>时空邮局</h2>
            <p>把每一刻，<br />都变成值得珍藏的旅行邮票。</p>
          </div>

          <div class="hero__tools">
            <button class="album-chip" type="button" data-open-album aria-label="从相册导入">
              <span class="album-chip__icon">
                ${galleryIcon()}
              </span>
              <span>相册</span>
            </button>

            <div class="stamp-mark stamp-mark--top" aria-hidden="true">
              <div class="stamp-mark__seal">
                <span>STAMPVLOG</span>
                <span>TIME</span>
                <span>MEMORY</span>
                <span>LETTER</span>
              </div>
              <div class="stamp-mark__waves">
                <i></i><i></i><i></i>
              </div>
            </div>
          </div>
        </div>

        <aside class="weather-card">
          <p class="weather-card__location">当前位置</p>
          <div class="weather-card__meta">
            <span>珠海香洲</span>
            ${sunIcon()}
          </div>
          <p class="weather-card__note">轻装出发 · 等待你的新画面</p>
        </aside>
      </section>

      <section class="stamp-stage" aria-label="邮票主视觉">
        <div class="stamp-frame">
          <span class="stamp-frame__holes stamp-frame__holes--top" aria-hidden="true"></span>
          <span class="stamp-frame__holes stamp-frame__holes--right" aria-hidden="true"></span>
          <span class="stamp-frame__holes stamp-frame__holes--bottom" aria-hidden="true"></span>
          <span class="stamp-frame__holes stamp-frame__holes--left" aria-hidden="true"></span>

          <div class="stamp-frame__inner">
            <img src="${fallbackPoster}" alt="StampVlog 首页主图" />
            <div class="stamp-copy">
              <p class="stamp-copy__cn">把这一刻<br />收藏成邮票</p>
              <p class="stamp-copy__en">Move slowly and<br />let the city breathe.</p>
              <span class="stamp-copy__heart" aria-hidden="true">♡</span>
            </div>
            <span class="corner corner--lt" aria-hidden="true"></span>
            <span class="corner corner--rt" aria-hidden="true"></span>
            <span class="corner corner--lb" aria-hidden="true"></span>
            <span class="corner corner--rb" aria-hidden="true"></span>
            <span class="crosshair" aria-hidden="true"></span>
          </div>

          <div class="stamp-mark stamp-mark--bottom" aria-hidden="true">
            <div class="stamp-mark__seal">
              <span>TRAVEL LOG</span>
              <span>STAMP</span>
              <span>READY</span>
            </div>
            <div class="stamp-mark__waves">
              <i></i><i></i><i></i>
            </div>
          </div>
        </div>
      </section>

      <section class="dock-wrap">
        <div class="capture-copy">
          <p class="capture-note">Capture Memory</p>
          <span class="capture-arrow" aria-hidden="true">↘</span>
        </div>

        <nav class="dock" aria-label="底部操作栏">
          <button class="dock-action" type="button">
            <span class="dock-action__icon dock-action__icon--book">
              ${bookIcon()}
            </span>
            <span class="dock-action__text">
              <strong>Archive</strong>
              <em>记录</em>
            </span>
          </button>

          <button class="camera-button" type="button" data-open-camera aria-label="打开相机">
            <span class="camera-button__ring"></span>
            <span class="camera-button__core">
              ${cameraIcon()}
            </span>
          </button>

          <button class="dock-action dock-action--right" type="button" data-open-album>
            <span class="dock-action__icon">
              ${sparkleIcon()}
            </span>
            <span class="dock-action__text">
              <strong>Album</strong>
              <em>导入</em>
            </span>
          </button>
        </nav>
      </section>

      <input class="visually-hidden" data-file-input type="file" accept="image/*,video/*" />
    </main>
  `;
}

function renderCreator() {
  const { sourceType, sourceLabel, statusText, errorText, frame } = state.creator;
  const hasMedia = Boolean(sourceType);
  const mediaMarkup = hasMedia ? renderCreatorMedia() : renderCreatorPlaceholder();

  return `
    <main class="screen screen--creator">
      <section class="creator-stage" data-stage>
        <div class="creator-stage__media" data-media-stage>
          ${mediaMarkup}
        </div>

        <div class="creator-topbar">
          <button class="creator-pill creator-pill--icon" type="button" data-back-home aria-label="返回首页">
            ${closeIcon()}
          </button>
          <div class="creator-meta">
            <span class="creator-badge">${sourceLabel || "创作模式"}</span>
            <p>${statusText || "拖动邮票框，挑一块区域做成实时水彩。"} </p>
          </div>
          <button class="creator-pill" type="button" data-open-album>
            换素材
          </button>
        </div>

        ${
          hasMedia
            ? `
              <div
                class="stamp-dragger stamp-dragger--${state.creator.frameShape}"
                data-frame
                style="left:${toPercent(frame.x)}; top:${toPercent(frame.y)}; width:${toPercent(frame.width)}; height:${toPercent(frame.height)};"
                role="group"
                aria-label="可拖动邮票相框"
              >
                <span class="stamp-frame__holes stamp-frame__holes--top" aria-hidden="true"></span>
                <span class="stamp-frame__holes stamp-frame__holes--right" aria-hidden="true"></span>
                <span class="stamp-frame__holes stamp-frame__holes--bottom" aria-hidden="true"></span>
                <span class="stamp-frame__holes stamp-frame__holes--left" aria-hidden="true"></span>

                <div class="stamp-dragger__inner stamp-dragger__inner--${state.creator.frameShape}" data-frame-inner>
                  <canvas class="stamp-dragger__canvas" data-filter-canvas aria-hidden="true"></canvas>
                  <div class="stamp-dragger__label">
                    <span>Watercolor</span>
                    <small>拖动取景</small>
                  </div>
                  <span class="corner corner--lt" aria-hidden="true"></span>
                  <span class="corner corner--rt" aria-hidden="true"></span>
                  <span class="corner corner--lb" aria-hidden="true"></span>
                  <span class="corner corner--rb" aria-hidden="true"></span>
                  <span class="crosshair crosshair--creator" aria-hidden="true"></span>
                </div>
              </div>
            `
            : ""
        }

        ${
          errorText
            ? `
              <div class="creator-alert" role="status">
                <strong>提示</strong>
                <span>${errorText}</span>
              </div>
            `
            : ""
        }

        <div class="creator-toolbar">
          <div class="creator-shapes">
            ${SHAPES.map(s => `
              <button class="creator-shape${state.creator.frameShape === s.id ? ' is-active' : ''}" type="button" data-shape="${s.id}">
                <span class="creator-shape__icon">${s.icon}</span>
              </button>
            `).join('')}
          </div>
          <button class="creator-tool" type="button" data-open-camera>
            <span class="creator-tool__icon">${cameraIcon()}</span>
            <span>相机</span>
          </button>
          <button class="creator-tool" type="button" data-capture aria-label="拍照生成邮票">
            <span class="creator-tool__icon">${cameraIcon()}</span>
            <span>拍照</span>
          </button>
          <button class="creator-tool${runtime.isRecording ? ' is-recording' : ''}" type="button" data-record aria-label="录像">
            <span class="creator-tool__icon">${runtime.isRecording ? closeIcon() : sparkleIcon()}</span>
            <span>${runtime.isRecording ? '停止' : '录像'}</span>
          </button>
          <button class="creator-tool" type="button" data-open-album>
            <span class="creator-tool__icon">${galleryIcon()}</span>
            <span>相册</span>
          </button>
          <div class="creator-info">
            <span>旅途现场</span>
            <small>原画保留，框内实时水彩</small>
          </div>
        </div>

        <input class="visually-hidden" data-file-input type="file" accept="image/*,video/*" />
      </section>
    </main>
  `;
}

function renderCreatorMedia() {
  const sourceType = state.creator.sourceType;
  if (sourceType === "image") {
    return `<img class="creator-media" data-media-element src="${runtime.mediaUrl}" alt="已导入图片" />`;
  }

  const poster = sourceType === "video" ? ` poster="${fallbackPoster}"` : "";
  return `
    <video
      class="creator-media"
      data-media-element
      playsinline
      muted
      autoplay
      ${sourceType === "video" ? "loop" : ""}
      ${poster}
    ></video>
  `;
}

function renderCreatorPlaceholder() {
  return `
    <div class="creator-placeholder">
      <img src="${fallbackPoster}" alt="" aria-hidden="true" />
      <div class="creator-placeholder__copy">
        <strong>准备开始创作</strong>
        <p>打开相机，或从相册导入图片 / 视频。</p>
      </div>
    </div>
  `;
}

function renderArchive() {
  const stamps = loadStamps();
  const isEmpty = stamps.length === 0;

  return `
    <main class="screen screen--archive">
      <header class="archive-header">
        <button class="archive-back" type="button" data-back-home aria-label="返回首页">
          ${closeIcon()}
        </button>
        <div class="archive-title">
          <h1>邮集</h1>
          <p>${isEmpty ? "还没有邮票，去创作吧" : `共 ${stamps.length} 张`}</p>
        </div>
        <div style="width:42px"></div>
      </header>

      ${
        isEmpty
          ? `
            <div class="archive-empty">
              <span class="archive-empty__icon">📭</span>
              <p>你的邮集还是空的</p>
              <small>打开相机或上传图片，创作第一张邮票</small>
            </div>
          `
          : `
            <div class="archive-grid">
              ${stamps.map(s => `
                <div class="archive-card" data-stamp-id="${s.id}">
                  <div class="archive-card__img">
                    ${s.isVideo
                      ? `<video src="${s.videoUrl}" muted playsinline preload="metadata"></video>`
                      : `<img src="${s.image}" alt="邮票" />`
                    }
                  </div>
                  <div class="archive-card__info">
                    <span>${s.date}</span>
                    <small>${s.location}</small>
                  </div>
                  <button class="archive-card__delete" type="button" data-delete-stamp="${s.id}" aria-label="删除">✕</button>
                </div>
              `).join('')}
            </div>
          `
      }
    </main>
  `;
}

function bindArchiveEvents() {
  app.querySelector("[data-back-home]")?.addEventListener("click", () => {
    state.mode = "home";
    renderApp();
  });

  app.querySelectorAll("[data-delete-stamp]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteStamp;
      if (id) {
        deleteStamp(id);
        renderApp();
      }
    });
  });

  app.querySelectorAll("[data-stamp-id]").forEach(card => {
    card.addEventListener("click", () => {
      const img = card.querySelector("img");
      if (img) {
        showStampPreview(img.src);
      }
    });
  });
}

function showStampPreview(src) {
  const overlay = document.createElement("div");
  overlay.className = "stamp-preview-overlay";
  overlay.innerHTML = `
    <div class="stamp-preview">
      <img src="${src}" alt="邮票大图" />
      <button class="stamp-preview__close" type="button">✕</button>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.querySelector(".stamp-preview__close")?.addEventListener("click", () => {
    overlay.remove();
  });
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.remove();
  });
}

function bindHomeEvents() {
  const fileInput = app.querySelector("[data-file-input]");
  app.querySelectorAll("[data-open-album]").forEach((button) => {
    button.addEventListener("click", () => fileInput?.click());
  });
  app.querySelector("[data-open-camera]")?.addEventListener("click", openCamera);
  fileInput?.addEventListener("change", handleFileSelection);
  app.querySelector(".dock-action")?.addEventListener("click", () => {
    state.mode = "archive";
    renderApp();
  });
}

function bindCreatorEvents() {
  const fileInput = app.querySelector("[data-file-input]");
  const mediaElement = app.querySelector("[data-media-element]");
  runtime.elements = {
    stage: app.querySelector("[data-stage]"),
    mediaStage: app.querySelector("[data-media-stage]"),
    mediaElement,
    frame: app.querySelector("[data-frame]"),
    frameInner: app.querySelector("[data-frame-inner]"),
    filterCanvas: app.querySelector("[data-filter-canvas]"),
  };

  app.querySelector("[data-back-home]")?.addEventListener("click", leaveCreatorMode);
  app.querySelectorAll("[data-open-album]").forEach((button) => {
    button.addEventListener("click", () => fileInput?.click());
  });
  app.querySelectorAll("[data-open-camera]").forEach((button) => {
    button.addEventListener("click", openCamera);
  });
  app.querySelector("[data-capture]")?.addEventListener("click", capturePhoto);
  app.querySelector("[data-record]")?.addEventListener("click", toggleRecording);
  fileInput?.addEventListener("change", handleFileSelection);

  app.querySelectorAll("[data-shape]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.creator.frameShape = btn.dataset.shape;
      applyFrameStyle();
      renderFilterFrame();
      const shapeName = SHAPES.find(s => s.id === btn.dataset.shape)?.label || "";
      updateCreatorStatus(`已切换为${shapeName}相框，拖动选取水彩区域。`);
      app.querySelectorAll("[data-shape]").forEach(b => b.classList.toggle("is-active", b.dataset.shape === state.creator.frameShape));
      const inner = app.querySelector("[data-frame-inner]");
      const frame = app.querySelector("[data-frame]");
      if (inner) {
        inner.className = `stamp-dragger__inner stamp-dragger__inner--${state.creator.frameShape}`;
      }
      if (frame) {
        frame.className = `stamp-dragger stamp-dragger--${state.creator.frameShape}`;
      }
    });
  });

  if (runtime.elements.frame) {
    runtime.elements.frame.addEventListener("pointerdown", startFrameDrag);
  }

  if (mediaElement) {
    bindMediaElement(mediaElement);
  }
}

function bindMediaElement(mediaElement) {
  if (state.creator.sourceType === "image") {
    mediaElement.addEventListener("load", () => {
      updateCreatorStatus("已载入图片，可拖动邮票框选择水彩区域。");
      renderFilterFrame();
    });
    mediaElement.addEventListener("error", () => {
      failCreator("图片加载失败，请重新选择素材。");
    });
    if (mediaElement.complete) {
      updateCreatorStatus("已载入图片，可拖动邮票框选择水彩区域。");
      renderFilterFrame();
    }
    return;
  }

  attachMediaSource(mediaElement);
  mediaElement.addEventListener("loadedmetadata", async () => {
    try {
      await mediaElement.play();
    } catch (error) {
      if (state.creator.sourceType === "video") {
        updateCreatorStatus("视频已载入，可点击重新选择素材。");
      }
    }
    updateCreatorStatus(
      state.creator.sourceType === "camera"
        ? "实时相机已连接，拖动邮票框生成水彩视窗。"
        : "视频已载入，邮票框内会持续重绘水彩效果。",
    );
    renderFilterFrame();
    if (state.creator.sourceType !== "image") {
      startMediaLoop();
    }
  });

  mediaElement.addEventListener("error", () => {
    failCreator(state.creator.sourceType === "camera" ? "相机画面不可用，请稍后再试或改用相册。" : "视频加载失败，请重新选择文件。");
  });
}

function startFrameDrag(event) {
  if (event.button !== 0 && event.pointerType !== "touch") {
    return;
  }

  const stage = runtime.elements.stage;
  if (!stage) {
    return;
  }

  const stageRect = stage.getBoundingClientRect();
  runtime.dragging = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    stageWidth: stageRect.width,
    stageHeight: stageRect.height,
    frame: { ...state.creator.frame },
  };

  runtime.elements.frame?.setPointerCapture(event.pointerId);
  runtime.elements.frame?.classList.add("is-dragging");
  window.addEventListener("pointermove", updateFrameDrag);
  window.addEventListener("pointerup", stopFrameDrag);
  window.addEventListener("pointercancel", stopFrameDrag);
}

function updateFrameDrag(event) {
  if (!runtime.dragging || event.pointerId !== runtime.dragging.pointerId) {
    return;
  }

  const nextX = runtime.dragging.frame.x + (event.clientX - runtime.dragging.startX) / runtime.dragging.stageWidth;
  const nextY = runtime.dragging.frame.y + (event.clientY - runtime.dragging.startY) / runtime.dragging.stageHeight;

  state.creator.frame.x = clamp(nextX, 0.02, 0.98 - state.creator.frame.width);
  state.creator.frame.y = clamp(nextY, 0.12, 0.92 - state.creator.frame.height);

  applyFrameStyle();
  renderFilterFrame();
}

function stopFrameDrag(event) {
  if (!runtime.dragging || event.pointerId !== runtime.dragging.pointerId) {
    return;
  }

  runtime.elements.frame?.releasePointerCapture?.(event.pointerId);
  runtime.elements.frame?.classList.remove("is-dragging");
  runtime.dragging = null;
  window.removeEventListener("pointermove", updateFrameDrag);
  window.removeEventListener("pointerup", stopFrameDrag);
  window.removeEventListener("pointercancel", stopFrameDrag);
}

function applyFrameStyle() {
  const frame = runtime.elements.frame;
  if (!frame) {
    return;
  }

  frame.style.left = toPercent(state.creator.frame.x);
  frame.style.top = toPercent(state.creator.frame.y);
  frame.style.width = toPercent(state.creator.frame.width);
  frame.style.height = toPercent(state.creator.frame.height);
}

async function openCamera() {
  setCreatorState({
    sourceType: "",
    sourceLabel: "连接相机",
    statusText: "正在尝试打开后置相机…",
    errorText: "",
  });

  if (!navigator.mediaDevices?.getUserMedia) {
    failCreator("当前浏览器不支持相机调用，请改用相册中的图片或视频。");
    return;
  }

  cleanupMediaResources();
  renderApp();

  const preferredConstraints = {
    video: {
      facingMode: "environment",
    },
    audio: false,
  };

  try {
    runtime.stream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
  } catch (error) {
    try {
      runtime.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } catch (fallbackError) {
      failCreator(resolveCameraError(fallbackError));
      return;
    }
  }

  setCreatorState({
    sourceType: "camera",
    sourceLabel: "实时相机",
    statusText: "相机已连接。",
    errorText: "",
  });
  renderApp();
}

function handleFileSelection(event) {
  const file = event.target.files?.[0];
  event.target.value = "";

  if (!file) {
    return;
  }

  cleanupMediaResources();

  if (file.type.startsWith("image/")) {
    runtime.mediaUrl = URL.createObjectURL(file);
    setCreatorState({
      sourceType: "image",
      sourceLabel: "导入图片",
      statusText: "图片已选择，正在准备邮票取景。",
      errorText: "",
    });
    renderApp();
    return;
  }

  if (file.type.startsWith("video/")) {
    runtime.mediaUrl = URL.createObjectURL(file);
    setCreatorState({
      sourceType: "video",
      sourceLabel: "导入视频",
      statusText: "视频已选择，正在加载中。",
      errorText: "",
    });
    renderApp();
    return;
  }

  failCreator("暂不支持该文件类型，请选择图片或视频。");
}

function attachMediaSource(mediaElement) {
  if (state.creator.sourceType === "camera" && runtime.stream) {
    mediaElement.srcObject = runtime.stream;
    return;
  }

  if (runtime.mediaUrl) {
    mediaElement.src = runtime.mediaUrl;
  }
}

function setCreatorState(partial) {
  state.mode = "creator";
  state.creator = {
    ...state.creator,
    ...partial,
    frame: { ...state.creator.frame },
  };
}

function updateCreatorStatus(message) {
  state.creator.statusText = message;
  const statusElement = app.querySelector(".creator-meta p");
  if (statusElement) {
    statusElement.textContent = message;
  }
}

function leaveCreatorMode() {
  cleanupMediaResources();
  state.mode = "home";
  state.creator = {
    sourceType: "",
    sourceLabel: "",
    statusText: "",
    errorText: "",
    frameShape: "square",
    frame: { ...frameDefaults },
  };
  renderApp();
}

function failCreator(message) {
  cleanupMediaResources();
  setCreatorState({
    sourceType: "",
    sourceLabel: "创作模式",
    statusText: "可重新打开相机，或从相册导入图片 / 视频。",
    errorText: message,
  });
  renderApp();
}

function cleanupMediaResources() {
  stopMediaLoop();
  stopRecording();
  stopFrameListeners();

  if (runtime.stream) {
    runtime.stream.getTracks().forEach((track) => track.stop());
    runtime.stream = null;
  }

  if (runtime.mediaUrl) {
    URL.revokeObjectURL(runtime.mediaUrl);
    runtime.mediaUrl = "";
  }

  runtime.elements = {};
}

function stopFrameListeners() {
  if (runtime.dragging) {
    runtime.dragging = null;
  }
  window.removeEventListener("pointermove", updateFrameDrag);
  window.removeEventListener("pointerup", stopFrameDrag);
  window.removeEventListener("pointercancel", stopFrameDrag);
}

function startMediaLoop() {
  stopMediaLoop();
  runtime.mediaLoopEnabled = true;
  const draw = (timestamp) => {
    if (!runtime.mediaLoopEnabled) {
      return;
    }

    if (timestamp - runtime.lastRenderAt > 45) {
      renderFilterFrame();
      runtime.lastRenderAt = timestamp;
    }

    runtime.rafId = window.requestAnimationFrame(draw);
  };
  runtime.rafId = window.requestAnimationFrame(draw);
}

function stopMediaLoop() {
  runtime.mediaLoopEnabled = false;
  runtime.lastRenderAt = 0;
  if (runtime.rafId) {
    window.cancelAnimationFrame(runtime.rafId);
    runtime.rafId = 0;
  }
}

function renderFilterFrame() {
  const { stage, mediaElement, frameInner, filterCanvas } = runtime.elements;
  if (!stage || !mediaElement || !frameInner || !filterCanvas) {
    return;
  }

  const sourceSize = getMediaSize(mediaElement);
  if (!sourceSize.width || !sourceSize.height) {
    return;
  }

  const stageRect = stage.getBoundingClientRect();
  const innerRect = frameInner.getBoundingClientRect();
  if (!stageRect.width || !stageRect.height || !innerRect.width || !innerRect.height) {
    return;
  }

  const coverRect = getCoverRect(stageRect, sourceSize);
  const sourceRect = mapViewportToSourceRect(innerRect, coverRect, sourceSize);
  if (!sourceRect.width || !sourceRect.height) {
    return;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvasWidth = Math.max(24, Math.round(innerRect.width * dpr));
  const canvasHeight = Math.max(24, Math.round(innerRect.height * dpr));

  if (filterCanvas.width !== canvasWidth || filterCanvas.height !== canvasHeight) {
    filterCanvas.width = canvasWidth;
    filterCanvas.height = canvasHeight;
  }

  const sampleWidth = Math.max(28, Math.round(canvasWidth * 0.22));
  const sampleHeight = Math.max(28, Math.round(canvasHeight * 0.22));
  const bufferCanvas = runtime.bufferCanvas;
  const paintCanvas = runtime.paintCanvas;
  bufferCanvas.width = sampleWidth;
  bufferCanvas.height = sampleHeight;
  paintCanvas.width = sampleWidth;
  paintCanvas.height = sampleHeight;

  const bufferContext = bufferCanvas.getContext("2d", { willReadFrequently: true });
  const paintContext = paintCanvas.getContext("2d", { willReadFrequently: true });
  const outputContext = filterCanvas.getContext("2d");

  if (!bufferContext || !paintContext || !outputContext) {
    return;
  }

  bufferContext.clearRect(0, 0, sampleWidth, sampleHeight);
  bufferContext.imageSmoothingEnabled = true;
  bufferContext.filter = "saturate(1.08) contrast(1.02) brightness(1.05)";
  bufferContext.drawImage(
    mediaElement,
    sourceRect.x,
    sourceRect.y,
    sourceRect.width,
    sourceRect.height,
    0,
    0,
    sampleWidth,
    sampleHeight,
  );

  paintContext.clearRect(0, 0, sampleWidth, sampleHeight);
  paintContext.drawImage(bufferCanvas, 0, 0);

  const imageData = paintContext.getImageData(0, 0, sampleWidth, sampleHeight);
  applyWatercolorApproximation(imageData);
  paintContext.putImageData(imageData, 0, 0);

  outputContext.clearRect(0, 0, canvasWidth, canvasHeight);
  outputContext.imageSmoothingEnabled = true;
  outputContext.drawImage(paintCanvas, 0, 0, sampleWidth, sampleHeight, 0, 0, canvasWidth, canvasHeight);

  outputContext.save();
  outputContext.fillStyle = "rgba(255, 245, 235, 0.14)";
  outputContext.fillRect(0, 0, canvasWidth, canvasHeight);
  outputContext.globalAlpha = 0.12;
  outputContext.strokeStyle = "rgba(103, 128, 122, 0.38)";
  outputContext.lineWidth = Math.max(1, canvasWidth * 0.006);
  outputContext.beginPath();
  outputContext.moveTo(canvasWidth * 0.08, canvasHeight * 0.22);
  outputContext.bezierCurveTo(
    canvasWidth * 0.3,
    canvasHeight * 0.14,
    canvasWidth * 0.58,
    canvasHeight * 0.28,
    canvasWidth * 0.9,
    canvasHeight * 0.18,
  );
  outputContext.stroke();
  outputContext.restore();
}

function applyWatercolorApproximation(imageData) {
  const { data, width, height } = imageData;
  const source = new Uint8ClampedArray(data);
  const quantizeSteps = 5;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;
      let weightTotal = 0;

      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const sampleX = clamp(Math.round(x + offsetX), 0, width - 1);
          const sampleY = clamp(Math.round(y + offsetY), 0, height - 1);
          const index = (sampleY * width + sampleX) * 4;
          const weight = offsetX === 0 && offsetY === 0 ? 4 : 1;
          red += source[index] * weight;
          green += source[index + 1] * weight;
          blue += source[index + 2] * weight;
          alpha += source[index + 3] * weight;
          weightTotal += weight;
        }
      }

      let nextRed = red / weightTotal;
      let nextGreen = green / weightTotal;
      let nextBlue = blue / weightTotal;
      const nextAlpha = alpha / weightTotal;

      const luma = (nextRed + nextGreen + nextBlue) / 3;
      nextRed = luma + (nextRed - luma) * 1.24 + 8;
      nextGreen = luma + (nextGreen - luma) * 1.1 + 4;
      nextBlue = luma + (nextBlue - luma) * 0.92 + 10;

      const edgeIndex = (y * width + clamp(x + 1, 0, width - 1)) * 4;
      const edgeAmount =
        Math.abs(source[edgeIndex] - source[(y * width + x) * 4]) +
        Math.abs(source[edgeIndex + 1] - source[(y * width + x) * 4 + 1]) +
        Math.abs(source[edgeIndex + 2] - source[(y * width + x) * 4 + 2]);

      if (edgeAmount > 70) {
        nextRed *= 0.9;
        nextGreen *= 0.92;
        nextBlue *= 0.96;
      }

      const targetIndex = (y * width + x) * 4;
      data[targetIndex] = quantize(nextRed, quantizeSteps);
      data[targetIndex + 1] = quantize(nextGreen, quantizeSteps);
      data[targetIndex + 2] = quantize(nextBlue, quantizeSteps);
      data[targetIndex + 3] = nextAlpha;
    }
  }
}

function getMediaSize(mediaElement) {
  if (mediaElement instanceof HTMLImageElement) {
    return {
      width: mediaElement.naturalWidth,
      height: mediaElement.naturalHeight,
    };
  }

  return {
    width: mediaElement.videoWidth,
    height: mediaElement.videoHeight,
  };
}

function getCoverRect(containerRect, sourceSize) {
  const containerRatio = containerRect.width / containerRect.height;
  const sourceRatio = sourceSize.width / sourceSize.height;

  if (sourceRatio > containerRatio) {
    const height = containerRect.height;
    const width = height * sourceRatio;
    return {
      x: containerRect.left + (containerRect.width - width) / 2,
      y: containerRect.top,
      width,
      height,
    };
  }

  const width = containerRect.width;
  const height = width / sourceRatio;
  return {
    x: containerRect.left,
    y: containerRect.top + (containerRect.height - height) / 2,
    width,
    height,
  };
}

function mapViewportToSourceRect(targetRect, coverRect, sourceSize) {
  const relativeX = (targetRect.left - coverRect.x) / coverRect.width;
  const relativeY = (targetRect.top - coverRect.y) / coverRect.height;
  const relativeWidth = targetRect.width / coverRect.width;
  const relativeHeight = targetRect.height / coverRect.height;

  const x = clamp(relativeX * sourceSize.width, 0, sourceSize.width);
  const y = clamp(relativeY * sourceSize.height, 0, sourceSize.height);
  const width = clamp(relativeWidth * sourceSize.width, 1, sourceSize.width - x);
  const height = clamp(relativeHeight * sourceSize.height, 1, sourceSize.height - y);

  return { x, y, width, height };
}

function resolveCameraError(error) {
  if (!error) {
    return "打开相机失败，请稍后再试或改用相册。";
  }

  if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
    return "未获得相机权限，可从相册导入图片或视频继续创作。";
  }

  if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
    return "未检测到可用相机，请改用相册中的图片或视频。";
  }

  if (error.name === "NotReadableError" || error.name === "TrackStartError") {
    return "相机暂时被占用，请关闭其他应用后重试。";
  }

  return "打开相机失败，请稍后再试或改用相册。";
}

function quantize(value, steps) {
  const safeValue = clamp(Math.round(value), 0, 255);
  const scaled = Math.round((safeValue / 255) * (steps - 1));
  return (scaled / (steps - 1)) * 255;
}

function toPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

const STORAGE_KEY = "stampvlog_stamps";

function loadStamps() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStamp(stamp) {
  const stamps = loadStamps();
  stamps.unshift(stamp);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stamps));
    return true;
  } catch {
    return false;
  }
}

function deleteStamp(id) {
  const stamps = loadStamps().filter(s => s.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stamps));
  } catch {}
  return stamps;
}

async function stylizeFrame(imageData) {
  return imageData;
}

function generateStamp() {
  const { mediaElement, filterCanvas } = runtime.elements;
  if (!mediaElement || !filterCanvas) return null;

  const stampSize = 600;
  const padding = 28;
  const holeSize = 7;
  const holeGap = 18;
  const canvas = document.createElement("canvas");
  canvas.width = stampSize;
  canvas.height = stampSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#f6f1e8";
  ctx.fillRect(0, 0, stampSize, stampSize);

  ctx.fillStyle = "rgba(220, 228, 234, 0.9)";
  const drawHoles = (startX, startY, count, horizontal) => {
    for (let i = 0; i < count; i++) {
      const x = horizontal ? startX + i * holeGap : startX;
      const y = horizontal ? startY : startY + i * holeGap;
      ctx.beginPath();
      ctx.arc(x, y, holeSize, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const holeCount = Math.floor((stampSize - padding * 2) / holeGap);
  drawHoles(padding + holeGap / 2, padding / 2, holeCount, true);
  drawHoles(padding + holeGap / 2, stampSize - padding / 2, holeCount, true);
  drawHoles(padding / 2, padding + holeGap / 2, Math.floor((stampSize - padding * 2) / holeGap), false);
  drawHoles(stampSize - padding / 2, padding + holeGap / 2, Math.floor((stampSize - padding * 2) / holeGap), false);

  const inner = padding + 10;
  ctx.save();
  const shape = state.creator.frameShape || "square";
  if (shape === "circle") {
    ctx.beginPath();
    ctx.arc(stampSize / 2, stampSize / 2, (stampSize - inner * 2) / 2, 0, Math.PI * 2);
    ctx.clip();
  } else if (shape === "heart") {
    ctx.beginPath();
    const s = stampSize - inner * 2;
    const ox = inner, oy = inner;
    ctx.moveTo(ox + s * 0.5, oy + s * 0.88);
    ctx.bezierCurveTo(ox + s * 0.18, oy + s * 0.62, ox + s * 0.02, oy + s * 0.42, ox, oy + s * 0.28);
    ctx.bezierCurveTo(ox, oy + s * 0.14, ox + s * 0.1, oy + s * 0.04, ox + s * 0.22, oy);
    ctx.bezierCurveTo(ox + s * 0.36, oy, ox + s * 0.46, oy + s * 0.1, ox + s * 0.5, oy + s * 0.18);
    ctx.bezierCurveTo(ox + s * 0.54, oy + s * 0.1, ox + s * 0.64, oy, ox + s * 0.78, oy);
    ctx.bezierCurveTo(ox + s * 0.9, oy + s * 0.04, ox + s, oy + s * 0.14, ox + s, oy + s * 0.28);
    ctx.bezierCurveTo(ox + s * 0.98, oy + s * 0.42, ox + s * 0.82, oy + s * 0.62, ox + s * 0.5, oy + s * 0.88);
    ctx.closePath();
    ctx.clip();
  } else if (shape === "arch") {
    ctx.beginPath();
    const w = stampSize - inner * 2, h = stampSize - inner * 2;
    ctx.moveTo(inner, stampSize - inner);
    ctx.lineTo(inner, inner + w / 2);
    ctx.arc(stampSize / 2, inner + w / 2, w / 2, Math.PI, 0, false);
    ctx.lineTo(stampSize - inner, stampSize - inner);
    ctx.closePath();
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.roundRect(inner, inner, stampSize - inner * 2, stampSize - inner * 2, 14);
    ctx.clip();
  }
  ctx.drawImage(filterCanvas, inner, inner, stampSize - inner * 2, stampSize - inner * 2);
  ctx.restore();

  ctx.strokeStyle = "rgba(216, 200, 187, 0.5)";
  ctx.lineWidth = 1;
  if (shape === "circle") {
    ctx.beginPath();
    ctx.arc(stampSize / 2, stampSize / 2, (stampSize - inner * 2) / 2, 0, Math.PI * 2);
    ctx.stroke();
  } else if (shape === "arch") {
    ctx.beginPath();
    const w = stampSize - inner * 2;
    ctx.moveTo(inner, stampSize - inner);
    ctx.lineTo(inner, inner + w / 2);
    ctx.arc(stampSize / 2, inner + w / 2, w / 2, Math.PI, 0, false);
    ctx.lineTo(stampSize - inner, stampSize - inner);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.roundRect(inner, inner, stampSize - inner * 2, stampSize - inner * 2, shape === "heart" ? 0 : 14);
    ctx.stroke();
  }

  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  ctx.font = "12px Georgia, serif";
  ctx.fillStyle = "rgba(150, 130, 120, 0.7)";
  ctx.textAlign = "right";
  ctx.fillText(dateStr, stampSize - inner - 8, stampSize - inner - 10);
  ctx.textAlign = "left";
  ctx.font = "10px Georgia, serif";
  ctx.fillStyle = "rgba(180, 150, 140, 0.6)";
  ctx.fillText("STAMPVLOG", inner + 8, stampSize - inner - 10);

  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    image: canvas.toDataURL("image/png", 0.92),
    date: dateStr,
    location: `${state.location.city} · ${state.location.district}`,
    shape: shape,
    createdAt: Date.now(),
  };
}

function capturePhoto() {
  if (!runtime.elements.filterCanvas || !runtime.elements.mediaElement) {
    updateCreatorStatus("请先打开相机或导入图片。");
    return;
  }
  renderFilterFrame();
  const stamp = generateStamp();
  if (!stamp) {
    updateCreatorStatus("生成邮票失败，请重试。");
    return;
  }
  const ok = saveStamp(stamp);
  if (ok) {
    updateCreatorStatus("已保存到邮集！");
  } else {
    updateCreatorStatus("存储空间不足，请清理部分邮集后重试。");
  }
}

function toggleRecording() {
  if (runtime.isRecording) {
    stopRecording();
    return;
  }
  const { mediaElement } = runtime.elements;
  if (!mediaElement || !(mediaElement instanceof HTMLVideoElement)) {
    updateCreatorStatus("录像仅支持相机或视频模式。");
    return;
  }
  if (!runtime.stream) {
    const captureStream = mediaElement.captureStream ? mediaElement.captureStream(24) : null;
    if (!captureStream) {
      updateCreatorStatus("当前浏览器不支持录像功能。");
      return;
    }
    try {
      runtime.recorder = new MediaRecorder(captureStream, { mimeType: "video/webm" });
    } catch {
      updateCreatorStatus("当前浏览器不支持录像功能。");
      return;
    }
  } else {
    try {
      runtime.recorder = new MediaRecorder(runtime.stream, { mimeType: "video/webm" });
    } catch {
      updateCreatorStatus("当前浏览器不支持录像功能。");
      return;
    }
  }

  const chunks = [];
  runtime.recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  runtime.recorder.onstop = () => {
    runtime.isRecording = false;
    const blob = new Blob(chunks, { type: "video/webm" });
    const url = URL.createObjectURL(blob);
    const stamp = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      videoUrl: url,
      date: new Date().toLocaleDateString("zh-CN"),
      location: `${state.location.city} · ${state.location.district}`,
      shape: state.creator.frameShape || "square",
      createdAt: Date.now(),
      isVideo: true,
    };
    const ok = saveStamp(stamp);
    updateCreatorStatus(ok ? "录像已保存到邮集！" : "存储空间不足。");
    updateRecordingUI();
  };
  runtime.recorder.start();
  runtime.isRecording = true;
  updateCreatorStatus("正在录像…点击停止。");
  updateRecordingUI();
}

function stopRecording() {
  if (runtime.recorder && runtime.isRecording) {
    runtime.recorder.stop();
  }
}

function updateRecordingUI() {
  const btn = app.querySelector("[data-record]");
  if (!btn) return;
  btn.classList.toggle("is-recording", runtime.isRecording);
  const label = btn.querySelector("span:last-child");
  if (label) label.textContent = runtime.isRecording ? "停止" : "录像";
}

function galleryIcon() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4.5" y="6" width="15" height="12" rx="2.5"></rect>
      <circle cx="9" cy="10" r="1.6"></circle>
      <path d="M7 16l3.4-3.6a1 1 0 0 1 1.48 0L14 14.7l1.42-1.54a1 1 0 0 1 1.47 0L19 16"></path>
    </svg>
  `;
}

function sunIcon() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3.5"></circle>
      <path d="M12 2.5v3M12 18.5v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2.5 12h3M18.5 12h3M4.9 19.1l2.1-2.1M17 7l2.1-2.1"></path>
    </svg>
  `;
}

function bookIcon() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6.5A2.5 2.5 0 0 1 8.5 4H18v14H8.5A2.5 2.5 0 0 0 6 20.5z"></path>
      <path d="M18 4h1a1 1 0 0 1 1 1v14H8.5A2.5 2.5 0 0 0 6 21"></path>
      <path d="M11 7.5h4"></path>
    </svg>
  `;
}

function cameraIcon() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.5 7.5 10 5h4l1.5 2.5H18A2 2 0 0 1 20 9.5v7A2 2 0 0 1 18 18.5H6A2 2 0 0 1 4 16.5v-7A2 2 0 0 1 6 7.5z"></path>
      <circle cx="12" cy="12.5" r="3.1"></circle>
    </svg>
  `;
}

function sparkleIcon() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 3 1.6 4.2L18 8.8l-4.4 1.6L12 15l-1.6-4.6L6 8.8l4.4-1.6z"></path>
      <path d="m18 14 .9 2.2L21 17l-2.1.8L18 20l-.9-2.2L15 17l2.1-.8z"></path>
    </svg>
  `;
}

function closeIcon() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6 18 18"></path>
      <path d="M18 6 6 18"></path>
    </svg>
  `;
}
