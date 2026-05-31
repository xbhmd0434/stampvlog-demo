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
const bottomSheet = document.querySelector(".bottom-sheet");
const sheetHandle = document.querySelector(".sheet-handle");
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
const promptInput = document.querySelector("#promptInput");
const ratioSelect = document.querySelector("#ratioSelect");
const durationSelect = document.querySelector("#durationSelect");
const qualitySelect = document.querySelector("#qualitySelect");
const referenceExampleInput = document.querySelector("#referenceExampleInput");
const dynamicCardTitle = document.querySelector("#dynamicCardTitle");
const dynamicStatusText = document.querySelector("#dynamicStatusText");
const dynamicStatusBadge = document.querySelector("#dynamicStatusBadge");
const dynamicProviderBadge = document.querySelector("#dynamicProviderBadge");
const dynamicFileBadge = document.querySelector("#dynamicFileBadge");
const sourceVideoPreview = document.querySelector("#sourceVideoPreview");
const resultVideo = document.querySelector("#resultVideo");
const jobIdText = document.querySelector("#jobIdText");
const jobFocusText = document.querySelector("#jobFocusText");
const jobResultText = document.querySelector("#jobResultText");
const dynamicWarningText = document.querySelector("#dynamicWarningText");
const retryJobButton = document.querySelector("#retryJobButton");
const downloadVideoButton = document.querySelector("#downloadVideoButton");
const debugCropImage = document.querySelector("#debugCropImage");
const debugCropMeta = document.querySelector("#debugCropMeta");
const debugCropEmpty = document.querySelector("#debugCropEmpty");

const CANVAS_W = 1080;
const CANVAS_H = 1920;
const MAX_DYNAMIC_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_DYNAMIC_DURATION_SECONDS = 15;
const ACTIVE_DYNAMIC_JOB_KEY = "stampvlog-active-dynamic-job";
const PROMPT_STYLE_CONFIG_URL = "/stamp-prompt-styles.json";

let dynamicPollTimer = null;
let bottomSheetMeasureFrame = 0;

const state = {
  sourceImage: null,
  sourceMediaFile: null,
  sourceMediaKind: null,
  sourceMediaObjectUrl: null,
  sourceMediaDuration: 0,
  sourceRect: { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H },
  sourceMode: "demo",
  viewMode: "selecting",
  customLabel: "TRAVEL VLOG",
  generated: false,
  generatedStampImage: null,
  generatedImageFrame: { x: 0, y: 0, w: 1, h: 1 },
  dynamicMediaPlan: null,
  dynamicJob: null,
  promptStyleCatalog: null,
  selectedPromptStyle: null,
  uploadSummary: "等待上传",
  debugCropPreview: "",
  debugCropSize: { width: 0, height: 0 },
  focus: { x: 250, y: 470, w: 580, h: 780 },
  meta: {
    location: "CITY WALK",
    theme: "FOCUS STAMP",
    date: "2026.05",
  },
  style: {
    palette: {
      primary: "#e2a39e",
      secondary: "#50706b",
      paper: "#f6f1e8",
      accent: "#d88d8b",
    },
    intensity: 0.22,
    postmark: "FOCUS",
  },
};

const fallbackPromptStyleCatalog = {
  corePrompt:
    "Repaint only the cropped region from the input image into a stylized illustrated version while preserving the exact crop framing, subject position, scale, pose, and camera perspective. This is a full-bleed style transfer task for the input crop. The stylized scene must fill the entire output image edge to edge. Do not add any external layout element, frame, border, text, logo, watermark, blank canvas, white margin, mat, inset picture, background panel, checkerboard area, or decorative empty space.",
  constraintPrompt:
    "Preserve the original crop composition exactly. Maintain object scale, camera angle, silhouette placement, and spatial relationships. Only transform the visual style of the existing cropped content. Do not zoom in, zoom out, recrop, shift the subject, extend the scene, invent new objects, or redesign the layout. No text, no badge, no decorative border, no white margin, and no extra background.",
  styles: [
    {
      style_id: "healing_watercolor",
      style_name: "治愈水彩",
      mood: "柔和、轻盈、纪念感、日系旅行手账",
      style_prompt:
        "Render the cropped content as a delicate healing watercolor illustration repaint. Use soft pigment diffusion, translucent layered color, subtle brush texture, gentle edges, and warm natural light. Keep the original composition, silhouette, and scene structure unchanged. No border, no text, no graphic layout, and no decorative empty space.",
    },
  ],
};

const interaction = {
  mode: null,
  pointerId: null,
  startX: 0,
  startY: 0,
  startFocus: null,
};

const sheetInteraction = {
  pointerId: null,
  startY: 0,
  startOffset: 0,
  offset: 0,
  maxOffset: 0,
  didDrag: false,
  userAdjusted: false,
};

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function sheetPeekHeight() {
  return clampNumber(window.innerHeight * 0.28, 170, 250);
}

function currentSheetStateName() {
  if (sheetInteraction.offset <= 12) return "expanded";
  if (sheetInteraction.offset >= sheetInteraction.maxOffset - 12) return "collapsed";
  return "mid";
}

function applyBottomSheetOffset(nextOffset) {
  const safeOffset = clampNumber(nextOffset, 0, sheetInteraction.maxOffset);
  sheetInteraction.offset = safeOffset;
  bottomSheet.style.transform = `translateY(${safeOffset}px)`;
  bottomSheet.dataset.sheetState = currentSheetStateName();
}

function sheetSnapPoints() {
  const max = sheetInteraction.maxOffset;
  const mid = Math.round(max * 0.42);
  return Array.from(new Set([0, mid, max].map((value) => clampNumber(value, 0, max))));
}

function snapBottomSheet(target = "nearest") {
  const points = sheetSnapPoints();
  let destination = points[0] || 0;

  if (target === "expanded") {
    destination = 0;
  } else if (target === "collapsed") {
    destination = sheetInteraction.maxOffset;
  } else if (target === "mid") {
    destination = points[Math.min(1, points.length - 1)] || 0;
  } else {
    destination = points.reduce((closest, point) => {
      return Math.abs(point - sheetInteraction.offset) < Math.abs(closest - sheetInteraction.offset) ? point : closest;
    }, points[0] || 0);
  }

  bottomSheet.classList.remove("is-dragging");
  applyBottomSheetOffset(destination);
}

function syncBottomSheetBounds(forceDefault = false) {
  const rect = bottomSheet.getBoundingClientRect();
  sheetInteraction.maxOffset = Math.max(0, rect.height - sheetPeekHeight());

  if (!sheetInteraction.userAdjusted || forceDefault) {
    const defaultState = window.innerHeight < 860 ? "mid" : "expanded";
    snapBottomSheet(defaultState);
    return;
  }

  applyBottomSheetOffset(sheetInteraction.offset);
}

function queueBottomSheetMeasure(forceDefault = false) {
  if (bottomSheetMeasureFrame) cancelAnimationFrame(bottomSheetMeasureFrame);
  bottomSheetMeasureFrame = requestAnimationFrame(() => {
    bottomSheetMeasureFrame = 0;
    syncBottomSheetBounds(forceDefault);
  });
}

function setStatus(kicker, text, progress) {
  statusKicker.textContent = kicker;
  statusText.textContent = text;
  progressBar.style.width = `${progress}%`;
  queueBottomSheetMeasure();
}

function activePromptCatalog() {
  return state.promptStyleCatalog || fallbackPromptStyleCatalog;
}

function promptStyleById(styleId) {
  return activePromptCatalog().styles.find((item) => item.style_id === styleId) || null;
}

function randomPromptStyle() {
  const catalog = activePromptCatalog();
  const styles = Array.isArray(catalog.styles) && catalog.styles.length ? catalog.styles : fallbackPromptStyleCatalog.styles;
  return styles[Math.floor(Math.random() * styles.length)];
}

function syncPromptStyleUi() {
  const style = state.selectedPromptStyle;
  if (style) {
    promptInput.placeholder = `当前随机风格：${style.style_name}。可在此补充细节要求，例如颜色、情绪、材质。`;
  } else {
    promptInput.placeholder = "例如：保留城市街景构图，让主体缓慢回头，整体像旅行明信片里的短片。";
  }
  queueBottomSheetMeasure();
}

async function ensurePromptStyleCatalog() {
  if (state.promptStyleCatalog) return state.promptStyleCatalog;

  try {
    const response = await fetch(PROMPT_STYLE_CONFIG_URL);
    if (!response.ok) throw new Error("prompt style config unavailable");
    const payload = await response.json();
    if (!payload?.corePrompt || !Array.isArray(payload?.styles) || !payload.styles.length) {
      throw new Error("prompt style config invalid");
    }
    state.promptStyleCatalog = payload;
  } catch {
    state.promptStyleCatalog = fallbackPromptStyleCatalog;
  }

  return state.promptStyleCatalog;
}

async function assignRandomPromptStyle() {
  await ensurePromptStyleCatalog();
  state.selectedPromptStyle = randomPromptStyle();
  promptInput.value = "";
  syncPromptStyleUi();
  return state.selectedPromptStyle;
}

function buildFinalAgentPrompt(extraPrompt = "") {
  const catalog = activePromptCatalog();
  const style = state.selectedPromptStyle || catalog.styles[0];
  const userPrompt = String(extraPrompt || "").trim();

  return [
    catalog.corePrompt,
    style?.style_prompt || "",
    catalog.constraintPrompt,
    userPrompt ? `Additional user preference: ${userPrompt}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function resolveOutputSize(width, height) {
  const safeWidth = Math.max(1, Math.round(width || 1));
  const safeHeight = Math.max(1, Math.round(height || 1));
  const minEdge = 512;
  const maxEdge = 2048;
  const step = 16;
  const targetArea = 1024 * 1024;
  const ratio = Math.min(4, Math.max(0.25, safeWidth / safeHeight));
  const snap = (value) => Math.round(value / step) * step;
  let finalWidth = Math.sqrt(targetArea * ratio);
  let finalHeight = finalWidth / ratio;
  const scale = Math.min(maxEdge / finalWidth, maxEdge / finalHeight, 1);

  finalWidth = snap(finalWidth * scale);
  finalHeight = snap(finalHeight * scale);
  finalWidth = Math.min(maxEdge, Math.max(minEdge, finalWidth));
  finalHeight = Math.min(maxEdge, Math.max(minEdge, finalHeight));

  return `${finalWidth}*${finalHeight}`;
}

function clearDebugCropPreview() {
  state.debugCropPreview = "";
  state.debugCropSize = { width: 0, height: 0 };
  if (debugCropImage) {
    debugCropImage.hidden = true;
    debugCropImage.removeAttribute("src");
  }
  if (debugCropEmpty) {
    debugCropEmpty.hidden = false;
  }
  if (debugCropMeta) {
    debugCropMeta.textContent = "等待框选";
  }
}

function updateDebugCropPreview(payload) {
  if (!payload?.imageBase64) {
    clearDebugCropPreview();
    return;
  }
  state.debugCropPreview = payload.imageBase64;
  state.debugCropSize = {
    width: Math.round(payload.outputWidth || 0),
    height: Math.round(payload.outputHeight || 0),
  };
  if (debugCropImage) {
    debugCropImage.src = payload.imageBase64;
    debugCropImage.hidden = false;
  }
  if (debugCropEmpty) {
    debugCropEmpty.hidden = true;
  }
  if (debugCropMeta) {
    const { width, height } = state.debugCropSize;
    debugCropMeta.textContent = width && height ? `${width} x ${height}` : "已更新";
  }
}

function setBusy(isBusy) {
  stampButton.disabled = isBusy;
  uploadInput.disabled = isBusy;
  retakeButton.disabled = isBusy || state.viewMode !== "result";
  downloadButton.disabled = isBusy || (state.sourceMode === "dynamic" ? !state.dynamicJob?.canPreview : !state.generated);
  promptInput.disabled = isBusy;
  ratioSelect.disabled = isBusy;
  durationSelect.disabled = isBusy;
  qualitySelect.disabled = isBusy;
  referenceExampleInput.disabled = isBusy;
  retryJobButton.disabled = isBusy || !state.dynamicJob?.canRetry;
  downloadVideoButton.disabled = isBusy || !state.dynamicJob?.canPreview;
}

function syncMeta() {
  const label = stampLabel();
  metaLocation.textContent = state.sourceMode === "demo" ? state.meta.location : label;
  metaTheme.textContent =
    state.sourceMode === "dynamic"
      ? state.selectedPromptStyle?.style_name || "SEEDANCE FLOW"
      : state.selectedPromptStyle?.style_name || state.meta.theme;
  metaDate.textContent = state.sourceMode === "demo" ? state.meta.date : "Uploaded";
  fileMode.textContent = state.uploadSummary;
  liveChip.textContent = state.sourceMode === "dynamic" ? "Video Task" : "Live Memory";
  const dot = document.createElement("i");
  liveChip.prepend(dot);
  customLabelInput.value = state.customLabel;
  queueBottomSheetMeasure();
}

function updateActionButtons() {
  const isGenerating = state.viewMode === "generating";
  const isResult = state.viewMode === "result";
  const hasDynamicJob = Boolean(state.dynamicJob);
  const dynamicPending = state.sourceMode === "dynamic" && ["submitting", "queued", "generating"].includes(state.dynamicJob?.status);
  actionsPanel.dataset.mode = isResult ? "result" : "selecting";
  stampButton.hidden = isResult;
  stampButton.style.display = isResult ? "none" : "";
  retakeButton.disabled = !isResult || isGenerating;
  downloadButton.disabled = isGenerating || (state.sourceMode === "dynamic" ? !state.dynamicJob?.canPreview : !state.generated);
  stampButton.disabled = isGenerating || dynamicPending;
  stampButton.textContent = state.sourceMode === "dynamic" ? "生成视频" : "生成邮票";
  downloadButton.textContent = state.sourceMode === "dynamic" ? "下载" : "保存";
  if (!hasDynamicJob && state.sourceMode !== "dynamic") {
    sourceVideoPreview.hidden = true;
    resultVideo.hidden = true;
  }
  queueBottomSheetMeasure();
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
  bg.addColorStop(0, "#edf4f8");
  bg.addColorStop(1, "#f6efe7");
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

function uploadPreviewRect() {
  return {
    x: 0,
    y: Math.round(CANVAS_H * 0.2),
    w: CANVAS_W,
    h: Math.round(CANVAS_H * 0.62),
  };
}

function drawSceneBase(ctx) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  if (state.sourceImage) {
    drawDefaultScene(ctx);
    const preview = uploadPreviewRect();
    const rect = drawImageContain(ctx, state.sourceImage, preview.x, preview.y, preview.w, preview.h);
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
  sky.addColorStop(0, "#edf4f8");
  sky.addColorStop(0.42, "#dff1f4");
  sky.addColorStop(0.78, "#f6efe7");
  sky.addColorStop(1, "#eadfd2");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.fillStyle = "rgba(255,255,255,0.42)";
  for (let i = 0; i < 18; i += 1) {
    ctx.beginPath();
    ctx.ellipse(70 + i * 64, 160 + Math.sin(i) * 36, 70, 16, -0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  drawBuilding(ctx, -40, 720, 260, 820, "#b7ccc7", "#f8efe0");
  drawBuilding(ctx, 210, 620, 320, 920, "#9fbdb8", "#f1dac9");
  drawBuilding(ctx, 635, 760, 350, 780, "#cfd9d2", "#f7ece1");
  drawBuilding(ctx, 520, 900, 200, 650, "#8fb0aa", "#edd4c4");

  ctx.fillStyle = "#d6cfc3";
  ctx.beginPath();
  ctx.moveTo(0, 1490);
  ctx.lineTo(CANVAS_W, 1340);
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.lineTo(0, CANVAS_H);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#fff7ea";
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
  drawPerson(ctx, 220, 1460, "#d88d8b");
  drawPerson(ctx, 720, 1425, "#f6f1e8");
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
  ctx.fillStyle = "#d8e3df";
  ctx.fillRect(0, 0, 470, 246);
  ctx.fillStyle = "#e2a39e";
  ctx.fillRect(0, 0, 470, 36);
  ctx.fillRect(0, 208, 470, 38);
  ctx.fillStyle = "#f6f1e8";
  [28, 138, 248, 358].forEach((winX) => ctx.fillRect(winX, 60, 82, 96));
  ctx.strokeStyle = "#50706b";
  ctx.lineWidth = 11;
  ctx.strokeRect(0, 0, 470, 246);
  ctx.fillStyle = "#50706b";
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
  ctx.fillStyle = "#9d8168";
  ctx.fillRect(-12, 84, 24, 260);
  ctx.fillStyle = "#cad7d0";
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
  ctx.fillStyle = "#5d6f6a";
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-18, 32, 36, 100);
  ctx.strokeStyle = "#5d6f6a";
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
    drawStampAtFocus(targetCtx);
  }

  if (targetCtx === sceneCtx) syncFocusGuide();
}

function createStampPath(x, y, w, h) {
  const edge = Math.min(w, h);
  const tooth = Math.max(2, Math.min(5, Math.round(edge * 0.01)));
  const gap = Math.max(tooth * 2.4, Math.round(edge * 0.032));
  const path = new Path2D();
  path.moveTo(x + tooth, y);
  for (let px = x + tooth; px < x + w - tooth; px += gap) path.arc(px, y, tooth, Math.PI, 0, true);
  for (let py = y + tooth; py < y + h - tooth; py += gap) path.arc(x + w, py, tooth, -Math.PI / 2, Math.PI / 2);
  for (let px = x + w - tooth; px > x + tooth; px -= gap) path.arc(px, y + h, tooth, 0, Math.PI, true);
  for (let py = y + h - tooth; py > y + tooth; py -= gap) path.arc(x, py, tooth, Math.PI / 2, -Math.PI / 2);
  path.closePath();
  return path;
}

function createRoundedRectPath(x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  const path = new Path2D();
  path.moveTo(x + radius, y);
  path.lineTo(x + w - radius, y);
  path.quadraticCurveTo(x + w, y, x + w, y + radius);
  path.lineTo(x + w, y + h - radius);
  path.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  path.lineTo(x + radius, y + h);
  path.quadraticCurveTo(x, y + h, x, y + h - radius);
  path.lineTo(x, y + radius);
  path.quadraticCurveTo(x, y, x + radius, y);
  path.closePath();
  return path;
}

function stampImageRect(x, y, w, h) {
  const edge = Math.min(w, h);
  const pad = 0;
  return {
    x: x + pad,
    y: y + pad,
    w: Math.max(1, w - pad * 2),
    h: Math.max(1, h - pad * 2),
  };
}

function drawPostmark(ctx, x, y, r) {
  ctx.save();
  ctx.strokeStyle = "rgba(38, 56, 63, 0.44)";
  ctx.lineWidth = Math.max(2, Math.round(r * 0.08));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `700 ${Math.max(9, Math.round(r * 0.28))}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(38, 56, 63, 0.48)";
  ctx.rotate(-0.2);
  ctx.fillText("BRAVE", x, y - r * 0.12);
  ctx.fillText("STAMP", x, y + r * 0.24);
  ctx.restore();
}

function drawSmallSeal(ctx, x, y, r, text = "AI") {
  ctx.save();
  ctx.strokeStyle = "rgba(216, 141, 139, 0.46)";
  ctx.fillStyle = "rgba(216, 141, 139, 0.46)";
  ctx.lineWidth = Math.max(1, Math.round(r * 0.08));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `700 ${Math.max(8, Math.round(r * 0.42))}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawStampOverlay(ctx, x, y, w, h, path) {
  const edge = Math.min(w, h);
  const inset = Math.max(4, Math.round(edge * 0.018));
  const smallText = Math.max(8, Math.round(edge * 0.022));
  const labelText = Math.max(10, Math.round(edge * 0.03));

  ctx.save();
  ctx.clip(path);
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = "#f8e8bc";
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255, 248, 230, 0.92)";
  ctx.lineWidth = Math.max(1, Math.round(edge * 0.006));
  ctx.stroke(path);
  ctx.strokeStyle = "rgba(255, 248, 230, 0.72)";
  ctx.lineWidth = Math.max(1, Math.round(edge * 0.004));
  ctx.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  ctx.strokeStyle = "rgba(92, 111, 103, 0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + inset * 1.55, y + inset * 1.55, w - inset * 3.1, h - inset * 3.1);
  ctx.restore();

  ctx.save();
  ctx.font = `700 ${smallText}px Georgia, serif`;
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(64, 91, 86, 0.68)";
  ctx.fillText(state.meta.date || "2026.05", x + inset * 1.65, y + inset * 1.35);
  ctx.textAlign = "right";
  ctx.fillText("STAMPVLOG", x + w - inset * 1.65, y + inset * 1.35);
  ctx.restore();

  ctx.save();
  ctx.font = `700 ${labelText}px Georgia, serif`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(28, 76, 160, 0.76)";
  ctx.fillText("LIVE MEMORY", x + inset * 1.65, y + h - inset * 1.55);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(216, 141, 139, 0.66)";
  ctx.fillText("520", x + w - inset * 1.65, y + h - inset * 1.58);
  ctx.font = `700 ${Math.max(8, Math.round(smallText * 0.7))}px Georgia, serif`;
  ctx.fillText("STAMPVLOG", x + w - inset * 1.65, y + h - inset * 0.95);
  ctx.restore();

  const markR = Math.max(14, Math.round(edge * 0.09));
  drawPostmark(ctx, x + w - inset * 4.2, y + inset * 3.2, markR);
  drawSmallSeal(ctx, x + w - inset * 3.1, y + h - inset * 2.7, Math.max(11, Math.round(edge * 0.055)), "520");

  ctx.save();
  ctx.strokeStyle = "rgba(38, 56, 63, 0.5)";
  ctx.lineWidth = Math.max(1, Math.round(edge * 0.004));
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + w - inset * 2.4, y + inset * (1.1 + i * 0.55));
    ctx.lineTo(x + w - inset * 0.65, y + inset * (0.55 + i * 0.55));
    ctx.stroke();
  }
  ctx.restore();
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

  ctx.save();
  ctx.clip(path);
  drawFocusCrop(ctx, x, y, w, h);
  if (!state.generatedStampImage) {
    applyStampStyle(ctx, x, y, w, h);
  }
  ctx.restore();

  drawStampOverlay(ctx, x, y, w, h, path);
}

function drawFocusCrop(ctx, x, y, w, h) {
  if (state.generatedStampImage) {
    ctx.drawImage(state.generatedStampImage, x, y, w, h);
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
  ctx.globalAlpha = Math.min(0.2, intensity * 0.58);
  ctx.fillStyle = palette.paper;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.2 + intensity * 0.34;
  ctx.lineWidth = 6;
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
  ctx.fillStyle = "rgba(80,112,107,0.88)";
  ctx.textBaseline = "alphabetic";
  ctx.font = "600 24px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "left";
  ctx.fillText(state.meta.date || "2026.05", x + 22, y + 30);

  ctx.textAlign = "right";
  ctx.font = "600 22px Georgia, 'Times New Roman', serif";
  ctx.fillText(state.sourceMode === "demo" ? state.meta.theme : stampLabel(), x + w - 22, y + 30);

  ctx.textAlign = "left";
  ctx.font = "600 30px Georgia, 'Times New Roman', serif";
  ctx.fillStyle = palette.secondary;
  ctx.fillText(state.sourceMode === "demo" ? state.meta.location : "LIVE MEMORY", x + 22, y + h - 18);
}

function drawStampValue(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = "rgba(216,141,139,0.82)";
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.font = "500 48px Georgia, serif";
  ctx.fillText("520", x + w - 18, y + h - 22);
  ctx.font = "600 14px Georgia, 'Times New Roman', serif";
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
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = state.style.palette.accent;
  ctx.fillStyle = state.style.palette.accent;
  ctx.lineWidth = Math.max(3, Math.round(edge * 0.008));
  ctx.beginPath();
  ctx.arc(0, 0, outerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `600 ${Math.max(10, Math.round(edge * 0.038))}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = "center";
  ctx.fillText(state.style.postmark, 0, -Math.max(4, Math.round(edge * 0.016)));
  ctx.font = `600 ${Math.max(9, Math.round(edge * 0.03))}px Georgia, 'Times New Roman', serif`;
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
  ctx.fillStyle = "#e8dcc9";
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.11;
  for (let i = 0; i < 1000; i += 1) {
    ctx.fillStyle = Math.random() > 0.5 ? "#ffffff" : "#c8bda9";
    ctx.fillRect(x + Math.random() * w, y + Math.random() * h, 1.2, 1.2);
  }
  ctx.restore();
}

function addGrain(ctx, alpha, w, h) {
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 2000; i += 1) {
    ctx.fillStyle = Math.random() > 0.5 ? "#ffffff" : "#b8c7c4";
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
    image.onerror = () => reject(new Error("图片读取失败，请换 JPG/PNG/WebP 文件。"));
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

function revokeSourceMediaUrl() {
  if (state.sourceMediaObjectUrl) {
    URL.revokeObjectURL(state.sourceMediaObjectUrl);
    state.sourceMediaObjectUrl = null;
  }
}

function clearDynamicPolling() {
  if (dynamicPollTimer) {
    window.clearTimeout(dynamicPollTimer);
    dynamicPollTimer = null;
  }
}

function rememberActiveDynamicJob(jobId) {
  if (!jobId) return;
  localStorage.setItem(ACTIVE_DYNAMIC_JOB_KEY, jobId);
}

function forgetActiveDynamicJob() {
  localStorage.removeItem(ACTIVE_DYNAMIC_JOB_KEY);
}

function formatBytes(bytes = 0) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatFocusText(focus) {
  if (!focus) return "-";
  return `${Math.round(focus.x)},${Math.round(focus.y)} / ${Math.round(focus.w)}x${Math.round(focus.h)}`;
}

function setVideoPreviewSource(target, source) {
  if (!source) {
    target.pause();
    target.removeAttribute("src");
    target.load();
    target.hidden = true;
    return;
  }

  target.src = source;
  target.hidden = false;
  target.load();
}

function syncDynamicPanel() {
  const job = state.dynamicJob;
  const isDynamic = state.sourceMode === "dynamic" || Boolean(job);
  const sourceLabel = state.sourceMediaFile?.name || job?.sourceFileName || "-";
  const sourceKind = state.sourceMediaKind || job?.sourceMediaKind;

  dynamicCardTitle.textContent = isDynamic
    ? "动态媒体任务会在这里显示状态、结果和下载入口。"
    : "动态媒体任务会在这里显示状态、结果和下载入口。";
  dynamicStatusText.textContent = job
    ? `当前状态：${job.status}。支持任务恢复、失败重试和最终视频下载。`
    : "上传视频后，会保存记录、轮询 Seedance 状态，并在回到页面时恢复结果。";
  dynamicStatusBadge.textContent = job ? `状态: ${job.status}` : "未开始";
  dynamicProviderBadge.textContent = `Provider: ${job?.providerMode || "-"}`;
  dynamicFileBadge.textContent = `文件: ${sourceLabel}`;
  jobIdText.textContent = job?.id || "-";
  jobFocusText.textContent = formatFocusText(job?.focus || state.focus);
  jobResultText.textContent = job?.resultUrl ? "已返回可预览视频" : "等待生成";

  const warnings = [];
  if (job?.warnings?.length) warnings.push(job.warnings.join(" "));
  if (job?.error?.message) warnings.push(job.error.message);
  if (state.selectedPromptStyle?.style_name) {
    warnings.unshift(`当前随机风格：${state.selectedPromptStyle.style_name}。`);
  }
  if (!job && state.sourceMode === "dynamic" && state.sourceMediaFile) {
    warnings.push("已完成动态媒体预览，点击“生成视频”即可创建 Seedance 任务。");
  }
  dynamicWarningText.textContent = warnings.join(" ") || "当前还没有动态媒体任务。";

  const previewSource =
    sourceKind === "video"
      ? state.sourceMediaObjectUrl || job?.sourceUrl || ""
      : "";
  setVideoPreviewSource(sourceVideoPreview, previewSource);
  setVideoPreviewSource(resultVideo, job?.resultUrl || "");

  retryJobButton.disabled = !job?.canRetry;
  downloadVideoButton.disabled = !job?.canPreview;
  queueBottomSheetMeasure();
}

function applyDynamicJob(job) {
  state.dynamicJob = job;
  state.sourceMode = "dynamic";
  state.sourceMediaKind = job?.sourceMediaKind || state.sourceMediaKind;
  state.sourceMediaDuration = Number(job?.sourceDurationSeconds || state.sourceMediaDuration || 0);
  if (job?.promptStyle?.style_id) {
    state.selectedPromptStyle = promptStyleById(job.promptStyle.style_id) || job.promptStyle;
  }
  state.uploadSummary = job?.sourceFileName ? `${job.sourceMediaKind || "video"} ${formatBytes(job.sourceBytes)}` : state.uploadSummary;
  state.generated = Boolean(job?.canPreview);
  state.viewMode = job?.canPreview ? "result" : ["queued", "generating", "submitting"].includes(job?.status) ? "generating" : "selecting";
  if (job?.label) {
    state.customLabel = String(job.label).toUpperCase().slice(0, 22) || state.customLabel;
  }

  if (job) {
    rememberActiveDynamicJob(job.id);
    setStatus(
      job.status === "failed" ? "Failed" : job.canPreview ? "Ready" : "Seedance",
      job.status === "failed"
        ? "生成失败，可直接重试"
        : job.canPreview
          ? "最终视频已返回，可直接预览与下载"
          : "任务已创建，正在同步状态",
      Number(job.progress || 0),
    );
    sceneNote.textContent = job.error?.message || (job.canPreview ? "最终视频已可预览。" : "Seedance 正在处理中，请保持页面打开或稍后回来查看。");
  }

  syncMeta();
  syncDynamicPanel();
  updateActionButtons();
}

async function getVideoPoster(file) {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;
  video.src = objectUrl;

  return new Promise((resolve, reject) => {
    video.onloadeddata = () => {
      const width = video.videoWidth || 720;
      const height = video.videoHeight || 1280;
      const temp = document.createElement("canvas");
      temp.width = width;
      temp.height = height;
      const tempCtx = temp.getContext("2d");
      tempCtx.drawImage(video, 0, 0, width, height);
      resolve({
        objectUrl,
        durationSeconds: Number(video.duration) || 0,
        posterDataUrl: temp.toDataURL("image/jpeg", 0.92),
      });
    };
    video.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("视频预览读取失败，请换一个 MP4/MOV/WebM 文件。"));
    };
  });
}

async function prepareDynamicPreview(file) {
  if (file.size > MAX_DYNAMIC_UPLOAD_BYTES) {
    throw new Error(`文件太大，请压缩到 ${(MAX_DYNAMIC_UPLOAD_BYTES / 1024 / 1024).toFixed(0)}MB 以内。`);
  }

  const poster = await getVideoPoster(file);
  if (poster.durationSeconds > MAX_DYNAMIC_DURATION_SECONDS) {
    URL.revokeObjectURL(poster.objectUrl);
    throw new Error(`视频过长，请先截取到 ${MAX_DYNAMIC_DURATION_SECONDS} 秒以内再上传。`);
  }

  return {
    image: await loadImage(poster.posterDataUrl),
    objectUrl: poster.objectUrl,
    durationSeconds: poster.durationSeconds,
  };
}

function isImageFile(file) {
  return file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(file.name);
}

function isDynamicMediaFile(file) {
  return file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
}

function createDynamicMediaPlan(file) {
  return {
    status: "ready",
    provider: "seedance",
    fileName: file.name,
    fileSize: file.size,
    inputType: file.type || "application/octet-stream",
    focusBox: { ...state.focus },
    referenceExample: referenceExampleInput.value.trim() || "optional",
    output: "seedance_video",
  };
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

function applyLoadedImage(image, fileName, mode) {
  clearDynamicPolling();
  revokeSourceMediaUrl();
  clearDebugCropPreview();
  state.sourceImage = image;
  state.sourceMediaFile = null;
  state.sourceMediaKind = null;
  state.sourceMediaDuration = 0;
  state.sourceMode = mode;
  state.viewMode = "selecting";
  state.customLabel = labelFromFileName(fileName);
  const preview = uploadPreviewRect();
  state.sourceRect = containImageRect(image, preview.x, preview.y, preview.w, preview.h);
  state.focus = defaultFocusFromImageRect(state.sourceRect, image);
  state.generated = false;
  state.generatedStampImage = null;
  state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
  state.dynamicMediaPlan = null;
  state.dynamicJob = null;
  state.uploadSummary = "single image";
  state.meta = {
    location: state.customLabel,
    theme: "FOCUS STAMP",
    date: new Date().toISOString().slice(0, 7).replace("-", "."),
  };
  updateDebugCropPreview(cropCurrentFocusFromSource({ squarePad: false, maxSize: 720, image }));

  syncMeta();
  renderFrame();
  syncFocusGuide();
  stampCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  setStatus("Ready", "Photo is ready for framing", 0);
  sceneNote.textContent = "Drag or resize the focus frame, then generate the stamp.";
  uploadHint.textContent = `静态图模式已就绪；已随机分配风格：${state.selectedPromptStyle?.style_name || "默认风格"}。视频会走独立的 Seedance 任务流。`;
  forgetActiveDynamicJob();
  syncPromptStyleUi();
  syncDynamicPanel();
  updateActionButtons();
}

async function handleUpload(files) {
  const list = Array.from(files || []);
  if (!list.length) return;

  setBusy(true);
  setStatus("Loading", "Reading uploaded media", 18);
  sceneNote.textContent = "Checking uploaded media.";

  try {
    const dynamicFile = list.find(isDynamicMediaFile);
    const imageFile = list.find((file) => isImageFile(file) && !isDynamicMediaFile(file));

    if (dynamicFile) {
      await assignRandomPromptStyle();
      const preview = await prepareDynamicPreview(dynamicFile);
      clearDynamicPolling();
      forgetActiveDynamicJob();
      revokeSourceMediaUrl();
      state.sourceMediaFile = dynamicFile;
      state.sourceMediaKind = "video";
      state.sourceMediaObjectUrl = preview.objectUrl;
      state.sourceMediaDuration = preview.durationSeconds || 0;
      state.sourceMode = "dynamic";
      state.viewMode = "selecting";
      state.sourceImage = preview.image;
      state.customLabel = labelFromFileName(dynamicFile.name);
      state.generated = false;
      state.generatedStampImage = null;
      state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
      clearDebugCropPreview();
      state.dynamicMediaPlan = createDynamicMediaPlan(dynamicFile);
      state.dynamicJob = null;
      state.uploadSummary = `video ${formatBytes(dynamicFile.size)}`;
      const previewRect = uploadPreviewRect();
      state.sourceRect = containImageRect(preview.image, previewRect.x, previewRect.y, previewRect.w, previewRect.h);
      state.focus = defaultFocusFromImageRect(state.sourceRect, preview.image);
      state.meta = {
        location: state.customLabel,
        theme: "SEEDANCE FLOW",
        date: new Date().toISOString().slice(0, 7).replace("-", "."),
      };
      updateDebugCropPreview(cropCurrentFocusFromSource({ squarePad: false, maxSize: 720, image: preview.image }));
      syncMeta();
      renderFrame();
      syncFocusGuide();
      stampCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      setStatus("Ready", "视频已就绪，可直接创建任务", 0);
      sceneNote.textContent = "视频已加载，可调整取景框后创建 Seedance 任务。";
      uploadHint.textContent = `已随机分配风格：${state.selectedPromptStyle?.style_name || "默认风格"}。将上传原始媒体、取景框参考图、最终拼接 Prompt 和可选参考示例 URL 到后端任务。`;
      syncDynamicPanel();
      updateActionButtons();
      return;
    }

    if (imageFile) {
      await assignRandomPromptStyle();
      const dataUrl = await fileToDataUrl(imageFile);
      const image = await loadImage(dataUrl);
      applyLoadedImage(image, imageFile.name, "image");
      return;
    }

    throw new Error("未找到支持的图片或视频文件。");
  } catch (error) {
    setStatus("Upload Error", "Media could not be read", 0);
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
    outputWidth: output.width,
    outputHeight: output.height,
    contentFrame: {
      x: output.width ? offsetX / output.width : 0,
      y: output.height ? offsetY / output.height : 0,
      w: output.width ? drawW / output.width : 1,
      h: output.height ? drawH / output.height : 1,
    },
  };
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

async function generateStampArtwork(imageBase64, prompt) {
  const response = await fetch("/api/generate-stamp-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64,
      prompt,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "图片生成接口失败。");
  return payload;
}

async function createDynamicJobRequest(payload) {
  const response = await fetch("/api/seedance/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "动态媒体任务创建失败。");
  return data.job;
}

async function fetchDynamicJob(jobId) {
  const response = await fetch(`/api/seedance/jobs/${encodeURIComponent(jobId)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "任务状态获取失败。");
  return data.job;
}

async function retryDynamicJobRequest(jobId) {
  const response = await fetch(`/api/seedance/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: "POST",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "任务重试失败。");
  return data.job;
}

function scheduleDynamicPolling(jobId, delay = 2800) {
  clearDynamicPolling();
  dynamicPollTimer = window.setTimeout(async () => {
    try {
      const job = await fetchDynamicJob(jobId);
      applyDynamicJob(job);
      if (["submitting", "queued", "generating"].includes(job.status)) {
        scheduleDynamicPolling(jobId, job.status === "queued" ? 2500 : 4000);
      } else {
        clearDynamicPolling();
      }
    } catch (error) {
      dynamicWarningText.textContent = error.message;
      if (!/未找到/.test(error.message)) {
        scheduleDynamicPolling(jobId, 5000);
      } else {
        clearDynamicPolling();
        forgetActiveDynamicJob();
      }
    }
  }, delay);
}

async function submitDynamicJob() {
  if (!state.sourceMediaFile) {
    throw new Error("请先上传视频。");
  }
  if (!state.sourceImage) {
    throw new Error("当前没有可用的动态媒体预览。");
  }

  const userPrompt = promptInput.value.trim();
  const prompt = buildFinalAgentPrompt(userPrompt);
  const referenceImage = cropCurrentFocusFromSource({ squarePad: false, maxSize: 1280 });
  const mediaBase64 = await fileToDataUrl(state.sourceMediaFile);

  setBusy(true);
  state.viewMode = "generating";
  updateActionButtons();
  setStatus("Uploading", "正在上传原始媒体与取景框", 18);
  sceneNote.textContent = "正在创建 Seedance 任务。";

  try {
    const job = await createDynamicJobRequest({
      fileName: state.sourceMediaFile.name,
      sourceMediaKind: state.sourceMediaKind,
      sourceDurationSeconds: state.sourceMediaDuration,
      mediaBase64,
      referenceImageBase64: referenceImage.imageBase64,
      focus: { ...state.focus },
      prompt,
      userPrompt,
      label: stampLabel(),
      aspectRatio: ratioSelect.value,
      durationSeconds: Number(durationSelect.value),
      resolution: qualitySelect.value,
      referenceExampleUrl: referenceExampleInput.value.trim(),
      promptStyle: state.selectedPromptStyle,
    });
    applyDynamicJob(job);
    if (["submitting", "queued", "generating"].includes(job.status)) {
      scheduleDynamicPolling(job.id);
    }
  } finally {
    setBusy(false);
    updateActionButtons();
  }
}

async function stampIt() {
  if (state.sourceMode === "dynamic") {
    try {
      await submitDynamicJob();
    } catch (error) {
      state.viewMode = "selecting";
      setStatus("Error", "动态任务创建失败", 0);
      sceneNote.textContent = error.message;
      dynamicWarningText.textContent = error.message;
      updateActionButtons();
    }
    return;
  }

  state.viewMode = "generating";
  state.generated = false;
  state.generatedStampImage = null;
  state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
  state.dynamicMediaPlan = null;
  setBusy(true);
  updateActionButtons();
  renderFrame();

  try {
    setStatus("Detecting", "Reading the selected focus area", 22);
    // 按框选区域原比例直接截取，避免补成方图后再回填造成内容错位。
    const payload = cropCurrentFocusFromSource({ squarePad: false });
    updateDebugCropPreview(payload);
    try {
      const meta = await analyzeStamp(payload.imageBase64);
      applyAnalyzedMeta(meta);
    } catch (error) {
      sceneNote.textContent = error.message;
    }
    setStatus("Drawing", "Generating stamp artwork", 68);
    try {
      const artwork = await generateStampArtwork(
        payload.imageBase64,
        buildFinalAgentPrompt(promptInput.value.trim()),
      );
      state.generatedStampImage = await loadImage(artwork.imageBase64);
      state.generatedImageFrame = { x: 0, y: 0, w: 1, h: 1 };
      sceneNote.textContent = `AI result returned: ${artwork.model || "Wan"}`;
    } catch (error) {
      sceneNote.textContent = `${error.message}; using the local stamp preview.`;
    }

    state.generated = true;
    state.viewMode = "result";
    renderFrame(sceneCtx, true);
    renderFrame(stampCtx, true);
    setStatus("Ready", "Stamp cover generated", 100);
  } catch (error) {
    state.generated = true;
    state.viewMode = "result";
    renderFrame(sceneCtx, true);
    renderFrame(stampCtx, true);
    setStatus("Local Mode", "Backend unavailable; local preview generated", 100);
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
  clearDebugCropPreview();
  if (state.sourceMode !== "dynamic") {
    state.dynamicMediaPlan = null;
  }
  setStatus("Ready", "调整取景框后重新生成", 0);
  sceneNote.textContent = "拖动或缩放框，选出要做成邮票的重点";
  renderFrame();
  syncFocusGuide();
  syncDynamicPanel();
  updateActionButtons();
}

function sourceFocusRect() {
  if (!state.sourceImage || !state.sourceRect) return null;
  const scaleX = state.sourceImage.width / state.sourceRect.w;
  const scaleY = state.sourceImage.height / state.sourceRect.h;
  const x = Math.max(0, Math.round((state.focus.x - state.sourceRect.x) * scaleX));
  const y = Math.max(0, Math.round((state.focus.y - state.sourceRect.y) * scaleY));
  const w = Math.min(state.sourceImage.width - x, Math.max(1, Math.round(state.focus.w * scaleX)));
  const h = Math.min(state.sourceImage.height - y, Math.max(1, Math.round(state.focus.h * scaleY)));
  return { x, y, w, h };
}

function drawStampOnOriginal(ctx, x, y, w, h) {
  const path = createStampPath(x, y, w, h);

  ctx.save();
  ctx.clip(path);
  if (state.generatedStampImage) {
    ctx.drawImage(state.generatedStampImage, x, y, w, h);
  } else if (state.sourceImage) {
    const focus = sourceFocusRect();
    if (focus) {
      ctx.drawImage(state.sourceImage, focus.x, focus.y, focus.w, focus.h, x, y, w, h);
    }
    applyStampStyle(ctx, x, y, w, h);
  }
  ctx.restore();

  drawStampOverlay(ctx, x, y, w, h, path);
}

function createOriginalSizeExportUrl() {
  if (!state.sourceImage) return stampCanvas.toDataURL("image/png");

  const output = document.createElement("canvas");
  output.width = state.sourceImage.width;
  output.height = state.sourceImage.height;
  const outputCtx = output.getContext("2d");
  outputCtx.drawImage(state.sourceImage, 0, 0, output.width, output.height);

  const focus = sourceFocusRect();
  if (focus) {
    drawStampOnOriginal(outputCtx, focus.x, focus.y, focus.w, focus.h);
  }

  return output.toDataURL("image/png");
}

function exportStill() {
  if (state.sourceMode === "dynamic") {
    if (!state.dynamicJob?.downloadUrl) return;
    downloadDynamicResult("mp4");
    return;
  }
  if (!state.generated) return;
  const link = document.createElement("a");
  link.download = state.sourceMode === "dynamic" ? `stampvlog-video-plan-${Date.now()}.png` : `stampvlog-focus-${Date.now()}.png`;
  link.href = createOriginalSizeExportUrl();
  link.click();
}

function downloadDynamicResult() {
  if (!state.dynamicJob) return;
  const link = document.createElement("a");
  link.href = state.dynamicJob.downloadUrl;
  link.click();
}

async function retryDynamicJob() {
  if (!state.dynamicJob?.id) return;
  setBusy(true);
  setStatus("Retry", "重新提交 Seedance 任务", 18);
  sceneNote.textContent = "正在重试当前任务。";

  try {
    const job = await retryDynamicJobRequest(state.dynamicJob.id);
    applyDynamicJob(job);
    if (["submitting", "queued", "generating"].includes(job.status)) {
      scheduleDynamicPolling(job.id);
    }
  } catch (error) {
    dynamicWarningText.textContent = error.message;
    sceneNote.textContent = error.message;
  } finally {
    setBusy(false);
    updateActionButtons();
  }
}

async function restoreDynamicJob() {
  const jobId = localStorage.getItem(ACTIVE_DYNAMIC_JOB_KEY);
  if (!jobId) {
    syncDynamicPanel();
    return;
  }

  try {
    const job = await fetchDynamicJob(jobId);
    applyDynamicJob(job);
    if (["submitting", "queued", "generating"].includes(job.status)) {
      scheduleDynamicPolling(job.id, 1800);
    }
  } catch {
    forgetActiveDynamicJob();
    syncDynamicPanel();
  }
}

sheetHandle.addEventListener("pointerdown", (event) => {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();

  sheetInteraction.pointerId = event.pointerId;
  sheetInteraction.startY = event.clientY;
  sheetInteraction.startOffset = sheetInteraction.offset;
  sheetInteraction.didDrag = false;
  bottomSheet.classList.add("is-dragging");
  sheetHandle.setPointerCapture(event.pointerId);
});

sheetHandle.addEventListener("pointermove", (event) => {
  if (sheetInteraction.pointerId !== event.pointerId) return;
  event.preventDefault();

  const deltaY = event.clientY - sheetInteraction.startY;
  if (Math.abs(deltaY) > 3) sheetInteraction.didDrag = true;
  applyBottomSheetOffset(sheetInteraction.startOffset + deltaY);
});

function endSheetDrag(event) {
  if (sheetInteraction.pointerId !== event.pointerId) return;

  sheetInteraction.pointerId = null;
  sheetInteraction.userAdjusted = true;
  bottomSheet.classList.remove("is-dragging");
  if (sheetHandle.hasPointerCapture(event.pointerId)) {
    sheetHandle.releasePointerCapture(event.pointerId);
  }
  snapBottomSheet(sheetInteraction.didDrag ? "nearest" : currentSheetStateName() === "expanded" ? "mid" : "expanded");
}

sheetHandle.addEventListener("pointerup", endSheetDrag);
sheetHandle.addEventListener("pointercancel", endSheetDrag);

uploadInput.addEventListener("change", (event) => {
  handleUpload(event.target.files);
  event.target.value = "";
});

customLabelInput.addEventListener("input", () => {
  state.customLabel = customLabelInput.value.toUpperCase().slice(0, 22) || "TRAVEL VLOG";
  syncMeta();
  renderFrame();
  syncDynamicPanel();
});

stampButton.addEventListener("click", stampIt);
retakeButton.addEventListener("click", restartSelection);
downloadButton.addEventListener("click", exportStill);
retryJobButton.addEventListener("click", retryDynamicJob);
downloadVideoButton.addEventListener("click", downloadDynamicResult);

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
  if (state.sourceImage) {
    updateDebugCropPreview(cropCurrentFocusFromSource({ squarePad: false, maxSize: 720 }));
  }
  sceneNote.textContent = "主体区域已更新，点击生成邮票";
}

focusGuide.addEventListener("pointerup", endFocusInteraction);
focusGuide.addEventListener("pointercancel", endFocusInteraction);
window.addEventListener("resize", () => {
  syncFocusGuide();
  queueBottomSheetMeasure();
});
window.addEventListener("beforeunload", () => {
  clearDynamicPolling();
  revokeSourceMediaUrl();
});

syncMeta();
renderFrame();
syncFocusGuide();
setStatus("Ready", "框选画面重点，生成实况邮票", 0);
syncPromptStyleUi();
syncDynamicPanel();
updateActionButtons();
queueBottomSheetMeasure(true);
ensurePromptStyleCatalog();
restoreDynamicJob();
