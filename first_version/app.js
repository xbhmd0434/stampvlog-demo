const sceneCanvas = document.querySelector("#sceneCanvas");
const sceneCtx = sceneCanvas.getContext("2d");
const stampCanvas = document.querySelector("#stampCanvas");
const stampCtx = stampCanvas.getContext("2d");

const uploadInput = document.querySelector("#uploadInput");
const customLabelInput = document.querySelector("#customLabelInput");
const retakeButton = document.querySelector("#retakeButton");
const stampButton = document.querySelector("#stampButton");
const downloadButton = document.querySelector("#downloadButton");
const actionsPanel = document.querySelector(".actions");
const statusKicker = document.querySelector("#statusKicker");
const statusText = document.querySelector("#statusText");
const progressBar = document.querySelector("#progressBar");
const sceneNote = document.querySelector("#sceneNote");
const focusGuide = document.querySelector("#focusGuide");
const resizeHandle = document.querySelector("#resizeHandle");
const metaLocation = document.querySelector("#metaLocation");
const metaTheme = document.querySelector("#metaTheme");
const metaDate = document.querySelector("#metaDate");
const fileMode = document.querySelector("#fileMode");
const liveChip = document.querySelector("#liveChip");
const uploadHint = document.querySelector("#uploadHint");

const CANVAS_W = 1080;
const CANVAS_H = 1920;
const MAX_LIVE_FRAMES = 8;
const MAX_FRAME_SIZE = 1024;

const state = {
  sourceImage: null,
  sourceRect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
  sourceMode: "demo",
  viewMode: "selecting",
  customLabel: "TRAVEL VLOG",
  generated: false,
  generatedStampImage: null,
  generatedImageFrame: { x: 0, y: 0, w: 1, h: 1 },
  liveFrames: [],
  liveResult: null,
  uploadSummary: "等待上传",
  focus: { x: 250, y: 470, w: 580, h: 780 },
  meta: {
    location: "CITY WALK",
    theme: "FOCUS STAMP",
    date: "2026.05",
  },
  style: {
    palette: {
      primary: "#d95d39",
      secondary: "#245c73",
      paper: "#f7f3ec",
      accent: "#b43c2f",
    },
    intensity: 0.28,
    postmark: "FOCUS",
  },
};

const interaction = {
  mode: null,
  pointerId: null,
  startX: 0,
  startY: 0,
  startFocus: null,
};

function setStatus(kicker, text, progress) {
  statusKicker.textContent = kicker;
  statusText.textContent = text;
  progressBar.style.width = `${progress}%`;
}

function setBusy(isBusy) {
  stampButton.disabled = isBusy;
  uploadInput.disabled = isBusy;
  retakeButton.disabled = isBusy || state.viewMode !== "result";
  downloadButton.disabled = isBusy || !state.generated;
}

function syncMeta() {
  const label = stampLabel();
  metaLocation.textContent = state.sourceMode === "demo" ? state.meta.location : label;
  metaTheme.textContent = state.sourceMode === "live" ? "LIVE SEQUENCE" : state.meta.theme;
  metaDate.textContent = state.sourceMode === "demo" ? state.meta.date : "Uploaded";
  fileMode.textContent = state.uploadSummary;
  liveChip.textContent = state.sourceMode === "live" ? "Live Sequence" : "Live Memory";
  const dot = document.createElement("i");
  liveChip.prepend(dot);
  customLabelInput.value = state.customLabel;
}

function updateActionButtons() {
  const isGenerating = state.viewMode === "generating";
  const isResult = state.viewMode === "result";
  actionsPanel.dataset.mode = isResult ? "result" : "selecting";
  stampButton.hidden = isResult;
  stampButton.style.display = isResult ? "none" : "";
  retakeButton.disabled = !isResult || isGenerating;
  downloadButton.disabled = !state.generated || isGenerating;
  stampButton.disabled = isGenerating;
}

function stampLabel() {
  return String(state.customLabel || "TRAVEL VLOG")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase()
    .slice(0, 22);
}

function canvasPointFromClient(clientX, clientY) {
  const rect = sceneCanvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * CANVAS_W,
    y: ((clientY - rect.top) / rect.height) * CANVAS_H,
  };
}

function displayRectFromFocus() {
  const rect = sceneCanvas.getBoundingClientRect();
  return {
    left: (state.focus.x / CANVAS_W) * rect.width,
    top: (state.focus.y / CANVAS_H) * rect.height,
    width: (state.focus.w / CANVAS_W) * rect.width,
    height: (state.focus.h / CANVAS_H) * rect.height,
  };
}

function activeFocusBounds() {
  if (state.sourceImage && state.sourceRect) return state.sourceRect;
  return { x: 24, y: 170, w: CANVAS_W - 48, h: CANVAS_H - 560 };
}

function clampFocus(nextFocus) {
  const bounds = activeFocusBounds();
  const minW = Math.min(260, bounds.w);
  const minH = Math.min(320, bounds.h);
  const w = Math.min(bounds.w, Math.max(minW, nextFocus.w));
  const h = Math.min(bounds.h, Math.max(minH, nextFocus.h));
  const x = Math.min(bounds.x + bounds.w - w, Math.max(bounds.x, nextFocus.x));
  const y = Math.min(bounds.y + bounds.h - h, Math.max(bounds.y, nextFocus.y));
  return { x, y, w, h };
}

function syncFocusGuide() {
  focusGuide.style.display = state.viewMode === "selecting" ? "" : "none";
  const rect = displayRectFromFocus();
  focusGuide.style.left = `${rect.left}px`;
  focusGuide.style.top = `${rect.top}px`;
  focusGuide.style.width = `${rect.width}px`;
  focusGuide.style.height = `${rect.height}px`;
  focusGuide.style.transform = "none";
}

function containImageRect(image, x, y, w, h) {
  const ratio = image.width / image.height;
  const targetRatio = w / h;
  let dw = w;
  let dh = h;
  let dx = x;
  let dy = y;

  if (ratio > targetRatio) {
    dh = w / ratio;
    dy = y + (h - dh) / 2;
  } else {
    dw = h * ratio;
    dx = x + (w - dw) / 2;
  }

  return { x: dx, y: dy, w: dw, h: dh };
}

function drawImageContain(ctx, image, x, y, w, h) {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#171717");
  bg.addColorStop(1, "#0f1116");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const rect = containImageRect(image, x, y, w, h);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.24)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
  return rect;
}

function drawSceneBase(ctx) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  if (state.sourceImage) {
    const rect = drawImageContain(ctx, state.sourceImage, 0, 0, CANVAS_W, CANVAS_H);
    if (ctx === sceneCtx) {
      state.sourceRect = rect;
      state.focus = clampFocus(state.focus);
    }
    addGrain(ctx, 0.045, CANVAS_W, CANVAS_H);
    return;
  }

  drawDefaultScene(ctx);
}

function drawDefaultScene(ctx) {
  const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  sky.addColorStop(0, "#f7d3a2");
  sky.addColorStop(0.44, "#ef9d68");
  sky.addColorStop(0.86, "#245c73");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.fillStyle = "rgba(255,255,255,0.34)";
  for (let i = 0; i < 18; i += 1) {
    ctx.beginPath();
    ctx.ellipse(70 + i * 64, 160 + Math.sin(i) * 36, 70, 16, -0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  drawBuilding(ctx, -40, 720, 260, 820, "#315363", "#f3cd86");
  drawBuilding(ctx, 210, 620, 320, 920, "#1f3a48", "#e7b760");
  drawBuilding(ctx, 635, 760, 350, 780, "#2c5b6b", "#efd18f");
  drawBuilding(ctx, 520, 900, 200, 650, "#253f4b", "#e8ad54");

  ctx.fillStyle = "#222f38";
  ctx.beginPath();
  ctx.moveTo(0, 1490);
  ctx.lineTo(CANVAS_W, 1340);
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.lineTo(0, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#f3d8b0";
  ctx.lineWidth = 9;
  ctx.setLineDash([70, 52]);
  ctx.beginPath();
  ctx.moveTo(0, 1615);
  ctx.lineTo(CANVAS_W, 1650);
  ctx.stroke();
  ctx.setLineDash([]);

  drawTram(ctx, 230, 1210);
  drawTree(ctx, 132, 1090, 1.15);
  drawTree(ctx, 860, 1040, 1.3);
  drawPerson(ctx, 220, 1460, "#c44536");
  drawPerson(ctx, 720, 1425, "#f7f3ec");
  addGrain(ctx, 0.08, CANVAS_W, CANVAS_H);
}

function drawBuilding(ctx, x, y, w, h, color, light) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = light;
  for (let row = y + 54; row < y + h - 70; row += 78) {
    for (let col = x + 34; col < x + w - 30; col += 64) {
      ctx.globalAlpha = 0.62 + seededNoise(row + col) * 0.22;
      ctx.fillRect(col, row, 30, 42);
    }
  }
  ctx.globalAlpha = 1;
}

function drawTram(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#d8b45f";
  ctx.fillRect(0, 0, 470, 246);
  ctx.fillStyle = "#a5362e";
  ctx.fillRect(0, 0, 470, 36);
  ctx.fillRect(0, 208, 470, 38);
  ctx.fillStyle = "#f7f3ec";
  [28, 138, 248, 358].forEach((winX) => ctx.fillRect(winX, 60, 82, 96));
  ctx.strokeStyle = "#171717";
  ctx.lineWidth = 11;
  ctx.strokeRect(0, 0, 470, 246);
  ctx.fillStyle = "#171717";
  ctx.beginPath();
  ctx.arc(82, 250, 35, 0, Math.PI * 2);
  ctx.arc(372, 250, 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTree(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#875c35";
  ctx.fillRect(-12, 84, 24, 260);
  ctx.fillStyle = "#245c73";
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.ellipse(Math.sin(i) * 34, i * 24, 92 - i * 6, 58, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPerson(ctx, x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#2d2a26";
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-18, 32, 36, 100);
  ctx.strokeStyle = "#2d2a26";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-8, 130);
  ctx.lineTo(-32, 205);
  ctx.moveTo(12, 130);
  ctx.lineTo(34, 205);
  ctx.stroke();
  ctx.restore();
}

function seededNoise(seed) {
  return (Math.sin(seed * 12.9898) * 43758.5453) % 1;
}

function renderFrame(targetCtx = sceneCtx, includeUiResult = true) {
  drawSceneBase(targetCtx);

  if (state.generated && includeUiResult) {
    targetCtx.save();
    targetCtx.fillStyle = "rgba(0,0,0,0.24)";
    targetCtx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    targetCtx.restore();
    drawStampAtFocus(targetCtx);
  }

  if (targetCtx === sceneCtx) syncFocusGuide();
}

function createStampPath(x, y, w, h) {
  const edge = Math.min(w, h);
  const tooth = Math.max(4, Math.min(8, Math.round(edge * 0.016)));
  const gap = Math.max(tooth * 2.1, Math.round(edge * 0.05));
  const path = new Path2D();
  path.moveTo(x + tooth, y);
  for (let px = x + tooth; px < x + w - tooth; px += gap) path.arc(px, y, tooth, Math.PI, 0, true);
  for (let py = y + tooth; py < y + h - tooth; py += gap) path.arc(x + w, py, tooth, -Math.PI / 2, Math.PI / 2);
  for (let px = x + w - tooth; px > x + tooth; px -= gap) path.arc(px, y + h, tooth, 0, Math.PI, true);
  for (let py = y + h - tooth; py > y + tooth; py -= gap) path.arc(x, py, tooth, Math.PI / 2, -Math.PI / 2);
  path.closePath();
  return path;
}

function drawStampAtFocus(ctx) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.16)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  composeFocusStamp(ctx, state.focus.x, state.focus.y, state.focus.w, state.focus.h);
  ctx.restore();
}

function composeFocusStamp(ctx, x, y, w, h) {
  const edge = Math.min(w, h);
  const path = createStampPath(x, y, w, h);
  const inset = Math.max(10, Math.round(edge * 0.03));
  const headerH = Math.max(36, Math.round(h * 0.1));
  const footerH = Math.max(42, Math.round(h * 0.12));

  ctx.save();
  ctx.clip(path);
  drawFocusCrop(ctx, x, y, w, h);
  if (state.generatedStampImage) {
    applyGeneratedStampFinish(ctx, x, y, w, h);
  } else {
    applyStampStyle(ctx, x, y, w, h);
  }
  ctx.fillStyle = "rgba(247,243,236,0.24)";
  ctx.fillRect(x + inset, y + inset, w - inset * 2, headerH);
  ctx.fillStyle = "rgba(247,243,236,0.12)";
  ctx.fillRect(x + inset, y + h - footerH - inset, w - inset * 2, footerH);
  ctx.strokeStyle = "rgba(255,255,255,0.34)";
  ctx.lineWidth = Math.max(1, Math.round(edge * 0.003));
  ctx.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  addPaperTexture(ctx, x, y, w, h, 0.06);
  drawStampText(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2);
  drawStampValue(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2);
  drawPostmark(ctx, x + w - Math.max(62, w * 0.16), y + Math.max(54, h * 0.18), edge);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "#f7f3ec";
  ctx.globalAlpha = state.generatedStampImage ? 0.74 : 0.68;
  ctx.lineWidth = Math.max(1, Math.round(edge * 0.004));
  ctx.stroke(path);
  ctx.restore();
}

function drawFocusCrop(ctx, x, y, w, h) {
  if (state.generatedStampImage) {
    const frame = state.generatedImageFrame || { x: 0, y: 0, w: 1, h: 1 };
    const sx = Math.max(0, Math.round(state.generatedStampImage.width * frame.x));
    const sy = Math.max(0, Math.round(state.generatedStampImage.height * frame.y));
    const sw = Math.max(1, Math.round(state.generatedStampImage.width * frame.w));
    const sh = Math.max(1, Math.round(state.generatedStampImage.height * frame.h));
    ctx.drawImage(state.generatedStampImage, sx, sy, sw, sh, x, y, w, h);
    return;
  }

  const temp = document.createElement("canvas");
  temp.width = CANVAS_W;
  temp.height = CANVAS_H;
  const tempCtx = temp.getContext("2d");
  drawSceneBase(tempCtx);
  const f = state.focus;
  ctx.drawImage(temp, f.x, f.y, f.w, f.h, x, y, w, h);
}

function applyStampStyle(ctx, x, y, w, h) {
  const { palette, intensity } = state.style;
  ctx.save();
  ctx.globalCompositeOperation = "color";
  ctx.globalAlpha = intensity;
  ctx.fillStyle = palette.primary;
  ctx.fillRect(x, y, w * 0.58, h);
  ctx.fillStyle = palette.secondary;
  ctx.fillRect(x + w * 0.42, y, w * 0.58, h);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = Math.min(0.28, intensity * 0.7);
  ctx.fillStyle = palette.paper;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.28 + intensity * 0.45;
  ctx.lineWidth = 8;
  for (let i = 0; i < 9; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x - 20, y + i * (h / 8));
    ctx.lineTo(x + w + 20, y + i * (h / 8) - 24);
    ctx.stroke();
  }
  ctx.restore();
}

function applyGeneratedStampFinish(ctx, x, y, w, h) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = 0.035;
  ctx.fillStyle = state.style.palette.paper;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawStampText(ctx, x, y, w, h) {
  const { palette } = state.style;
  ctx.fillStyle = "#2d2a26";
  ctx.textBaseline = "alphabetic";
  ctx.font = "800 24px 'Gill Sans', 'Trebuchet MS', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(state.meta.date || "2026.05", x + 22, y + 30);

  ctx.textAlign = "right";
  ctx.font = "900 22px 'Gill Sans', 'Trebuchet MS', sans-serif";
  ctx.fillText(state.sourceMode === "demo" ? state.meta.theme : stampLabel(), x + w - 22, y + 30);

  ctx.textAlign = "left";
  ctx.font = "900 30px 'Gill Sans', 'Trebuchet MS', sans-serif";
  ctx.fillStyle = palette.secondary;
  ctx.fillText(state.sourceMode === "demo" ? state.meta.location : "LIVE MEMORY", x + 22, y + h - 18);
}

function drawStampValue(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = "#2d2a26";
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.font = "900 48px Georgia, serif";
  ctx.fillText("520", x + w - 18, y + h - 22);
  ctx.font = "800 14px 'Gill Sans', 'Trebuchet MS', sans-serif";
  ctx.fillText("STAMPVLOG", x + w - 18, y + h - 4);
  ctx.restore();
}

function drawPostmark(ctx, x, y, edge) {
  const outerRadius = Math.max(34, Math.round(edge * 0.14));
  const innerRadius = Math.max(24, Math.round(outerRadius * 0.74));
  const tailStart = Math.round(outerRadius * 1.2);
  const tailEnd = Math.round(outerRadius * 2.6);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-13 * Math.PI) / 180);
  ctx.globalAlpha = 0.58;
  ctx.strokeStyle = state.style.palette.accent;
  ctx.fillStyle = state.style.palette.accent;
  ctx.lineWidth = Math.max(3, Math.round(edge * 0.008));
  ctx.beginPath();
  ctx.arc(0, 0, outerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `900 ${Math.max(10, Math.round(edge * 0.038))}px 'Gill Sans', 'Trebuchet MS', sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(state.style.postmark, 0, -Math.max(4, Math.round(edge * 0.016)));
  ctx.font = `800 ${Math.max(9, Math.round(edge * 0.03))}px 'Gill Sans', 'Trebuchet MS', sans-serif`;
  ctx.fillText("STAMP", 0, Math.max(11, Math.round(edge * 0.034)));
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(tailStart, -Math.round(edge * 0.06) + i * Math.round(edge * 0.036));
    ctx.lineTo(tailEnd, -Math.round(edge * 0.09) + i * Math.round(edge * 0.036));
    ctx.stroke();
  }
  ctx.restore();
}

function addPaperTexture(ctx, x, y, w, h, alpha = 0.08) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#d8cbb3";
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.11;
  for (let i = 0; i < 1000; i += 1) {
    ctx.fillStyle = Math.random() > 0.5 ? "#ffffff" : "#171717";
    ctx.fillRect(x + Math.random() * w, y + Math.random() * h, 1.2, 1.2);
  }
  ctx.restore();
}

function addGrain(ctx, alpha, w, h) {
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 2000; i += 1) {
    ctx.fillStyle = Math.random() > 0.5 ? "#ffffff" : "#171717";
    ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  }
  ctx.restore();
}

function labelFromFileName(fileName = "") {
  const label = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  return (label || "TRAVEL VLOG").toUpperCase().slice(0, 22);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片读取失败，请换 JPG/PNG/WebP 或同时上传 Live Photo 的视频文件。"));
    image.src = src;
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("文件读取失败。"));
    reader.readAsDataURL(file);
  });
}

function isVideoFile(file) {
  return file.type.startsWith("video/") || /\.(mov|mp4|m4v)$/i.test(file.name);
}

function isImageFile(file) {
  return file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(file.name);
}

function defaultFocusFromImageRect(imageRect, image) {
  const ratio = image.width / image.height;
  const widthRatio = ratio >= 1.3 ? 0.76 : 0.72;
  const heightRatio = ratio <= 0.8 ? 0.42 : 0.46;
  return clampFocus({
    x: imageRect.x + (imageRect.w * (1 - widthRatio)) / 2,
    y: imageRect.y + imageRect.h * 0.06,
    w: imageRect.w * widthRatio,
    h: imageRect.h * heightRatio,
  });
}

function applyLoadedImage(image, fileName, mode, frameCount = 0) {
  state.sourceImage = image;
  state.sourceMode = mode;
  state.viewMode = "selecting";
  state.customLabel = labelFromFileName(fileName);
  state.sourceRect = containImageRect(image, 0, 0, CANVAS_W, CANVAS_H);
  state.focus = defaultFocusFromImageRect(state.sourceRect, image);
  state.generated = false;
  state.generatedStampImage = null;
  state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
  state.liveResult = null;
  state.uploadSummary = mode === "live" ? `${frameCount} 帧实况` : "单张图片";
  state.meta = {
    location: state.customLabel,
    theme: mode === "live" ? "LIVE SEQUENCE" : "FOCUS STAMP",
    date: new Date().toISOString().slice(0, 7).replace("-", "."),
  };

  syncMeta();
  renderFrame();
  syncFocusGuide();
  stampCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  setStatus("Ready", mode === "live" ? "实况帧已就绪，框选主体后生成" : "照片已进入取景器", 0);
  sceneNote.textContent = "拖动或缩放框，选出要做成邮票的重点";
  uploadHint.textContent =
    mode === "live"
      ? "已识别为实况素材：生成时会把框选区域逐帧发给后端。"
      : "普通图片模式：生成一张可保存的邮票封面。";
  updateActionButtons();
}

async function extractFramesFromVideo(file, count = MAX_LIVE_FRAMES) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error("视频读取失败，请确认 MOV/MP4 编码可被浏览器播放。"));
    });

    const duration = Math.max(0.1, video.duration || 0.1);
    const frameCount = Math.max(2, Math.min(count, Math.ceil(duration * 3)));
    const frames = [];
    const canvas = document.createElement("canvas");
    const ratio = video.videoWidth / video.videoHeight || 1;
    canvas.width = ratio >= 1 ? MAX_FRAME_SIZE : Math.round(MAX_FRAME_SIZE * ratio);
    canvas.height = ratio >= 1 ? Math.round(MAX_FRAME_SIZE / ratio) : MAX_FRAME_SIZE;
    const ctx = canvas.getContext("2d");

    for (let i = 0; i < frameCount; i += 1) {
      const time = frameCount === 1 ? 0 : (duration * i) / (frameCount - 1);
      await seekVideo(video, Math.min(duration - 0.04, Math.max(0, time)));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push({
        index: i,
        key: `f${String(i).padStart(3, "0")}`,
        imageBase64: canvas.toDataURL("image/jpeg", 0.9),
      });
    }

    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function seekVideo(video, time) {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("抽帧失败，请换一个视频文件。"));
    };
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = time;
  });
}

async function handleUpload(files) {
  const list = Array.from(files || []);
  if (!list.length) return;

  setBusy(true);
  setStatus("Loading", "正在读取上传素材", 18);
  sceneNote.textContent = "正在识别图片和实况视频";

  try {
    const videoFile = list.find(isVideoFile);
    const imageFile = list.find((file) => isImageFile(file) && !isVideoFile(file));

    if (videoFile) {
      const frames = await extractFramesFromVideo(videoFile);
      state.liveFrames = frames;
      const previewImage = await loadImage(frames[Math.floor(frames.length / 2)].imageBase64);
      applyLoadedImage(previewImage, imageFile?.name || videoFile.name, "live", frames.length);
      setStatus("Ready", `已抽取 ${frames.length} 帧实况素材`, 0);
      return;
    }

    if (imageFile) {
      const dataUrl = await fileToDataUrl(imageFile);
      const image = await loadImage(dataUrl);
      state.liveFrames = [];
      applyLoadedImage(image, imageFile.name, "image", 0);
      return;
    }

    throw new Error("没有找到可用的图片或视频文件。");
  } catch (error) {
    setStatus("Upload Error", "素材读取失败", 0);
    sceneNote.textContent = error.message;
  } finally {
    setBusy(false);
    updateActionButtons();
  }
}

function cropCurrentFocusFromSource(options = {}) {
  const { squarePad = false, maxSize = 1280, image = state.sourceImage } = options;
  if (!image) return null;

  const sourceRect = state.sourceRect;
  const scaleX = image.width / sourceRect.w;
  const scaleY = image.height / sourceRect.h;
  const cropX = Math.max(0, Math.round((state.focus.x - sourceRect.x) * scaleX));
  const cropY = Math.max(0, Math.round((state.focus.y - sourceRect.y) * scaleY));
  const cropW = Math.min(image.width - cropX, Math.max(1, Math.round(state.focus.w * scaleX)));
  const cropH = Math.min(image.height - cropY, Math.max(1, Math.round(state.focus.h * scaleY)));
  const baseW = squarePad ? Math.max(cropW, cropH) : cropW;
  const baseH = squarePad ? Math.max(cropW, cropH) : cropH;
  const scale = Math.min(maxSize / baseW, maxSize / baseH, 1);
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(baseW * scale));
  output.height = Math.max(1, Math.round(baseH * scale));
  const outputCtx = output.getContext("2d");
  const drawW = Math.round(cropW * scale);
  const drawH = Math.round(cropH * scale);
  const offsetX = squarePad ? (output.width - drawW) / 2 : 0;
  const offsetY = squarePad ? (output.height - drawH) / 2 : 0;

  outputCtx.fillStyle = "#f4f1ea";
  outputCtx.fillRect(0, 0, output.width, output.height);
  outputCtx.drawImage(image, cropX, cropY, cropW, cropH, Math.round(offsetX), Math.round(offsetY), drawW, drawH);

  return {
    imageBase64: output.toDataURL("image/jpeg", 0.92),
    contentFrame: {
      x: output.width ? offsetX / output.width : 0,
      y: output.height ? offsetY / output.height : 0,
      w: output.width ? drawW / output.width : 1,
      h: output.height ? drawH / output.height : 1,
    },
  };
}

async function createLivePayloadFrames() {
  const frames = [];
  for (const frame of state.liveFrames) {
    const image = await loadImage(frame.imageBase64);
    const originalImage = state.sourceImage;
    const originalRect = state.sourceRect;
    state.sourceImage = image;
    state.sourceRect = containImageRect(image, 0, 0, CANVAS_W, CANVAS_H);
    const payload = cropCurrentFocusFromSource({ squarePad: true, maxSize: 1024, image });
    state.sourceImage = originalImage;
    state.sourceRect = originalRect;
    frames.push({
      index: frame.index,
      key: frame.key,
      imageBase64: payload.imageBase64,
    });
  }
  return frames;
}

function applyAnalyzedMeta(meta) {
  if (!meta) return;
  state.meta = {
    ...state.meta,
    location: meta.location || state.meta.location,
    theme: meta.theme || state.meta.theme,
    date: meta.date || state.meta.date,
  };
  state.style = {
    ...state.style,
    palette: {
      ...state.style.palette,
      ...(meta.palette || {}),
    },
    intensity: meta.intensity || state.style.intensity,
    postmark: meta.postmark || state.style.postmark,
  };
  if (meta.note) sceneNote.textContent = meta.note;
  syncMeta();
}

async function analyzeStamp(imageBase64) {
  const response = await fetch("/api/analyze-stamp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64, focus: state.focus, date: state.meta.date }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "分析接口失败。");
  return payload;
}

async function generateStampArtwork(imageBase64) {
  const response = await fetch("/api/generate-stamp-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64,
      style:
        "Hand-painted modern Matisse inspired postage-stamp illustration, flat gouache and paper-cut feeling, bold simplified shapes, elegant contour lines, decorative color blocks, poetic travel-poster mood, preserve framing and subject placement inside the centered crop",
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "图片生成接口失败。");
  return payload;
}

async function generateLiveSequence(frames) {
  const response = await fetch("/api/generate-live-stamp-sequence", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fps: 8,
      analyzeFirstFrame: true,
      style:
        "Hand-painted modern Matisse inspired live-photo postage illustration, keep the same crop, subject placement, camera angle, and visual continuity across frames. No text, no logo, no stamp border.",
      frames,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "实况序列接口失败。");
  return payload;
}

async function stampIt() {
  state.viewMode = "generating";
  state.generated = false;
  state.generatedStampImage = null;
  state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
  state.liveResult = null;
  setBusy(true);
  updateActionButtons();
  renderFrame();

  try {
    if (state.sourceMode === "live" && state.liveFrames.length) {
      setStatus("Cropping", "正在逐帧裁切取景框", 24);
      const frames = await createLivePayloadFrames();
      setStatus("Live AI", `正在处理 ${frames.length} 帧实况图`, 62);
      const result = await generateLiveSequence(frames);
      state.liveResult = result;
      applyAnalyzedMeta(result.meta);
      const cover = result.frames?.[Math.floor(result.frames.length / 2)] || result.frames?.[0];
      if (cover?.imageBase64) {
        state.generatedStampImage = await loadImage(cover.imageBase64);
        state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
      }
      sceneNote.textContent = `实况序列已返回 ${result.frameCount || frames.length} 帧，可继续做动态合成`;
    } else {
      setStatus("Detecting", "正在读取框选区域", 22);
      const payload = cropCurrentFocusFromSource({ squarePad: true });
      try {
        const meta = await analyzeStamp(payload.imageBase64);
        applyAnalyzedMeta(meta);
      } catch (error) {
        sceneNote.textContent = error.message;
      }
      setStatus("Drawing", "正在重绘邮票主体", 68);
      try {
        const artwork = await generateStampArtwork(payload.imageBase64);
        state.generatedStampImage = await loadImage(artwork.imageBase64);
        state.generatedImageFrame = payload.contentFrame;
        sceneNote.textContent = `AI 结果已返回：${artwork.model || "Wan"}`;
      } catch (error) {
        sceneNote.textContent = `${error.message}，已使用本地邮票效果。`;
      }
    }

    state.generated = true;
    state.viewMode = "result";
    renderFrame(sceneCtx, true);
    renderFrame(stampCtx, true);
    setStatus("Ready", state.sourceMode === "live" ? "实况邮票封面已生成" : "邮票封面已生成", 100);
  } catch (error) {
    state.generated = true;
    state.viewMode = "result";
    renderFrame(sceneCtx, true);
    renderFrame(stampCtx, true);
    setStatus("Local Mode", "后端暂不可用，已生成本地预览", 100);
    sceneNote.textContent = error.message;
  } finally {
    setBusy(false);
    updateActionButtons();
  }
}

function restartSelection() {
  state.viewMode = "selecting";
  state.generated = false;
  state.generatedStampImage = null;
  state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
  state.liveResult = null;
  setStatus("Ready", "调整取景框后重新生成", 0);
  sceneNote.textContent = "拖动或缩放框，选出要做成邮票的重点";
  renderFrame();
  syncFocusGuide();
  updateActionButtons();
}

function exportStill() {
  if (!state.generated) return;
  const link = document.createElement("a");
  link.download = state.sourceMode === "live" ? `stampvlog-live-cover-${Date.now()}.png` : `stampvlog-focus-${Date.now()}.png`;
  link.href = stampCanvas.toDataURL("image/png");
  link.click();
}

uploadInput.addEventListener("change", (event) => {
  handleUpload(event.target.files);
  event.target.value = "";
});

customLabelInput.addEventListener("input", () => {
  state.customLabel = customLabelInput.value.toUpperCase().slice(0, 22) || "TRAVEL VLOG";
  syncMeta();
  renderFrame();
});

stampButton.addEventListener("click", stampIt);
retakeButton.addEventListener("click", restartSelection);
downloadButton.addEventListener("click", exportStill);

focusGuide.addEventListener("pointerdown", (event) => {
  if (state.viewMode !== "selecting") return;
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();

  interaction.mode = event.target === resizeHandle ? "resize" : "drag";
  interaction.pointerId = event.pointerId;
  interaction.startX = event.clientX;
  interaction.startY = event.clientY;
  interaction.startFocus = { ...state.focus };
  focusGuide.setPointerCapture(event.pointerId);
  focusGuide.classList.toggle("is-dragging", interaction.mode === "drag");
  focusGuide.classList.toggle("is-resizing", interaction.mode === "resize");
  sceneNote.textContent = interaction.mode === "drag" ? "移动主体框" : "缩放主体框";
});

focusGuide.addEventListener("pointermove", (event) => {
  if (state.viewMode !== "selecting") return;
  if (interaction.pointerId !== event.pointerId || !interaction.mode) return;
  event.preventDefault();

  const start = canvasPointFromClient(interaction.startX, interaction.startY);
  const current = canvasPointFromClient(event.clientX, event.clientY);
  const dx = current.x - start.x;
  const dy = current.y - start.y;

  if (interaction.mode === "drag") {
    state.focus = clampFocus({
      ...interaction.startFocus,
      x: interaction.startFocus.x + dx,
      y: interaction.startFocus.y + dy,
    });
  } else {
    state.focus = clampFocus({
      ...interaction.startFocus,
      w: interaction.startFocus.w + dx,
      h: interaction.startFocus.h + dy,
    });
  }

  syncFocusGuide();
});

function endFocusInteraction(event) {
  if (interaction.pointerId !== event.pointerId) return;
  interaction.mode = null;
  interaction.pointerId = null;
  interaction.startFocus = null;
  focusGuide.classList.remove("is-dragging", "is-resizing");
  sceneNote.textContent = "主体区域已更新，点击生成邮票";
}

focusGuide.addEventListener("pointerup", endFocusInteraction);
focusGuide.addEventListener("pointercancel", endFocusInteraction);
window.addEventListener("resize", syncFocusGuide);

syncMeta();
renderFrame();
syncFocusGuide();
setStatus("Ready", "框选画面重点，生成实况邮票", 0);
updateActionButtons();
