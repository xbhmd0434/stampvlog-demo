const fields = {
  imageInput: document.querySelector("#imageInput"),
  framedCanvas: document.querySelector("#framedCanvas"),
  cropCanvas: document.querySelector("#cropCanvas"),
  emptyState: document.querySelector("#emptyState"),
  cropEmptyState: document.querySelector("#cropEmptyState"),
  personRole: document.querySelector("#personRole"),
  stylePreset: document.querySelector("#stylePreset"),
  promptOutput: document.querySelector("#promptOutput"),
  copyStatus: document.querySelector("#copyStatus"),
  saveStatus: document.querySelector("#saveStatus"),
  progressTitle: document.querySelector("#progressTitle"),
  progressPercent: document.querySelector("#progressPercent"),
  progressFill: document.querySelector("#progressFill"),
  progressSteps: document.querySelector("#progressSteps"),
  progressMessage: document.querySelector("#progressMessage"),
  generateButton: document.querySelector("#generateButton"),
  copyButton: document.querySelector("#copyButton"),
  downloadFramed: document.querySelector("#downloadFramed"),
  downloadCrop: document.querySelector("#downloadCrop")
};

const framedContext = fields.framedCanvas.getContext("2d");
const cropContext = fields.cropCanvas.getContext("2d");
const image = new Image();

const STATIC_STAMP_CROP_PROMPT = [
  "STRICT TASK: style-transfer this exact cropped image region only. Content must remain unchanged.",
  "Do not reinterpret the scene. Do not redesign the scene. Do not generate a new image.",
  "Keep the exact same people, face, hands, clothing, props, background, sky, ground, edge-cut objects, composition, pose, scale, camera angle, and spatial relationships.",
  "Do not move, remove, replace, add, simplify, center, zoom, recrop, extend, or invent any visual element.",
  "Be bold ONLY in visual style, not in content.",
  "Apply an innovative collectible stamp-art treatment to the existing crop. Choose one strong print language instead of blending everything together: experimental risograph, vintage intaglio engraving, silkscreen poster ink, lithograph travel label, soft watercolor wash, bold linocut, newspaper halftone, cyanotype blueprint, foil-stamped art card, scrapbook collage print, transit-ticket graphic design, or modern gallery zine.",
  "Use the chosen print language to control color, texture, contrast, edge treatment, paper feel, and tiny postal details. Make every generation feel materially different from the last.",
  "If the crop contains food or drinks, use an appetizing macaron-pastel food photography filter: high-key creamy daylight, soft diffused window light, gentle natural shadows, low-to-medium contrast, airy pastel background tones, true-to-life food colors, and crisp edible texture. Keep steam, sauce gloss, oil sheen, crumb detail, condensation, plate/tableware edges, and packaging details when visible. Do not turn edible items into plastic, wax, clay, toys, icons, logos, flat stickers, or generic menu graphics.",
  "Allowed decorative details: subtle postal cancellation ink, denomination-like print marks, microtext-like decorative strokes, registration marks, paper fibers, ink misregistration, overprint blocks, perforation-inspired edge accents, and hand-stamped texture integrated into the print surface.",
  "Make the style clearly different from the original photo while preserving all original content and shapes.",
  "Keep the output sharp, detailed, high-resolution, readable, and not blurry. Preserve facial details, important props, object edges, clothing folds, and background shapes.",
  "The stylized scene must fill the whole crop edge to edge. Do not add a separate white margin, mat, inset picture, checkerboard area, or decorative empty space.",
  "Return only the same crop with a new visual style. The frontend will paste it back into the original photo and add the outer stamp border."
].join("\n");

const STAMP_VISUAL_STYLES = [
  {
    id: "classic-post",
    name: "Classic Post",
    aiPrompt:
      "Classic postal souvenir: warm cream paper, copper-red cancellation ink, refined intaglio-like linework, light halftone grain, tasteful old-postcard aging, and crisp printed shadows."
  },
  {
    id: "passport-blue",
    name: "Airmail Blue",
    aiPrompt:
      "Airmail passport stamp: cool blue ink, clean transit graphics, airy negative space inside the crop, cyanotype shadows, precise registration marks, and restrained travel-document texture."
  },
  {
    id: "film-archive",
    name: "Film Archive",
    aiPrompt:
      "Film archive contact sheet: warm black ink, faded amber paper, documentary grain, lithographic poster contrast, annotation-like micro marks, and museum archive proof energy."
  },
  {
    id: "coastal-mail",
    name: "Coastal Mail",
    aiPrompt:
      "Coastal mail issue: pale sea-glass green, sun-bleached paper, watercolor wash over risograph grain, soft salt-air fading, relaxed wave-like cancellation texture, and fresh holiday print color."
  }
];

const PORTRAIT_SUBJECT_PROMPT =
  "Portrait-specific treatment: preserve identity, facial structure, expression, skin tone, hands, hair, clothing, and pose. Avoid beautifying into a different person, replacing faces, masking eyes, or flattening skin into poster plastic.";

const WARM_MEMORY_INTENT_PROMPT =
  "User intent: warm memory. Keep the scene gentle, cozy, appetizing for food, natural for people, and suitable for a treasured collectible stamp. Avoid horror, decay, dirt, sickness, uncanny faces, grotesque textures, and unpleasant shadows.";

const DEFAULT_TASTE_GUARDRAILS =
  "Unless the selected intent explicitly asks for dark cuisine, food and drinks must look safe, edible, freshly served, and appealing. Portraits must remain natural, friendly, and recognizable. Avoid horror, corpse-like skin, mold, rot, gore, worms, disease, dirt, uncanny eyes, melted faces, and nauseating textures.";

const DIVERSITY_RULE = [
  "Avoid always producing the same warm postcard look. Push the selected style clearly: engraving should feel etched, airmail should feel blue and document-like, film archive should feel grainy and proof-like, coastal mail should feel airy and washed. Keep the subject unchanged.",
  "The result must still be the exact uploaded crop with the same elements and positions, only rendered in a stronger collectible stamp-art style."
].join("\n");

let sourceFileName = "stampvlog-image";
let sourceMimeType = "image/png";
let selection = { x: 0.25, y: 0.16, width: 0.5, height: 0.68 };
let interaction = null;

fields.imageInput.addEventListener("change", handleImageUpload);
fields.framedCanvas.addEventListener("pointerdown", startInteraction);
fields.framedCanvas.addEventListener("pointermove", updateInteraction);
fields.framedCanvas.addEventListener("pointerup", endInteraction);
fields.framedCanvas.addEventListener("pointercancel", endInteraction);
fields.generateButton.addEventListener("click", () => {
  generatePrompt();
  if (image.src) {
    updateProgress(2, "正在匹配这张图适合的邮票语气", "已按原项目 Agent Prompt 拼好当前框选区域的提示词。");
  }
});
fields.copyButton.addEventListener("click", copyPrompt);
fields.downloadFramed.addEventListener("click", () => saveCanvas(createFramedExport(), "framed-original"));
fields.downloadCrop.addEventListener("click", () => saveCanvas(createCropExport(), "cropped-part"));

[fields.personRole, fields.stylePreset].forEach((field) => {
  field.addEventListener("input", () => {
    generatePrompt();
    if (image.src) {
      updateProgress(2, "正在匹配这张图适合的邮票语气", "提示词已随样式或用户补充要求更新。");
    }
  });
});

setButtonsEnabled(false);
updateProgress(0, "导入素材后，开始邮票创作", "先上传图片，再框选要做成邮票的重点区域。");
generatePrompt();

function handleImageUpload() {
  const file = fields.imageInput.files?.[0];
  if (!file) return;

  sourceFileName = file.name.replace(/\.[^.]+$/, "") || "stampvlog-image";
  sourceMimeType = normalizeExportMimeType(file.type);
  updateProgress(1, "已载入图片，正在准备邮票取景", "图片已拆开，红框会自动落在画面重点附近。");

  image.onload = () => {
    selection = getDefaultSelection(image.width, image.height);
    fields.emptyState.hidden = true;
    fields.cropEmptyState.hidden = true;
    fields.framedCanvas.classList.add("has-image");
    setButtonsEnabled(true);
    renderAll();
    updateProgress(2, "已识别主角，正在匹配风格", "拖动或缩放红框后，提示词和截取图会同步更新。");
  };
  image.src = URL.createObjectURL(file);
}

function getDefaultSelection(width, height) {
  return height > width
    ? { x: 0.18, y: 0.1, width: 0.64, height: 0.76 }
    : { x: 0.28, y: 0.12, width: 0.44, height: 0.76 };
}

function renderAll() {
  if (!image.src) return;

  drawFramedOriginal();
  drawCrop();
  generatePrompt();
}

function drawFramedOriginal() {
  const maxWidth = fields.framedCanvas.parentElement.clientWidth - 2;
  const scale = Math.min(1, maxWidth / image.width);
  const canvasWidth = Math.round(image.width * scale);
  const canvasHeight = Math.round(image.height * scale);

  fields.framedCanvas.width = canvasWidth;
  fields.framedCanvas.height = canvasHeight;

  framedContext.clearRect(0, 0, canvasWidth, canvasHeight);
  framedContext.drawImage(image, 0, 0, canvasWidth, canvasHeight);

  const rect = selectionToCanvasRect();
  framedContext.save();
  framedContext.fillStyle = "rgba(15, 12, 8, 0.42)";
  framedContext.fillRect(0, 0, canvasWidth, canvasHeight);
  framedContext.clearRect(rect.x, rect.y, rect.width, rect.height);
  framedContext.drawImage(
    image,
    rect.x / scale,
    rect.y / scale,
    rect.width / scale,
    rect.height / scale,
    rect.x,
    rect.y,
    rect.width,
    rect.height
  );
  framedContext.strokeStyle = "#b83d2d";
  framedContext.lineWidth = 4;
  framedContext.strokeRect(rect.x + 2, rect.y + 2, rect.width - 4, rect.height - 4);
  framedContext.fillStyle = "#fffaf0";
  getHandles(rect).forEach((handle) => {
    framedContext.fillRect(handle.x - 6, handle.y - 6, 12, 12);
    framedContext.strokeRect(handle.x - 6, handle.y - 6, 12, 12);
  });
  framedContext.restore();
}

function drawCrop() {
  const source = selectionToImageRect();
  const maxWidth = fields.cropCanvas.parentElement.clientWidth - 2;
  const scale = Math.min(1, maxWidth / source.width);
  const canvasWidth = Math.max(1, Math.round(source.width * scale));
  const canvasHeight = Math.max(1, Math.round(source.height * scale));

  fields.cropCanvas.width = canvasWidth;
  fields.cropCanvas.height = canvasHeight;
  cropContext.clearRect(0, 0, canvasWidth, canvasHeight);
  cropContext.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    0,
    0,
    canvasWidth,
    canvasHeight
  );
}

function selectionToCanvasRect() {
  return {
    x: selection.x * fields.framedCanvas.width,
    y: selection.y * fields.framedCanvas.height,
    width: selection.width * fields.framedCanvas.width,
    height: selection.height * fields.framedCanvas.height
  };
}

function selectionToImageRect() {
  return {
    x: Math.round(selection.x * image.width),
    y: Math.round(selection.y * image.height),
    width: Math.round(selection.width * image.width),
    height: Math.round(selection.height * image.height)
  };
}

function getHandles(rect) {
  return [
    { name: "nw", x: rect.x, y: rect.y },
    { name: "ne", x: rect.x + rect.width, y: rect.y },
    { name: "sw", x: rect.x, y: rect.y + rect.height },
    { name: "se", x: rect.x + rect.width, y: rect.y + rect.height }
  ];
}

function startInteraction(event) {
  if (!image.src) return;

  const point = eventToCanvasPoint(event);
  const rect = selectionToCanvasRect();
  const handle = getHandles(rect).find((item) => distance(point, item) < 18);
  const inside =
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height;

  if (!handle && !inside) return;

  fields.framedCanvas.setPointerCapture(event.pointerId);
  fields.framedCanvas.classList.add("is-dragging");
  interaction = {
    mode: handle ? "resize" : "move",
    handle: handle?.name,
    startPoint: point,
    startSelection: { ...selection }
  };
}

function updateInteraction(event) {
  if (!interaction) return;

  const point = eventToCanvasPoint(event);
  const dx = (point.x - interaction.startPoint.x) / fields.framedCanvas.width;
  const dy = (point.y - interaction.startPoint.y) / fields.framedCanvas.height;

  selection =
    interaction.mode === "move"
      ? clampSelection({
          ...interaction.startSelection,
          x: interaction.startSelection.x + dx,
          y: interaction.startSelection.y + dy
        })
      : resizeSelection(interaction.startSelection, interaction.handle, dx, dy);

  renderAll();
}

function endInteraction(event) {
  if (!interaction) return;
  fields.framedCanvas.releasePointerCapture(event.pointerId);
  fields.framedCanvas.classList.remove("is-dragging");
  interaction = null;
  updateProgress(2, "主体区域已更新，正在匹配风格", "框选范围已同步到带框原图、截取图和 Agent 提示词。");
}

function resizeSelection(start, handle, dx, dy) {
  const minSize = 0.08;
  let next = { ...start };

  if (handle.includes("w")) {
    next.x = start.x + dx;
    next.width = start.width - dx;
  }
  if (handle.includes("e")) next.width = start.width + dx;
  if (handle.includes("n")) {
    next.y = start.y + dy;
    next.height = start.height - dy;
  }
  if (handle.includes("s")) next.height = start.height + dy;

  if (next.width < minSize) {
    next.width = minSize;
    if (handle.includes("w")) next.x = start.x + start.width - minSize;
  }
  if (next.height < minSize) {
    next.height = minSize;
    if (handle.includes("n")) next.y = start.y + start.height - minSize;
  }

  return clampSelection(next);
}

function clampSelection(next) {
  next.width = Math.min(Math.max(next.width, 0.08), 1);
  next.height = Math.min(Math.max(next.height, 0.08), 1);
  next.x = Math.min(Math.max(next.x, 0), 1 - next.width);
  next.y = Math.min(Math.max(next.y, 0), 1 - next.height);
  return next;
}

function eventToCanvasPoint(event) {
  const bounds = fields.framedCanvas.getBoundingClientRect();
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * fields.framedCanvas.width,
    y: ((event.clientY - bounds.top) / bounds.height) * fields.framedCanvas.height
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function generatePrompt() {
  const hasImage = Boolean(image.src);
  const userPrompt = fields.personRole.value.trim();
  const style = getStampVisualStyle(fields.stylePreset.value);
  const cropInfo = hasImage ? selectionToImageRect() : null;

  fields.promptOutput.value = [
    STATIC_STAMP_CROP_PROMPT,
    "",
    "COLLECTION STYLE DIRECTION:",
    "Selected collectible series: default stamp series.",
    "Mood and material direction: Turn this moment into a story-rich, tactile-paper, travel-memory postage stamp.",
    "Use this series direction only to choose color, print texture, ink treatment, paper feel, postal graphic details, and graphic rhythm.",
    "Never use the series direction to add new subjects, replace faces, change props, invent backgrounds, move the crop, or redesign the composition.",
    "Postal details may appear as subtle ink overlays, tiny denomination-like marks, cancellation texture, microtext-like decorative strokes, and edge accents inside the existing crop, but they must not create a new scene or change the subject.",
    "",
    "SELECTED STAMP STYLE DIRECTION:",
    `Outer stamp style selected by the user: ${style.name}.`,
    style.aiPrompt,
    "Use this selected stamp style as the dominant visual treatment. The series direction should tune mood and palette, while this stamp style should decide the print craft and surface finish.",
    "",
    "SELECTED IMAGE SUBJECT DIRECTION:",
    "User-selected image type: portrait.",
    PORTRAIT_SUBJECT_PROMPT,
    "This image type direction must improve rendering choices only. It must not add ingredients, people, props, scenery, text, plates, tableware, decorations, or any object that is not already visible in the exact crop.",
    "",
    "WHOLE IMAGE ANALYSIS:",
    "Detected scene type: unknown.",
    "Detected main content: No reliable scene summary returned.",
    "Detected mood: memory.",
    "Use the whole-image analysis only as context for choosing a suitable style. The generated output still must repaint the exact cropped region and preserve its content.",
    "",
    "USER INTENT DIRECTION:",
    "Selected intent: warm memory.",
    WARM_MEMORY_INTENT_PROMPT,
    "",
    "DEFAULT TASTE GUARDRAILS:",
    DEFAULT_TASTE_GUARDRAILS,
    "",
    "DIVERSITY RULE:",
    DIVERSITY_RULE,
    "",
    hasImage ? `Selected crop box: x=${cropInfo.x}px, y=${cropInfo.y}px, width=${cropInfo.width}px, height=${cropInfo.height}px.` : "",
    userPrompt ? `Additional user preference: ${userPrompt}` : ""
  ].join("\n");

  fields.copyStatus.textContent = "";
}

function getStampVisualStyle(styleId) {
  return STAMP_VISUAL_STYLES.find((style) => style.id === styleId) || STAMP_VISUAL_STYLES[0];
}

async function copyPrompt() {
  generatePrompt();
  await navigator.clipboard.writeText(fields.promptOutput.value);
  fields.copyStatus.textContent = "已复制。把“带框原图”和“截取图”一起上传给 GPT，然后粘贴这段文字。";
  updateProgress(4, "提示词已复制，可以交给 GPT", "现在上传两张图片并粘贴提示词，就能继续后面的 Agent 流程。");
}

function createFramedExport() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const rect = selectionToImageRect();

  canvas.width = image.width;
  canvas.height = image.height;
  context.drawImage(image, 0, 0);
  context.fillStyle = "rgba(15, 12, 8, 0.42)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.clearRect(rect.x, rect.y, rect.width, rect.height);
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height, rect.x, rect.y, rect.width, rect.height);
  context.strokeStyle = "#b83d2d";
  context.lineWidth = Math.max(8, Math.round(Math.min(image.width, image.height) * 0.008));
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);

  return canvas;
}

function createCropExport() {
  const source = selectionToImageRect();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  canvas.width = source.width;
  canvas.height = source.height;
  context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, source.width, source.height);

  return canvas;
}

async function saveCanvas(canvas, label) {
  if (!image.src) return;

  fields.saveStatus.textContent = "正在保存图片...";
  updateProgress(3, "正在上色、压纸纹、轻轻盖上邮戳", "正在把当前预览保存到项目 outputs 文件夹。");

  try {
    const exportMimeType = sourceMimeType;
    const extension = mimeTypeToExtension(exportMimeType);
    const response = await fetch("/save-image", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        fileName: `${sourceFileName}-${label}.${extension}`,
        imageData: canvas.toDataURL(exportMimeType, 1),
        mimeType: exportMimeType
      })
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "保存失败");
    }

    fields.saveStatus.textContent = `已保存到项目文件夹：${result.path}`;
    updateProgress(4, "邮票素材已经放入邮集", `已保存：${result.path}`);
  } catch (error) {
    fields.saveStatus.textContent = `保存失败：${error.message}`;
    updateProgress(2, "保存失败，请重新保存", error.message);
  }
}

function updateProgress(step = 0, title = "", message = "") {
  const steps = Array.from(fields.progressSteps.querySelectorAll("span"));
  const safeStep = Math.min(Math.max(Number(step) || 0, 0), steps.length - 1);
  const percentByStep = [0, 24, 48, 72, 100];
  const percent = percentByStep[safeStep] ?? 0;

  fields.progressTitle.textContent = title;
  fields.progressMessage.textContent = message;
  fields.progressPercent.textContent = `${percent}%`;
  fields.progressFill.style.width = `${percent}%`;
  steps.forEach((item, index) => {
    item.classList.toggle("is-active", index <= safeStep);
  });
}

function normalizeExportMimeType(mimeType = "") {
  return ["image/jpeg", "image/png", "image/webp"].includes(mimeType) ? mimeType : "image/png";
}

function mimeTypeToExtension(mimeType = "") {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function setButtonsEnabled(enabled) {
  fields.downloadFramed.disabled = !enabled;
  fields.downloadCrop.disabled = !enabled;
}

window.addEventListener("resize", () => {
  if (image.src) renderAll();
});
