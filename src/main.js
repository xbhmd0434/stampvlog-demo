import "./styles.css";
import "./stamp-enhancement/stamp-enhancement.css";
import {
  MOOD_TAGS,
  STAMP_SERIES,
  buildStampBackData,
  formatDisplayDate,
  generateStampSerialNumber,
  getSeriesById,
  getSeriesProgress,
  normalizeLegacyStamp,
  resolveStampSeries,
} from "./stamp-enhancement/stamp-data.js";

const app = document.querySelector("#app");
const fallbackPoster = "/assets/ec1732d429856945aa9e94f8340eb67f(1).png";
const MIN_VIDEO_SEGMENT_SECONDS = 4;
const MAX_VIDEO_SEGMENT_SECONDS = 8;
const VIDEO_TASK_POLL_INTERVAL_MS = 1500;
const VIDEO_TASK_ACTIVE_STATUSES = new Set(["processing", "generating", "compositing"]);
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
  "Return only the same crop with a new visual style. The frontend will paste it back into the original photo and add the outer stamp border.",
].join("\n");

function createEmptyCreatorState() {
  return {
    sourceType: "",
    sourceLabel: "",
    statusText: "",
    errorText: "",
    crop: null,
    normalizedCrop: null,
    sourceRect: null,
    previewMode: false,
    previewAssetType: "",
    generatedImage: null,
    previewImage: null,
    previewVideoUrl: "",
    regionVideoUrl: "",
    archiveImage: null,
    stampImage: null,
    stampStyleId: "",
    stampSubjectId: "auto",
    generationIntentId: "warm-memory",
    staticProgress: null,
    seriesDraft: null,
    panelCollapsed: false,
    sourceDuration: 0,
    segment: { start: 0, end: 0, duration: 0 },
    task: null,
    submitting: false,
  };
}

const state = {
  mode: "home",
  creator: createEmptyCreatorState(),
  location: {
    city: "珠海",
    district: "香洲",
    loading: true,
  },
};

const STAMP_VISUAL_STYLES = [
  {
    id: "classic-post",
    name: "Classic Post",
    paper: "rgba(250, 244, 231, 0.38)",
    ink: "rgba(137, 72, 61, 0.68)",
    softInk: "rgba(137, 72, 61, 0.34)",
    border: "rgba(255, 246, 224, 0.88)",
    hole: "rgba(245, 238, 220, 0.9)",
    label: "STAMPVLOG",
    mark: "POST",
    denomination: "36",
    issue: "POSTAGE MEMORY",
    micro: "STAMPVLOG MEMORY ISSUE",
    watermark: "SV",
    aiPrompt:
      "Classic postal souvenir: warm cream paper, copper-red cancellation ink, refined intaglio-like linework, light halftone grain, tasteful old-postcard aging, and crisp printed shadows.",
  },
  {
    id: "passport-blue",
    name: "Airmail Blue",
    paper: "rgba(228, 241, 244, 0.28)",
    ink: "rgba(36, 86, 112, 0.72)",
    softInk: "rgba(36, 86, 112, 0.32)",
    border: "rgba(231, 247, 250, 0.86)",
    hole: "rgba(226, 238, 240, 0.92)",
    label: "CITY LOG",
    mark: "VISA",
    denomination: "48",
    issue: "URBAN AIRMAIL",
    micro: "CITY LOG VERIFIED CROP",
    watermark: "CL",
    aiPrompt:
      "Airmail passport stamp: cool blue ink, clean transit graphics, airy negative space inside the crop, cyanotype shadows, precise registration marks, and restrained travel-document texture.",
  },
  {
    id: "film-archive",
    name: "Film Archive",
    paper: "rgba(246, 232, 205, 0.25)",
    ink: "rgba(53, 48, 42, 0.72)",
    softInk: "rgba(53, 48, 42, 0.28)",
    border: "rgba(255, 238, 202, 0.78)",
    hole: "rgba(236, 220, 190, 0.88)",
    label: "FRAME 24",
    mark: "MEMO",
    denomination: "24",
    issue: "ARCHIVE PROOF",
    micro: "FRAME 24 CONTACT SHEET",
    watermark: "F24",
    aiPrompt:
      "Film archive contact sheet: warm black ink, faded amber paper, documentary grain, lithographic poster contrast, annotation-like micro marks, and museum archive proof energy.",
  },
  {
    id: "coastal-mail",
    name: "Coastal Mail",
    paper: "rgba(231, 247, 240, 0.27)",
    ink: "rgba(30, 113, 120, 0.66)",
    softInk: "rgba(30, 113, 120, 0.28)",
    border: "rgba(239, 255, 248, 0.86)",
    hole: "rgba(229, 245, 238, 0.92)",
    label: "SLOW TRIP",
    mark: "SEA",
    denomination: "52",
    issue: "COASTAL POST",
    micro: "SLOW TRIP SEA MEMORY",
    watermark: "SEA",
    aiPrompt:
      "Coastal mail issue: pale sea-glass green, sun-bleached paper, watercolor wash over risograph grain, soft salt-air fading, relaxed wave-like cancellation texture, and fresh holiday print color.",
  },
];

const STAMP_SUBJECT_MODES = [
  {
    id: "auto",
    name: "自动判断",
    hint: "按画面内容自行选择",
    prompt:
      "Automatically identify the main subject type from the exact crop, then apply the most suitable stamp-art treatment while preserving every visible element.",
  },
  {
    id: "food",
    name: "食物",
    hint: "餐桌 / 咖啡 / 小吃",
    prompt:
      "Food-specific macaron filter: make the stamp feel like soft pastel food photography printed on collectible paper. Use high-key creamy daylight, soft diffused window light, pale macaron colors such as peach cream, butter yellow, pistachio green, milk blue, strawberry pink, and warm ivory only as the surrounding print palette. Preserve true food colors, appetite appeal, real ingredient texture, steam, sauce gloss, oil sheen, crumbs, condensation, plate edges, tableware, chopsticks, cups, wrappers, and tabletop contact shadows. Keep the dish recognizable and freshly served. Avoid plastic food, waxy surfaces, clay-like texture, toy-like simplification, over-smoothing, fake garnish, invented ingredients, flat stickers, icons, logos, hard neon, heavy contrast, dirty gray shadows, and over-clean menu-poster redesign.",
  },
  {
    id: "portrait",
    name: "人物",
    hint: "脸部 / 合照 / 自拍",
    prompt:
      "Portrait-specific treatment: preserve identity, facial structure, expression, skin tone, hands, hair, clothing, and pose. Avoid beautifying into a different person, replacing faces, masking eyes, or flattening skin into poster plastic.",
  },
  {
    id: "landscape",
    name: "风景",
    hint: "海边 / 山野 / 天空",
    prompt:
      "Landscape-specific treatment: preserve horizon, light direction, weather, skyline, plants, water, clouds, and depth. Use atmospheric ink, paper grain, and travel-label color while keeping the original place readable.",
  },
  {
    id: "city",
    name: "城市",
    hint: "街角 / 店铺 / 夜景",
    prompt:
      "City-specific treatment: preserve street signs as abstract shapes without inventing readable brand logos, keep building edges, traffic lights, shopfront rhythm, pavement texture, and urban light. Use graphic poster blocks and postal registration marks.",
  },
  {
    id: "object",
    name: "小物",
    hint: "票据 / 礼物 / 日用品",
    prompt:
      "Object-specific treatment: preserve the object's silhouette, material, labels as abstract marks, shadows, tabletop contact, and small details. Use collector-card clarity, archive proof texture, and careful edge contrast.",
  },
];

const STAMP_INTENT_MODES = [
  {
    id: "warm-memory",
    name: "温柔纪念",
    hint: "默认更温暖、干净、好收藏",
    prompt:
      "User intent: warm memory. Keep the scene gentle, cozy, appetizing for food, natural for people, and suitable for a treasured collectible stamp. Avoid horror, decay, dirt, sickness, uncanny faces, grotesque textures, and unpleasant shadows.",
  },
  {
    id: "beauty",
    name: "更好看",
    hint: "人像自然变美，食物更诱人",
    prompt:
      "User intent: flattering polish. For portraits, improve lighting, skin-friendly warmth, facial clarity, hair detail, and overall elegance without changing identity, age, facial structure, body shape, or expression. For food, make it freshly served and delicious while preserving the actual dish.",
  },
  {
    id: "faithful",
    name: "真实保留",
    hint: "像给今天盖一个邮戳",
    prompt:
      "User intent: faithful record. Preserve the original mood, subject, flaws, lighting direction, and real-life texture. Add only tactile stamp print treatment, paper grain, ink, and subtle postal details.",
  },
  {
    id: "prank",
    name: "朋友恶搞",
    hint: "好笑一点，但不要吓人",
    prompt:
      "User intent: playful prank. Make the result humorous, cute, exaggerated, meme-like, or silly through print color, stamps, tiny postal marks, and expressive texture, but keep faces recognizable and avoid gore, horror, humiliation, or hateful changes.",
  },
  {
    id: "dark-food",
    name: "暗黑料理",
    hint: "难吃也值得收藏",
    prompt:
      "User intent: dark cuisine joke. Only when the image contains food or drink, it may look intentionally strange, overcooked, chaotic, dramatic, smoky, or comically cursed as a collectible dark-cuisine stamp. Keep it playful rather than disgusting: no gore, worms, rot, bodily fluids, disease, or realistic contamination. For non-food images, treat this as a playful dark postcard without harming faces.",
  },
];

const STAMP_OVERLAY_BASE = "/assets/stamp-overlays/";
const STAMP_OVERLAY_PACKS = {
  "classic-post": {
    border: "border-classic-red.png",
    corner: "corner-guilloche-gold.png",
    denomination: "denomination-36.png",
    microtext: "microtext-memory.png",
    paper: "paper-grain-warm.png",
    postmark: "postmark-round-classic.png",
    watermark: "watermark-sv.png",
  },
  "passport-blue": {
    border: "border-airmail-blue.png",
    corner: "corner-guilloche-blue.png",
    denomination: "denomination-48.png",
    microtext: "microtext-airmail.png",
    paper: "paper-grain-cool.png",
    postmark: "postmark-airmail-wave.png",
    watermark: "watermark-sv.png",
  },
  "film-archive": {
    border: "border-film-archive.png",
    corner: "corner-paper-cut.png",
    denomination: "denomination-24.png",
    microtext: "microtext-memory.png",
    paper: "paper-grain-aged.png",
    postmark: "postmark-archive.png",
    watermark: "watermark-sv.png",
  },
  "coastal-mail": {
    border: "border-coastal-green.png",
    corner: "corner-coastal-green.png",
    denomination: "denomination-52.png",
    microtext: "microtext-coastal.png",
    paper: "paper-grain-coastal.png",
    postmark: "postmark-seaside.png",
    watermark: "watermark-sv.png",
  },
};

const STAMP_OVERLAY_PRELOAD_ORDER = ["paper", "watermark", "microtext", "corner", "postmark", "denomination", "border"];

const runtime = {
  stream: null,
  mediaUrl: "",
  rafId: 0,
  mediaLoopEnabled: false,
  lastRenderAt: 0,
  elements: {},
  bufferCanvas: document.createElement("canvas"),
  paintCanvas: document.createElement("canvas"),
  recorder: null,
  isRecording: false,
  sourceImage: null,
  sourceFile: null,
  pollTimerId: 0,
  creatorPanelScrollTop: 0,
  stampOverlayImageCache: new Map(),
};

window.addEventListener("resize", () => {
  if (state.mode === "creator" && state.creator.crop) {
    if (state.creator.sourceType === "image") {
      const stage = app.querySelector(".creator-stage");
      const mediaElement = runtime.elements.mediaElement;
      if (stage && mediaElement) {
        state.creator.sourceRect = computeSourceRect(mediaElement, stage.getBoundingClientRect());
      }
    }
    applyCropStyle();
  }
});

renderApp();
initLocation();

function renderApp() {
  const creatorPanelBody = app.querySelector("[data-creator-panel-body]");
  if (creatorPanelBody) {
    runtime.creatorPanelScrollTop = creatorPanelBody.scrollTop;
  }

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
  const { sourceType, sourceLabel, errorText, previewMode, previewAssetType, panelCollapsed } = state.creator;
  const hasMedia = Boolean(sourceType);
  const mediaMarkup = previewMode ? renderPreviewMode() : (hasMedia ? renderCreatorMedia() : renderCreatorPlaceholder());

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
          <div class="creator-meta creator-meta--compact">
            <span class="creator-badge">${previewMode ? (previewAssetType === "video" ? "视频结果" : "预览中") : (sourceLabel || "创作模式")}</span>
          </div>
          <button class="creator-pill" type="button" data-toggle-panel aria-label="${panelCollapsed ? "展开操作面板" : "收起操作面板"}">
            ${panelCollapsed ? "展开" : "折叠"}
          </button>
        </div>

        ${
          hasMedia && !state.creator.previewMode
            ? `
              <div class="crop-box" data-crop-box>
                <div class="crop-box__border"></div>
                <div class="crop-box__handle crop-box__handle--nw" data-crop-handle data-resize-dir="nw"></div>
                <div class="crop-box__handle crop-box__handle--n" data-crop-handle data-resize-dir="n"></div>
                <div class="crop-box__handle crop-box__handle--ne" data-crop-handle data-resize-dir="ne"></div>
                <div class="crop-box__handle crop-box__handle--e" data-crop-handle data-resize-dir="e"></div>
                <div class="crop-box__handle crop-box__handle--se" data-crop-handle data-resize-dir="se"></div>
                <div class="crop-box__handle crop-box__handle--s" data-crop-handle data-resize-dir="s"></div>
                <div class="crop-box__handle crop-box__handle--sw" data-crop-handle data-resize-dir="sw"></div>
                <div class="crop-box__handle crop-box__handle--w" data-crop-handle data-resize-dir="w"></div>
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

        ${renderCreatorPanel({
          hasMedia,
          sourceLabel,
          previewMode,
          previewAssetType,
          panelCollapsed,
          sourceType,
          task: state.creator.task,
          submitting: state.creator.submitting,
        })}

        <input class="visually-hidden" data-file-input type="file" accept="image/*,video/*" />
      </section>
    </main>
  `;
}

function renderCreatorPanel({ hasMedia, sourceLabel, previewMode, previewAssetType, panelCollapsed, sourceType, task, submitting }) {
  const isVideoMode = sourceType === "video";
  const title = previewMode
    ? previewAssetType === "video"
      ? "局部邮票化视频已生成完成"
      : "已生成邮票预览，可保存到邮集"
    : hasMedia
    ? isVideoMode
      ? "框选视频区域并选择时间段，创建局部邮票化任务"
      : "框选画面重点，生成实况邮票"
    : "导入素材后，开始邮票创作";
  const helperText = previewMode
    ? previewAssetType === "video"
      ? "最终成片保留原视频时间轴与音轨，当前展示的是局部邮票化后的完整视频结果。"
      : "预览已套用邮票边框与叠加效果，可直接保存，也可以返回继续调整选区。"
    : hasMedia
    ? isVideoMode
      ? "视频模式会提交归一化选区与时间段到新后端任务接口，并自动轮询最终成片。"
      : "支持 JPG/PNG/WebP/GIF 与视频素材，拖动选区后即可生成邮票。"
    : "支持 JPG/PNG/WebP/GIF、MP4/MOV，也可以先打开相机再开始。";
  const dateTag = new Date().toISOString().slice(0, 7).replace("-", ".");
  const tags = getCreatorPanelTags({ hasMedia, sourceLabel, previewMode, previewAssetType, task, sourceType });
  const label = getCreatorPanelLabel({ hasMedia, sourceLabel, previewMode, sourceType });
  const hintText = state.creator.statusText || helperText;

  return `
    <div class="creator-panel${panelCollapsed ? " is-collapsed" : ""}" data-creator-panel>
      <button class="creator-panel__toggle" type="button" data-toggle-panel aria-expanded="${panelCollapsed ? "false" : "true"}" aria-label="${panelCollapsed ? "展开操作面板" : "收起操作面板"}">
        <span class="creator-panel__grabber"></span>
        <span class="creator-panel__toggle-text">${panelCollapsed ? "展开操作" : "收起操作"}</span>
        <span class="creator-panel__toggle-icon">${panelCollapsed ? "⌃" : "⌄"}</span>
      </button>
      <div class="creator-panel__body" data-creator-panel-body>
        <div class="creator-panel__header">
          <div class="creator-panel__title-wrap">
            <span class="creator-panel__ready">${previewMode ? "PREVIEW" : "READY"}</span>
            <h2 class="creator-panel__title">${title}</h2>
          </div>
          <span class="creator-panel__date">${dateTag}</span>
        </div>
        <div class="creator-panel__divider" aria-hidden="true"></div>
        <div class="creator-panel__chips">
          ${tags.map((tag) => `<span class="creator-panel__chip">${tag}</span>`).join("")}
        </div>
        <div class="creator-panel__field">
          <span class="creator-panel__field-label">标签</span>
          <div class="creator-panel__field-value">${label}</div>
        </div>
        <p class="creator-panel__hint">${hintText}</p>
        ${hasMedia && !previewMode && sourceType !== "video" ? renderStaticStampProgress() : ""}
        ${hasMedia && !previewMode && sourceType !== "video" ? renderSeriesCreatorGuide() : ""}
        ${hasMedia && !previewMode && sourceType !== "video" ? renderStampSubjectGuide() : ""}
        ${hasMedia && !previewMode && sourceType !== "video" ? renderStampIntentGuide() : ""}
        ${hasMedia && sourceType !== "video" ? renderStampStyleGuide() : ""}
        ${isVideoMode ? renderVideoTaskSection({ task, submitting, previewMode }) : ""}
        ${previewMode ? renderPreviewActions({ previewAssetType }) : renderEditorActions({ sourceType, submitting, task })}
      </div>
    </div>
  `;
}

function renderSeriesCreatorGuide() {
  const draft = state.creator.seriesDraft || {};
  const defaultSeries = resolveStampSeries({
    location: `${state.location.city} · ${state.location.district}`,
  });
  const selectedSeries = getSeriesById(draft.seriesId || defaultSeries.id);
  const customName = escapeHtml(draft.customSeriesName || "");
  const customDescription = escapeHtml(draft.customSeriesDescription || "");

  return `
    <section class="series-guide" aria-label="邮票系列选择">
      <div class="series-guide__header">
        <div>
          <span>COLLECTION</span>
          <strong>选择一个集邮系列</strong>
        </div>
        <small>生成后会收录进对应邮集目标</small>
      </div>
      <div class="series-guide__samples">
        ${STAMP_SERIES.map((series) => `
          <label class="series-sample">
            <input type="radio" name="creator-series" value="${series.id}" ${series.id === selectedSeries.id ? "checked" : ""} />
            <img src="${series.sampleAsset}" alt="${series.name} 样张" />
            <span>${series.name}</span>
          </label>
        `).join("")}
      </div>
      <div class="series-guide__story" data-series-story>
        ${renderSeriesStory(defaultSeries)}
      </div>
      <details class="series-custom">
        <summary>自定义我的系列描述</summary>
        <input data-custom-series-name maxlength="16" value="${customName}" placeholder="系列名，例如：毕业碎片" />
        <textarea data-custom-series-description maxlength="120" placeholder="描述这个系列想收集什么画面，例如：收集离开校园前那些没有说出口的瞬间。">${customDescription}</textarea>
      </details>
    </section>
  `;
}

function renderStampSubjectGuide() {
  const selectedId = state.creator.stampSubjectId || "auto";

  return `
    <section class="stamp-subject-guide" aria-label="生成邮票图像题材选择">
      <div class="series-guide__header">
        <div>
          <span>IMAGE TYPE</span>
          <strong>选择生成图像题材</strong>
        </div>
        <small>不改选区，只影响 AI 怎么处理画面</small>
      </div>
      <div class="stamp-subject-guide__samples">
        ${STAMP_SUBJECT_MODES.map((mode) => `
          <label class="stamp-subject-sample">
            <input type="radio" name="stamp-subject" value="${mode.id}" ${mode.id === selectedId ? "checked" : ""} />
            <strong>${mode.name}</strong>
            <span>${mode.hint}</span>
          </label>
        `).join("")}
      </div>
    </section>
  `;
}

function renderStampIntentGuide() {
  const selectedId = state.creator.generationIntentId || "warm-memory";

  return `
    <section class="stamp-intent-guide" aria-label="生成意图选择">
      <div class="series-guide__header">
        <div>
          <span>MOOD</span>
          <strong>这次想生成什么感觉</strong>
        </div>
        <small>默认会保护美食和人像，不会阴森恶心</small>
      </div>
      <div class="stamp-intent-guide__samples">
        ${STAMP_INTENT_MODES.map((mode) => `
          <label class="stamp-intent-sample">
            <input type="radio" name="stamp-intent" value="${mode.id}" ${mode.id === selectedId ? "checked" : ""} />
            <strong>${mode.name}</strong>
            <span>${mode.hint}</span>
          </label>
        `).join("")}
      </div>
    </section>
  `;
}

function renderStampStyleGuide() {
  const selectedId = state.creator.stampStyleId || STAMP_VISUAL_STYLES[0].id;

  return `
    <section class="stamp-style-guide" aria-label="邮票样式选择">
      <div class="series-guide__header">
        <div>
          <span>STAMP STYLE</span>
          <strong>选择邮票外框样式</strong>
        </div>
        <small>AI 只生成风格图，外框由前端叠加</small>
      </div>
      <div class="stamp-style-guide__samples">
        ${STAMP_VISUAL_STYLES.map((style) => {
          const pack = getStampOverlayPack(style.id);
          const borderSrc = getStampOverlayAssetSrc(pack.border);
          return `
            <label class="stamp-style-sample">
              <input type="radio" name="stamp-style" value="${style.id}" ${style.id === selectedId ? "checked" : ""} />
              <img src="${borderSrc}" alt="${style.name || style.label} 样式" />
              <span>${style.name || style.label}</span>
            </label>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function renderSeriesStory(series) {
  return `
    <strong>${series.description}</strong>
    <ul>
      ${series.scenes.map((scene) => `<li>${scene}</li>`).join("")}
    </ul>
  `;
}

function readCreatorSeriesDraft() {
  const selectedId = app.querySelector("input[name='creator-series']:checked")?.value || "daily";
  const series = getSeriesById(selectedId);
  const customSeriesName = (app.querySelector("[data-custom-series-name]")?.value || "").trim();
  const customSeriesDescription = (app.querySelector("[data-custom-series-description]")?.value || "").trim();

  return {
    seriesId: series.id,
    customSeriesName,
    customSeriesDescription,
    customSeriesTarget: customSeriesName ? 3 : series.target,
  };
}

function readCreatorStampStyleId() {
  const selectedStyleId = app.querySelector("input[name='stamp-style']:checked")?.value || state.creator.stampStyleId;
  return getStampVisualStyle(selectedStyleId).id;
}

function readCreatorStampSubjectId() {
  const selectedSubjectId = app.querySelector("input[name='stamp-subject']:checked")?.value || state.creator.stampSubjectId || "auto";
  return getStampSubjectMode(selectedSubjectId).id;
}

function readCreatorGenerationIntentId() {
  const selectedIntentId = app.querySelector("input[name='stamp-intent']:checked")?.value || state.creator.generationIntentId || "warm-memory";
  return getStampIntentMode(selectedIntentId).id;
}

function renderStaticStampProgress() {
  const progress = state.creator.staticProgress;
  if (!progress?.active) return "";
  const percent = clamp(Math.round(Number(progress.percent || 0)), 0, 100);
  const steps = [
    "拆开照片",
    "识别主角",
    "匹配风格",
    "上色盖戳",
    "放入邮集",
  ];
  return `
    <section class="static-stamp-progress" aria-label="邮票生成进度">
      <div class="static-stamp-progress__top">
        <strong>${progress.title || "正在生成邮票"}</strong>
        <span>${percent}%</span>
      </div>
      <span class="static-stamp-progress__track">
        <span class="static-stamp-progress__fill" style="width:${percent}%"></span>
      </span>
      <div class="static-stamp-progress__steps">
        ${steps.map((step, index) => `<span class="${index <= Number(progress.step || 0) ? "is-active" : ""}">${step}</span>`).join("")}
      </div>
      <p>${progress.message || "正在把这张照片印成一枚今天的邮票。"}</p>
    </section>
  `;
}

function buildSeriesAwareStaticPrompt(seriesDraft = {}, analysis = null) {
  const series = getSeriesById(seriesDraft.seriesId);
  const stampStyle = getStampVisualStyle(state.creator.stampStyleId);
  const stampSubject = getStampSubjectMode(state.creator.stampSubjectId);
  const intent = getStampIntentMode(state.creator.generationIntentId);
  const customDescription = (seriesDraft.customSeriesDescription || "").trim();
  const customName = (seriesDraft.customSeriesName || "").trim();
  const sceneContext = customDescription || `${series.description} ${series.scenePrompt}`;
  const sceneType = analysis?.sceneType || analysis?.subjectType || "unknown";
  const subjectSummary = analysis?.subjectSummary || analysis?.note || "No reliable scene summary returned.";
  const mood = analysis?.mood || analysis?.theme || "memory";
  const safetyNotes = Array.isArray(analysis?.safetyNotes) ? analysis.safetyNotes.join("; ") : "";

  return [
    STATIC_STAMP_CROP_PROMPT,
    "",
    "COLLECTION STYLE DIRECTION:",
    `Selected collectible series: ${customName || series.name}.`,
    `Mood and material direction: ${sceneContext}.`,
    "Use this series direction only to choose color, print texture, ink treatment, paper feel, postal graphic details, and graphic rhythm.",
    "Never use the series direction to add new subjects, replace faces, change props, invent backgrounds, move the crop, or redesign the composition.",
    "Postal details may appear as subtle ink overlays, tiny denomination-like marks, cancellation texture, microtext-like decorative strokes, and edge accents inside the existing crop, but they must not create a new scene or change the subject.",
    "",
    "SELECTED STAMP STYLE DIRECTION:",
    `Outer stamp style selected by the user: ${stampStyle.name}.`,
    stampStyle.aiPrompt,
    "Use this selected stamp style as the dominant visual treatment. The series direction should tune mood and palette, while this stamp style should decide the print craft and surface finish.",
    "",
    "SELECTED IMAGE SUBJECT DIRECTION:",
    `User-selected image type: ${stampSubject.name}.`,
    stampSubject.prompt,
    "This image type direction must improve rendering choices only. It must not add ingredients, people, props, scenery, text, plates, tableware, decorations, or any object that is not already visible in the exact crop.",
    "",
    "WHOLE IMAGE ANALYSIS:",
    `Detected scene type: ${sceneType}.`,
    `Detected main content: ${subjectSummary}.`,
    `Detected mood: ${mood}.`,
    safetyNotes ? `Extra safety notes: ${safetyNotes}.` : "",
    "Use the whole-image analysis only as context for choosing a suitable style. The generated output still must repaint the exact cropped region and preserve its content.",
    "",
    "USER INTENT DIRECTION:",
    `Selected intent: ${intent.name}.`,
    intent.prompt,
    "",
    "DEFAULT TASTE GUARDRAILS:",
    "Unless the selected intent explicitly asks for dark cuisine, food and drinks must look safe, edible, freshly served, and appealing. Portraits must remain natural, friendly, and recognizable. Avoid horror, corpse-like skin, mold, rot, gore, worms, disease, dirt, uncanny eyes, melted faces, and nauseating textures.",
    "If the selected intent is dark cuisine, keep the joke collectible and playful rather than realistically disgusting or unsafe.",
    "",
    "DIVERSITY RULE:",
    "Avoid always producing the same warm postcard look. Push the selected style clearly: engraving should feel etched, airmail should feel blue and document-like, film archive should feel grainy and proof-like, coastal mail should feel airy and washed. Keep the subject unchanged.",
    "The result must still be the exact uploaded crop with the same elements and positions, only rendered in a stronger collectible stamp-art style.",
  ].join("\n");
}

function renderEditorActions({ sourceType, submitting, task }) {
  if (sourceType === "video") {
    const disabled = submitting || isVideoTaskPending(task);
    return `
      <div class="creator-panel__actions creator-panel__actions--video">
        <button class="creator-action creator-action--soft" type="button" data-open-album ${disabled ? "disabled" : ""}>
          <span class="creator-action__icon">${galleryIcon()}</span>
          <span>重选素材</span>
        </button>
        <button class="creator-action creator-action--ghost" type="button" data-reset-crop ${disabled ? "disabled" : ""}>
          <span class="creator-action__icon">${closeIcon()}</span>
          <span>重置选区</span>
        </button>
        <button class="creator-action creator-action--primary" type="button" data-capture aria-label="创建视频任务" ${disabled ? "disabled" : ""}>
          <span class="creator-action__icon">${sparkleIcon()}</span>
          <span>${submitting ? "创建中" : isVideoTaskPending(task) ? "处理中" : "创建任务"}</span>
        </button>
      </div>
    `;
  }

  return `
    <div class="creator-panel__actions">
      <button class="creator-action creator-action--soft" type="button" data-open-camera>
        <span class="creator-action__icon">${cameraIcon()}</span>
        <span>相机</span>
      </button>
      <button class="creator-action creator-action--ghost" type="button" data-reset-crop>
        <span class="creator-action__icon">${closeIcon()}</span>
        <span>重置</span>
      </button>
      <button class="creator-action creator-action--primary" type="button" data-capture aria-label="生成邮票">
        <span class="creator-action__icon">${sparkleIcon()}</span>
        <span>生成邮票</span>
      </button>
      <button class="creator-action creator-action--dark${runtime.isRecording ? " is-recording" : ""}" type="button" data-record aria-label="录像">
        <span class="creator-action__icon">${runtime.isRecording ? closeIcon() : sparkleIcon()}</span>
        <span>${runtime.isRecording ? "停止" : "录像"}</span>
      </button>
      <button class="creator-action creator-action--soft" type="button" data-open-album>
        <span class="creator-action__icon">${galleryIcon()}</span>
        <span>相册</span>
      </button>
    </div>
  `;
}

function renderPreviewActions({ previewAssetType }) {
  if (previewAssetType === "video") {
    return `
      <div class="creator-panel__actions creator-panel__actions--preview">
        <button class="creator-action creator-action--ghost" type="button" data-cancel-preview aria-label="继续编辑">
          <span class="creator-action__icon">${closeIcon()}</span>
          <span>继续编辑</span>
        </button>
        <button class="creator-action creator-action--primary" type="button" data-finish-preview aria-label="返回首页">
          <span class="creator-action__icon">${galleryIcon()}</span>
          <span>返回首页</span>
        </button>
      </div>
    `;
  }

  return `
    ${renderStampBackForm()}
    <div class="creator-panel__actions creator-panel__actions--preview">
      <button class="creator-action creator-action--ghost" type="button" data-cancel-preview aria-label="继续编辑">
        <span class="creator-action__icon">${closeIcon()}</span>
        <span>继续编辑</span>
      </button>
      <button class="creator-action creator-action--primary" type="button" data-save-stamp aria-label="保存到邮集">
        <span class="creator-action__icon">${sparkleIcon()}</span>
        <span>保存到邮集</span>
      </button>
      <button class="creator-action creator-action--soft" type="button" data-download-preview aria-label="下载邮票">
        <span class="creator-action__icon">${galleryIcon()}</span>
        <span>下载邮票</span>
      </button>
      <button class="creator-action creator-action--soft" type="button" data-download-original-preview aria-label="下载带邮票原图">
        <span class="creator-action__icon">${galleryIcon()}</span>
        <span>下载原图</span>
      </button>
    </div>
  `;
}

function renderStampBackForm() {
  const stamps = loadStamps();
  const now = new Date();
  const serialNumber = generateStampSerialNumber(stamps, now);
  const draft = state.creator.seriesDraft || {};
  const series = getSeriesById(draft.seriesId) || resolveStampSeries({
    location: `${state.location.city} · ${state.location.district}`,
  });
  const today = now.toISOString().slice(0, 10);
  const seriesName = draft.customSeriesName || series.name;
  const seriesDescription = draft.customSeriesDescription || series.description;

  return `
    <div class="stamp-back-form" data-stamp-back-form>
      <div class="stamp-back-form__meta">
        <span>${serialNumber}</span>
        <span>系列 ${seriesName}</span>
        <span>${formatDisplayDate(now)}</span>
      </div>
      <p class="stamp-back-form__series-note">${seriesDescription}</p>
      <div class="stamp-back-form__row">
        <label>
          寄给谁
          <input data-back-recipient maxlength="20" value="未来的自己" />
        </label>
        <label>
          情绪标签
          <select data-back-mood>
            ${MOOD_TAGS.map((tag) => `<option value="${tag}">${tag}</option>`).join("")}
          </select>
        </label>
      </div>
      <label>
        此刻想说什么
        <textarea data-back-note maxlength="80" placeholder="写一句给未来的话">把今天寄给未来。</textarea>
      </label>
      <div class="stamp-back-form__row">
        <label>
          所属系列
          <select data-back-series>
            ${STAMP_SERIES.map((item) => `<option value="${item.id}" ${item.id === series.id ? "selected" : ""}>${item.name} · ${item.target} 张</option>`).join("")}
          </select>
        </label>
        <label>
          留给未来
          <input data-back-open-at type="date" min="${today}" />
        </label>
      </div>
    </div>
  `;
}

function renderVideoTaskSection({ task, submitting, previewMode }) {
  if (previewMode && state.creator.previewAssetType !== "video") {
    return "";
  }

  const segment = task?.edit?.segment || state.creator.segment;
  const crop = task?.edit?.crop || state.creator.normalizedCrop;
  const duration = Number(state.creator.sourceDuration || 0);
  const hasDuration = duration > 0;
  const statusLabel = task
    ? `${getRegionTaskStageLabel(task.stage)} · ${Math.round(Number(task.progress || 0))}%`
    : submitting
    ? "任务创建中"
    : "待创建";
  const start = formatSeconds(segment?.start || 0);
  const end = formatSeconds(segment?.end || 0);
  const clipLength = formatSeconds(segment?.duration || 0);
  const cropLabel = crop
    ? `x ${formatDecimal(crop.x)} / y ${formatDecimal(crop.y)} / w ${formatDecimal(crop.width)} / h ${formatDecimal(crop.height)}`
    : "等待视频加载后计算";
  const maxTime = hasDuration ? duration.toFixed(1) : "0";
  const disableInputs = previewMode || submitting || isVideoTaskPending(task) || !hasDuration;

  return `
    <div class="creator-task-card">
      <div class="creator-task-card__header">
        <strong>视频任务</strong>
        <span>${statusLabel}</span>
      </div>
      <div class="creator-task-card__grid">
        <div class="creator-task-card__item">
          <span>归一化选区</span>
          <strong>${cropLabel}</strong>
        </div>
        <div class="creator-task-card__item">
          <span>时间段</span>
          <strong>${start}s - ${end}s (${clipLength}s)</strong>
        </div>
      </div>
      ${
        task
          ? `
            <div class="creator-task-progress" aria-label="任务进度">
              <span class="creator-task-progress__track">
                <span class="creator-task-progress__fill" style="width:${Math.round(Number(task.progress || 0))}%"></span>
              </span>
              <small>${task.message || "任务处理中"}</small>
            </div>
          `
          : ""
      }
      <div class="creator-range-group">
        <label class="creator-range">
          <span>开始时间 ${start}s</span>
          <input type="range" min="0" max="${maxTime}" step="0.1" value="${segment?.start || 0}" data-segment-start ${disableInputs ? "disabled" : ""} />
        </label>
        <label class="creator-range">
          <span>结束时间 ${end}s</span>
          <input type="range" min="0.1" max="${maxTime}" step="0.1" value="${segment?.end || 0}" data-segment-end ${disableInputs ? "disabled" : ""} />
        </label>
      </div>
      <p class="creator-task-card__note">单次处理时长需在 ${MIN_VIDEO_SEGMENT_SECONDS} 到 ${MAX_VIDEO_SEGMENT_SECONDS} 秒之间，提交时会以归一化 crop 与时间段传给 /api/video-region-stamp-tasks。</p>
    </div>
  `;
}

function getCreatorPanelTags({ hasMedia, sourceLabel, previewMode, previewAssetType, task, sourceType }) {
  const tags = [
    sourceLabel || "CITY WALK",
    previewMode ? (previewAssetType === "video" ? "VIDEO READY" : "STAMP READY") : (sourceType === "video" ? "REGION TASK" : "FOCUS STAMP"),
  ];
  if (task?.stage) {
    tags.push(getRegionTaskStageLabel(task.stage));
  } else if (state.creator.errorText) {
    tags.push("需要处理");
  } else if (hasMedia) {
    tags.push("等待生成");
  } else {
    tags.push("等待上传");
  }
  return tags;
}

function getCreatorPanelLabel({ hasMedia, sourceLabel, previewMode, sourceType }) {
  if (previewMode) {
    return sourceType === "video" ? "STAMPVLOG VIDEO RESULT" : "STAMPVLOG PREVIEW";
  }
  if (!hasMedia) {
    return "TRAVEL VLOG";
  }
  const locationLabel = [state.location.city, state.location.district].filter(Boolean).join(" ");
  return (locationLabel || sourceLabel || "TRAVEL VLOG").toUpperCase();
}

function renderPreviewMode() {
  if (state.creator.previewAssetType === "video" && state.creator.previewVideoUrl) {
    return `
      <div class="creator-video-result">
        <video
          class="creator-preview creator-preview--video"
          data-preview-video
          src="${state.creator.previewVideoUrl}"
          poster="${fallbackPoster}"
          playsinline
          controls
          preload="metadata"
        ></video>
        ${
          state.creator.regionVideoUrl
            ? `<p class="creator-video-result__note">已完成局部片段生成并贴回原视频，当前展示最终成片。</p>`
            : ""
        }
      </div>
    `;
  }

  if (state.creator.previewImage) {
    return `<img class="creator-preview" data-preview-image src="${state.creator.previewImage}" alt="邮票预览" />`;
  }
  return `<canvas class="creator-preview" data-preview-canvas></canvas>`;
}

function renderCreatorMedia() {
  const sourceType = state.creator.sourceType;
  if (sourceType === "image") {
    return `<img class="creator-media creator-media--image" data-media-element src="${runtime.mediaUrl}" alt="已导入图片" />`;
  }

  const poster = sourceType === "video" ? ` poster="${fallbackPoster}"` : "";
  return `
    <video
      class="creator-media creator-media--video"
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
  const seriesProgress = getSeriesProgress(stamps);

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
          ? ""
          : `
            <section class="archive-series" aria-label="系列收集进度">
              ${seriesProgress.map((series) => {
                const percent = Math.min(100, Math.round((series.count / series.target) * 100));
                return `
                  <button class="archive-series__item" type="button" data-series-detail="${series.id}">
                    <strong>${series.name}</strong>
                    <span>${series.count}/${series.target}${series.completed ? " · 已完成" : ""}</span>
                    <div class="archive-series__track" aria-hidden="true">
                      <i class="archive-series__fill" style="width:${percent}%"></i>
                    </div>
                  </button>
                `;
              }).join("")}
            </section>
          `
      }

      ${
        isEmpty
          ? `
            <div class="archive-empty">
              <span class="archive-empty__icon">📭</span>
              <p>你的邮集还是空的</p>
              <small>打开相机或上传图片，创作第一张邮票</small>
            </div>
            ${renderArchiveSeriesCatalog()}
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
                  <span class="archive-card__badge">${s.seriesName}</span>
                  <div class="archive-card__info">
                    <span>${s.date}</span>
                    <small>${s.location}</small>
                    <small class="archive-card__serial">${s.serialNumber}</small>
                  </div>
                  <div class="archive-card__downloads" aria-label="下载选项">
                    <button class="archive-card__download" type="button" data-download-stamp="${s.id}" aria-label="下载单枚邮票">邮票</button>
                    <button class="archive-card__download archive-card__download--original" type="button" data-download-original="${s.id}" aria-label="下载带邮票原图">原图</button>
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

function renderArchiveSeriesCatalog() {
  return `
    <section class="archive-series-catalog" aria-label="可收集系列">
      <div class="archive-series-catalog__header">
        <strong>可收集的 6 个系列</strong>
        <span>每个系列都有自己的情景任务和目标张数</span>
      </div>
      <div class="archive-series-catalog__grid">
        ${STAMP_SERIES.map((series) => `
          <button class="archive-series-sample" type="button" data-series-detail="${series.id}">
            <img src="${series.sampleAsset}" alt="${series.name} 样张" />
            <div>
              <strong>${series.name}</strong>
              <span>${series.target} 张成套</span>
              <p>${series.scenes.slice(0, 2).join(" / ")}</p>
            </div>
          </button>
        `).join("")}
      </div>
    </section>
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

  app.querySelectorAll("[data-download-stamp]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const stamp = loadStamps().find((item) => item.id === btn.dataset.downloadStamp);
      if (stamp) downloadStampAsset(stamp);
    });
  });

  app.querySelectorAll("[data-download-original]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const stamp = loadStamps().find((item) => item.id === btn.dataset.downloadOriginal);
      if (stamp) downloadOriginalAsset(stamp);
    });
  });

  app.querySelectorAll("[data-stamp-id]").forEach(card => {
    card.addEventListener("click", () => {
      const stamp = loadStamps().find((item) => item.id === card.dataset.stampId);
      if (stamp) showStampPreview(stamp);
    });
  });

  app.querySelectorAll("[data-series-detail]").forEach((button) => {
    button.addEventListener("click", () => {
      showSeriesPreview(button.dataset.seriesDetail);
    });
  });
}

function showSeriesPreview(seriesId) {
  const stamps = loadStamps();
  const progress = getSeriesProgress(stamps);
  const series = progress.find((item) => item.id === seriesId) || getSeriesById(seriesId);
  const completed = series.count >= series.target;
  const remaining = Math.max(0, series.target - series.count);
  const seriesStamps = stamps.filter((stamp) => stamp.seriesId === series.id);
  const finalAsset = series.finalAsset || series.sampleAsset;
  const hiddenPrompt = buildHiddenStampPrompt(series, seriesStamps);

  const overlay = document.createElement("div");
  overlay.className = "stamp-preview-overlay";
  overlay.innerHTML = `
    <div class="series-preview">
      <button class="stamp-preview__close" type="button" aria-label="关闭">✕</button>
      <div class="series-preview__hero">
        <img src="${completed ? finalAsset : series.sampleAsset}" alt="${series.name} ${completed ? "隐藏邮票" : "样张"}" onerror="this.src='${series.sampleAsset}'" />
        <div>
          <span>${completed ? "隐藏邮票已解锁" : "集邮任务"}</span>
          <h2>${series.name}</h2>
          <p>${series.description}</p>
        </div>
      </div>
      <div class="series-preview__progress">
        <strong>${series.count}/${series.target}</strong>
        <span>${completed ? "已完成，可以展示最终隐藏邮票" : `还差 ${remaining} 张解锁最终邮票`}</span>
        <i style="width:${Math.min(100, Math.round((series.count / series.target) * 100))}%"></i>
      </div>
      <div class="series-preview__tasks">
        ${series.scenes.map((scene, index) => `
          <div class="${index < series.count ? "is-done" : ""}">
            <span>${index < series.count ? "DONE" : String(index + 1).padStart(2, "0")}</span>
            <p>${scene}</p>
          </div>
        `).join("")}
      </div>
      ${
        completed
          ? `
            <div class="series-preview__reward">
              <strong>专属隐藏邮票</strong>
              <p>已集齐的 ${seriesStamps.length} 张系列图片会作为风格记忆输入图片大模型，生成这枚只属于你的系列邮票。</p>
              <img src="${finalAsset}" alt="${series.name} 最终邮票" onerror="this.src='${series.sampleAsset}'" />
              <button class="series-preview__download" type="button" data-download-hidden-stamp="${series.id}">下载隐藏邮票</button>
            </div>
          `
          : `
            <div class="series-preview__locked">
              <strong>最终邮票未解锁</strong>
              <p>继续给这个系列保存邮票。集满后，会把这个系列里所有带邮票原图交给图片大模型，合成一枚有个人记忆纹理的隐藏邮票。</p>
            </div>
          `
      }
      <details class="series-preview__ai-note">
        <summary>生成逻辑</summary>
        <p>${escapeHtml(hiddenPrompt)}</p>
      </details>
      ${
        seriesStamps.length
          ? `
            <div class="series-preview__collected">
              ${seriesStamps.slice(0, 6).map((stamp) => `<img src="${stamp.originalImage || stamp.image}" alt="${series.name} 已收集图片" />`).join("")}
            </div>
          `
          : ""
      }
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.querySelector(".stamp-preview__close")?.addEventListener("click", () => overlay.remove());
  overlay.querySelector("[data-download-hidden-stamp]")?.addEventListener("click", () => {
    downloadFile(finalAsset, `stampvlog-hidden-${series.id}.png`);
  });
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) overlay.remove();
  });
}

function buildHiddenStampPrompt(series, seriesStamps = []) {
  const sampleCount = seriesStamps.length;
  const memories = seriesStamps
    .slice(0, 8)
    .map((stamp) => `${stamp.date || ""} ${stamp.location || ""} ${stamp.moodTag || ""} ${stamp.backNote || ""}`.trim())
    .filter(Boolean)
    .join("；");
  return [
    `把「${series.name}」系列里 ${sampleCount} 张用户图片作为参考图输入。`,
    "提取它们共同的色彩、地点感、构图习惯、人物/物件线索和情绪节奏。",
    "生成一枚新的收藏级邮票，不复刻某一张照片，而是像这个用户自己的视觉记忆总结。",
    `系列方向：${series.description}`,
    memories ? `用户记忆线索：${memories}` : "",
  ].filter(Boolean).join(" ");
}

function showStampPreview(stamp) {
  const originalImage = stamp.originalImage || stamp.image;
  const overlay = document.createElement("div");
  overlay.className = "stamp-preview-overlay";
  overlay.innerHTML = `
    <div class="stamp-preview">
      <div class="stamp-preview__tabs">
        <button class="is-active" type="button" data-preview-tab="original">原图</button>
        <button type="button" data-preview-tab="front">邮票</button>
        <button type="button" data-preview-tab="back">背面</button>
      </div>
      <div class="stamp-preview__face" data-preview-face="original">
        ${stamp.isVideo
          ? `<video src="${stamp.videoUrl}" controls playsinline></video>`
          : `<img src="${originalImage}" alt="带邮票原图" />`
        }
      </div>
      <div class="stamp-preview__face" data-preview-face="front">
        ${stamp.isVideo
          ? `<video src="${stamp.videoUrl}" controls playsinline></video>`
          : `<img src="${stamp.image}" alt="邮票大图" />`
        }
      </div>
      <div class="stamp-preview__face stamp-preview__back" data-preview-face="back" hidden>
        <p class="stamp-preview__note">${escapeHtml(stamp.backNote)}</p>
        <div class="stamp-preview__back-meta">
          <div>
            <span>寄给</span>
            <strong>${escapeHtml(stamp.recipient)}</strong>
          </div>
          <div>${escapeHtml(stamp.serialNumber)}</div>
          <div>${escapeHtml(stamp.location)} · ${escapeHtml(stamp.date)}</div>
          <div>${escapeHtml(stamp.seriesName)} · ${escapeHtml(stamp.moodTag)}</div>
          ${stamp.openAt ? `<div>留给未来：${escapeHtml(stamp.openAt)}</div>` : ""}
          <span class="stamp-preview__seal">STAMP</span>
        </div>
      </div>
      <div class="stamp-preview__actions">
        <button class="stamp-preview__download" type="button" data-download-current-stamp>下载单枚邮票</button>
        <button class="stamp-preview__download stamp-preview__download--original" type="button" data-download-current-original>下载带邮票原图</button>
      </div>
      <button class="stamp-preview__close" type="button">✕</button>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.querySelectorAll("[data-preview-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.previewTab;
      overlay.querySelectorAll("[data-preview-tab]").forEach((tab) => {
        tab.classList.toggle("is-active", tab === button);
      });
      overlay.querySelectorAll("[data-preview-face]").forEach((face) => {
        face.hidden = face.dataset.previewFace !== target;
      });
    });
  });
  overlay.querySelector(".stamp-preview__close")?.addEventListener("click", () => {
    overlay.remove();
  });
  overlay.querySelector("[data-download-current-stamp]")?.addEventListener("click", () => {
    downloadStampAsset(stamp);
  });
  overlay.querySelector("[data-download-current-original]")?.addEventListener("click", () => {
    downloadOriginalAsset(stamp);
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
  };

  app.querySelector("[data-back-home]")?.addEventListener("click", leaveCreatorMode);
  app.querySelectorAll("[data-open-album]").forEach((button) => {
    button.addEventListener("click", () => fileInput?.click());
  });
  app.querySelectorAll("[data-open-camera]").forEach((button) => {
    button.addEventListener("click", openCamera);
  });
  app.querySelector("[data-capture]")?.addEventListener("click", generateAIStamp);
  app.querySelector("[data-record]")?.addEventListener("click", toggleRecording);
  app.querySelectorAll("[data-toggle-panel]").forEach((button) => {
    button.addEventListener("click", toggleCreatorPanel);
  });
  app.querySelector("[data-reset-crop]")?.addEventListener("click", resetCropBox);
  app.querySelector("[data-segment-start]")?.addEventListener("input", (event) => {
    updateVideoSegment("start", event.target.value);
  });
  app.querySelector("[data-segment-end]")?.addEventListener("input", (event) => {
    updateVideoSegment("end", event.target.value);
  });
  fileInput?.addEventListener("change", handleFileSelection);

  if (mediaElement) {
    bindMediaElement(mediaElement);
  }

  if (state.creator.previewMode && state.creator.previewAssetType === "image" && !state.creator.previewImage) {
    window.requestAnimationFrame(() => {
      drawPreviewCanvas();
    });
  } else if (!state.creator.previewMode) {
    initCropBox();
  }

  app.querySelector("[data-save-stamp]")?.addEventListener("click", savePreviewStamp);
  app.querySelector("[data-download-preview]")?.addEventListener("click", downloadPreviewStamp);
  app.querySelector("[data-download-original-preview]")?.addEventListener("click", downloadPreviewOriginal);
  app.querySelector("[data-cancel-preview]")?.addEventListener("click", cancelPreview);
  app.querySelector("[data-finish-preview]")?.addEventListener("click", leaveCreatorMode);
  app.querySelectorAll("input[name='creator-series']").forEach((input) => {
    input.addEventListener("change", () => {
      const series = getSeriesById(input.value);
      const story = app.querySelector("[data-series-story]");
      if (story) story.innerHTML = renderSeriesStory(series);
    });
  });
  app.querySelectorAll("input[name='stamp-style']").forEach((input) => {
    input.addEventListener("change", async () => {
      state.creator.stampStyleId = getStampVisualStyle(input.value).id;
      await preloadStampOverlayAssets(state.creator.stampStyleId);
      if (state.creator.previewMode && state.creator.previewAssetType === "image") {
        refreshPreviewStampArtifacts();
      }
      renderApp();
    });
  });
  app.querySelectorAll("input[name='stamp-subject']").forEach((input) => {
    input.addEventListener("change", () => {
      state.creator.stampSubjectId = getStampSubjectMode(input.value).id;
    });
  });
  app.querySelectorAll("input[name='stamp-intent']").forEach((input) => {
    input.addEventListener("change", () => {
      state.creator.generationIntentId = getStampIntentMode(input.value).id;
    });
  });

  const creatorPanelBody = app.querySelector("[data-creator-panel-body]");
  if (creatorPanelBody) {
    creatorPanelBody.scrollTop = runtime.creatorPanelScrollTop;
    creatorPanelBody.addEventListener("scroll", () => {
      runtime.creatorPanelScrollTop = creatorPanelBody.scrollTop;
    });
  }
}

function drawPreviewCanvas() {
  const canvas = app.querySelector("[data-preview-canvas]");
  if (!canvas) return;
  const stage = app.querySelector(".creator-stage");
  if (!stage) return;
  const stageRect = stage.getBoundingClientRect();
  canvas.width = stageRect.width;
  canvas.height = stageRect.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#101518";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  try {
    composeStampOnCanvas(ctx, stageRect);
  } catch {
    updateCreatorStatus("预览生成中，请稍候片刻。");
    window.requestAnimationFrame(() => {
      drawPreviewCanvas();
    });
  }
}

function composeStampOnCanvas(ctx, stageRect) {
  const sourceImage = runtime.sourceImage;
  const generatedImage = state.creator.generatedImage;
  if (!sourceImage || !generatedImage) return;

  const sr = state.creator.sourceRect;
  if (!sr) return;

  ctx.drawImage(sourceImage, sr.x, sr.y, sr.w, sr.h);

  const crop = state.creator.crop;
  if (!crop) return;

  drawStructurePreservingCrop(ctx, sourceImage, generatedImage, sr, crop, crop.x, crop.y, crop.w, crop.h);

  drawPerforatedBorder(ctx, crop.x, crop.y, crop.w, crop.h, state.creator.stampStyleId);
  drawStampOverlay(ctx, crop.x, crop.y, crop.w, crop.h, state.creator.stampStyleId);
}

function getSourceDimensions(sourceImage) {
  const width = sourceImage.naturalWidth || sourceImage.videoWidth || sourceImage.width || 0;
  const height = sourceImage.naturalHeight || sourceImage.videoHeight || sourceImage.height || 0;
  return { width, height };
}

function getSourceCropPixels(sourceImage, sourceRect, crop) {
  const sourceSize = getSourceDimensions(sourceImage);
  if (!sourceSize.width || !sourceSize.height || !sourceRect?.w || !sourceRect?.h || !crop) {
    return null;
  }
  const scaleX = sourceSize.width / sourceRect.w;
  const scaleY = sourceSize.height / sourceRect.h;
  const sx = clamp(Math.round((crop.x - sourceRect.x) * scaleX), 0, sourceSize.width - 1);
  const sy = clamp(Math.round((crop.y - sourceRect.y) * scaleY), 0, sourceSize.height - 1);
  const sw = clamp(Math.round(crop.w * scaleX), 1, sourceSize.width - sx);
  const sh = clamp(Math.round(crop.h * scaleY), 1, sourceSize.height - sy);
  return { sx, sy, sw, sh };
}

function drawStructurePreservingCrop(ctx, sourceImage, generatedImage, sourceRect, crop, dx, dy, dw, dh) {
  ctx.drawImage(generatedImage, dx, dy, dw, dh);
}

function buildPreviewStampImage(sourceImage, generatedImage, sourceRect, crop, stageWidth, stageHeight) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, stageWidth);
  canvas.height = Math.max(1, stageHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#101518";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(sourceImage, sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h);
  drawStructurePreservingCrop(ctx, sourceImage, generatedImage, sourceRect, crop, crop.x, crop.y, crop.w, crop.h);
  drawPerforatedBorder(ctx, crop.x, crop.y, crop.w, crop.h, state.creator.stampStyleId);
  drawStampOverlay(ctx, crop.x, crop.y, crop.w, crop.h, state.creator.stampStyleId);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function drawCoverMediaFrame(ctx, mediaElement, targetWidth, targetHeight) {
  const sourceSize = getSourceDimensions(mediaElement);
  const mediaW = sourceSize.width;
  const mediaH = sourceSize.height;
  if (!mediaW || !mediaH || !targetWidth || !targetHeight) return false;
  const scale = Math.max(targetWidth / mediaW, targetHeight / mediaH);
  const drawW = mediaW * scale;
  const drawH = mediaH * scale;
  const drawX = (targetWidth - drawW) / 2;
  const drawY = (targetHeight - drawH) / 2;
  ctx.drawImage(mediaElement, drawX, drawY, drawW, drawH);
  return true;
}

function nextAnimationFrame() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

async function getRealtimeFrameSource(mediaElement) {
  if (!mediaElement) return null;

  if (typeof mediaElement.requestVideoFrameCallback === "function") {
    await new Promise((resolve) => {
      mediaElement.requestVideoFrameCallback(() => resolve());
    });
  } else {
    await nextAnimationFrame();
  }

  const sourceSize = getSourceDimensions(mediaElement);
  if (!sourceSize.width || !sourceSize.height) return null;

  const frameCanvas = document.createElement("canvas");
  frameCanvas.width = sourceSize.width;
  frameCanvas.height = sourceSize.height;
  const frameCtx = frameCanvas.getContext("2d");
  if (!frameCtx) return null;

  try {
    frameCtx.drawImage(mediaElement, 0, 0, frameCanvas.width, frameCanvas.height);
  } catch {
    return null;
  }

  return frameCanvas;
}

async function captureRealtimeSourceFrame() {
  const mediaElement = runtime.elements.mediaElement;
  const stage = app.querySelector(".creator-stage");
  if (!mediaElement || !stage) return null;
  const frameSource = await getRealtimeFrameSource(mediaElement);
  if (!frameSource) return null;
  const stageRect = stage.getBoundingClientRect();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(stageRect.width));
  canvas.height = Math.max(1, Math.round(stageRect.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const ok = drawCoverMediaFrame(ctx, frameSource, canvas.width, canvas.height);
  if (!ok) return null;
  return {
    image: canvas,
    sourceRect: {
      x: 0,
      y: 0,
      w: canvas.width,
      h: canvas.height,
    },
  };
}

function captureSourceForGeneration() {
  if (state.creator.sourceType === "image") {
    const sourceImage = runtime.elements.mediaElement?.complete
      ? runtime.elements.mediaElement
      : runtime.sourceImage;
    const sourceRect = state.creator.sourceRect;
    if (!sourceImage || !sourceRect) return null;
    return { sourceImage, sourceRect };
  }

  const captured = captureRealtimeSourceFrame();
  if (!captured) return null;
  return {
    sourceImage: captured.image,
    sourceRect: captured.sourceRect,
  };
}

function prepareStampArtifacts(generatedImage, preparedSource) {
  let crop = state.creator.crop;
  const stage = app.querySelector(".creator-stage");
  if (!crop || !stage) return null;
  const stageRect = stage.getBoundingClientRect();

  const sourceImage = preparedSource?.sourceImage || runtime.sourceImage;
  const sourceRect = preparedSource?.sourceRect || state.creator.sourceRect;

  if (!sourceImage || !sourceRect) return null;

  if (state.creator.sourceType === "image") {
    crop = clampCropToBounds(crop, sourceRect, 1, 1);
    state.creator.crop = crop;
  }

  runtime.sourceImage = sourceImage;
  state.creator.sourceRect = sourceRect;

  const previewImage = buildPreviewStampImage(
    sourceImage,
    generatedImage,
    sourceRect,
    crop,
    Math.max(1, Math.round(stageRect.width)),
    Math.max(1, Math.round(stageRect.height)),
  );
  const archiveImage = buildArchiveStampImage(sourceImage, generatedImage, sourceRect, crop);
  const stampImage = buildCollectedStampImage(sourceImage, generatedImage, sourceRect, crop);

  if (!previewImage || !archiveImage || !stampImage) return null;

  return { previewImage, archiveImage, stampImage };
}

function refreshPreviewStampArtifacts() {
  if (!state.creator.generatedImage) return;
  const sourceImage = runtime.sourceImage;
  const sourceRect = state.creator.sourceRect;
  if (!sourceImage || !sourceRect) return;
  const artifacts = prepareStampArtifacts(state.creator.generatedImage, {
    sourceImage,
    sourceRect,
  });
  if (!artifacts) return;
  state.creator.previewImage = artifacts.previewImage;
  state.creator.archiveImage = artifacts.archiveImage;
  state.creator.stampImage = artifacts.stampImage;
}

function getImageCropPixels(mediaElement, crop, sourceRect) {
  const mediaW = mediaElement.naturalWidth || mediaElement.videoWidth || mediaElement.width || 0;
  const mediaH = mediaElement.naturalHeight || mediaElement.videoHeight || mediaElement.height || 0;
  if (!mediaW || !mediaH || !crop || !sourceRect?.w || !sourceRect?.h) return null;

  const safeCrop = clampCropToBounds(crop, sourceRect, 1, 1);
  const scaleX = mediaW / sourceRect.w;
  const scaleY = mediaH / sourceRect.h;
  const sx = clamp(Math.round((safeCrop.x - sourceRect.x) * scaleX), 0, mediaW - 1);
  const sy = clamp(Math.round((safeCrop.y - sourceRect.y) * scaleY), 0, mediaH - 1);
  const sw = clamp(Math.round(safeCrop.w * scaleX), 1, mediaW - sx);
  const sh = clamp(Math.round(safeCrop.h * scaleY), 1, mediaH - sy);

  return {
    sx,
    sy,
    sw,
    sh,
    displayCrop: safeCrop,
  };
}

function drawStampOnOriginal(sourceImage, generatedImage, sourceRect, crop) {
  const sourceSize = getSourceDimensions(sourceImage);
  const canvas = document.createElement("canvas");
  canvas.width = sourceSize.width;
  canvas.height = sourceSize.height;
  const ctx = canvas.getContext("2d");

  ctx.drawImage(sourceImage, 0, 0);

  const scaleX = sourceSize.width / sourceRect.w;
  const scaleY = sourceSize.height / sourceRect.h;
  const dx = (crop.x - sourceRect.x) * scaleX;
  const dy = (crop.y - sourceRect.y) * scaleY;
  const dw = crop.w * scaleX;
  const dh = crop.h * scaleY;

  drawStructurePreservingCrop(ctx, sourceImage, generatedImage, sourceRect, crop, dx, dy, dw, dh);

  drawPerforatedBorder(ctx, dx, dy, dw, dh, state.creator.stampStyleId);
  drawStampOverlay(ctx, dx, dy, dw, dh, state.creator.stampStyleId);

  return canvas.toDataURL("image/png", 0.92);
}

function buildArchiveStampImage(sourceImage, generatedImage, sourceRect, crop) {
  const sourceSize = getSourceDimensions(sourceImage);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(sourceSize.width, sourceSize.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sourceSize.width * scale));
  canvas.height = Math.max(1, Math.round(sourceSize.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(sourceImage, 0, 0, canvas.width, canvas.height);

  const scaleX = canvas.width / sourceRect.w;
  const scaleY = canvas.height / sourceRect.h;
  const dx = (crop.x - sourceRect.x) * scaleX;
  const dy = (crop.y - sourceRect.y) * scaleY;
  const dw = crop.w * scaleX;
  const dh = crop.h * scaleY;

  drawStructurePreservingCrop(ctx, sourceImage, generatedImage, sourceRect, crop, dx, dy, dw, dh);
  drawPerforatedBorder(ctx, dx, dy, dw, dh, state.creator.stampStyleId);
  drawStampOverlay(ctx, dx, dy, dw, dh, state.creator.stampStyleId);

  return canvas.toDataURL("image/jpeg", 0.88);
}

function buildCollectedStampImage(sourceImage, generatedImage, sourceRect, crop) {
  const cropPixels = getSourceCropPixels(sourceImage, sourceRect, crop);
  if (!cropPixels) return null;

  const stampSize = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = stampSize;
  canvas.height = stampSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#f6f1e8";
  ctx.fillRect(0, 0, stampSize, stampSize);

  const padding = 82;
  const inner = padding + 28;
  const contentSize = stampSize - inner * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(inner, inner, contentSize, contentSize, 28);
  ctx.clip();
  ctx.drawImage(generatedImage, inner, inner, contentSize, contentSize);
  ctx.restore();

  drawPerforatedBorder(ctx, padding, padding, stampSize - padding * 2, stampSize - padding * 2, state.creator.stampStyleId);
  drawStampOverlay(ctx, padding, padding, stampSize - padding * 2, stampSize - padding * 2, state.creator.stampStyleId);

  return canvas.toDataURL("image/png");
}

function bindMediaElement(mediaElement) {
  if (state.creator.sourceType === "image") {
    const syncImageSourceRect = () => {
      const stage = app.querySelector(".creator-stage");
      if (!stage) return;
      window.requestAnimationFrame(() => {
        const nextRect = computeSourceRect(mediaElement, stage.getBoundingClientRect());
        if (!nextRect) return;
        const previousRect = state.creator.sourceRect;
        if (state.creator.crop && previousRect) {
          state.creator.crop = clampCropToBounds(
            remapCropBetweenSourceRects(state.creator.crop, previousRect, nextRect),
            nextRect,
            72,
            72,
          );
        }
        state.creator.sourceRect = nextRect;
        applyCropStyle();
      });
    };

    mediaElement.addEventListener("load", () => {
      syncImageSourceRect();
      runtime.sourceImage = mediaElement;
      updateCreatorStatus("已载入图片，拖动裁切框选取邮票区域。");
    });
    mediaElement.addEventListener("error", () => {
      failCreator("图片加载失败，请重新选择素材。");
    });
    if (mediaElement.complete) {
      syncImageSourceRect();
      runtime.sourceImage = mediaElement;
      updateCreatorStatus("已载入图片，拖动裁切框选取邮票区域。");
    }
    return;
  }

  attachMediaSource(mediaElement);
  mediaElement.addEventListener("loadedmetadata", async () => {
    if (state.creator.sourceType === "video") {
      const previousDuration = state.creator.sourceDuration;
      syncVideoSegmentWithDuration(mediaElement.duration);
      syncVideoCropSelection();
      if (Math.abs(previousDuration - state.creator.sourceDuration) > 0.001) {
        renderApp();
        return;
      }
    }
    try {
      await mediaElement.play();
    } catch (error) {
      if (state.creator.sourceType === "video") {
        updateCreatorStatus("视频已载入，可点击重新选择素材。");
      }
    }
    if (mediaElement !== runtime.elements.mediaElement || state.creator.previewMode) {
      return;
    }
    if (!isVideoTaskPending(state.creator.task)) {
      updateCreatorStatus(
        state.creator.sourceType === "camera"
          ? "实时相机已连接，拖动裁切框选取邮票区域。"
          : "视频已载入，拖动选区并选择时间段后即可创建任务。",
      );
    }
    if (state.creator.sourceType !== "image") {
      startMediaLoop();
    }
  });

  mediaElement.addEventListener("error", () => {
    failCreator(state.creator.sourceType === "camera" ? "相机画面不可用，请稍后再试或改用相册。" : "视频加载失败，请重新选择文件。");
  });
}

function recenterCropOnSourceRect() {
  const sr = state.creator.sourceRect;
  if (!sr || !state.creator.crop) return;
  const crop = state.creator.crop;
  const maxW = sr.w * 0.85;
  const maxH = sr.h * 0.75;
  const newW = Math.min(crop.w, maxW);
  const newH = Math.min(crop.h, maxH);
  state.creator.crop = {
    x: sr.x + (sr.w - newW) / 2,
    y: sr.y + (sr.h - newH) / 2,
    w: newW,
    h: newH,
  };
  applyCropStyle();
}

function remapCropBetweenSourceRects(crop, previousRect, nextRect) {
  if (!crop || !previousRect?.w || !previousRect?.h || !nextRect?.w || !nextRect?.h) {
    return crop;
  }

  return {
    x: nextRect.x + ((crop.x - previousRect.x) / previousRect.w) * nextRect.w,
    y: nextRect.y + ((crop.y - previousRect.y) / previousRect.h) * nextRect.h,
    w: (crop.w / previousRect.w) * nextRect.w,
    h: (crop.h / previousRect.h) * nextRect.h,
  };
}

function resetCropBox() {
  if (!state.creator.crop) return;
  if (state.creator.sourceType === "image" && state.creator.sourceRect) {
    recenterCropOnSourceRect();
    updateCreatorStatus("已重置选区，可继续拖动调整。");
    return;
  }

  const stage = app.querySelector(".creator-stage");
  if (!stage) return;
  const stageRect = stage.getBoundingClientRect();
  const initialW = Math.min(260, stageRect.width * 0.65);
  const initialH = Math.min(320, stageRect.height * 0.55);
  state.creator.crop = {
    x: (stageRect.width - initialW) / 2,
    y: (stageRect.height - initialH) / 2,
    w: initialW,
    h: initialH,
  };
  applyCropStyle();
  updateCreatorStatus("已重置选区，可继续拖动调整。");
}

function initCropBox() {
  const cropBox = app.querySelector("[data-crop-box]");
  const stage = app.querySelector(".creator-stage");
  if (!cropBox || !stage) return;

  const stageRect = stage.getBoundingClientRect();
  const sr = state.creator.sourceRect;
  const bounds = (state.creator.sourceType === "image" && sr) ? sr : { x: 0, y: 0, w: stageRect.width, h: stageRect.height };
  const minW = 72;
  const minH = 72;

  if (!state.creator.crop) {
    const initialW = Math.min(260, bounds.w * 0.65);
    const initialH = Math.min(320, bounds.h * 0.55);
    state.creator.crop = {
      x: bounds.x + (bounds.w - initialW) / 2,
      y: bounds.y + (bounds.h - initialH) / 2,
      w: initialW,
      h: initialH,
    };
  } else {
    state.creator.crop = clampCropToBounds(state.creator.crop, bounds, minW, minH);
  }
  applyCropStyle();

  let dragging = false;
  let resizing = false;
  let resizeDir = "";
  let startX, startY, startCrop;

  cropBox.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest("[data-crop-handle]");
    if (handle) {
      resizing = true;
      resizeDir = handle.dataset.resizeDir || "se";
    } else {
      dragging = true;
    }
    startX = e.clientX;
    startY = e.clientY;
    startCrop = { ...state.creator.crop };
    cropBox.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  cropBox.addEventListener("pointermove", (e) => {
    if (!dragging && !resizing) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const sr2 = state.creator.sourceRect;
    const lim = (state.creator.sourceType === "image" && sr2) ? sr2 : { x: 0, y: 0, w: stageRect.width, h: stageRect.height };

    if (dragging) {
      let nx = startCrop.x + dx;
      let ny = startCrop.y + dy;
      nx = Math.max(lim.x, Math.min(nx, lim.x + lim.w - state.creator.crop.w));
      ny = Math.max(lim.y, Math.min(ny, lim.y + lim.h - state.creator.crop.h));
      state.creator.crop.x = nx;
      state.creator.crop.y = ny;
    }

    if (resizing) {
      state.creator.crop = resizeCropBox({
        startCrop,
        dx,
        dy,
        bounds: lim,
        minW,
        minH,
        direction: resizeDir,
      });
    }

    applyCropStyle();
  });

  const stopInteraction = () => {
    dragging = false;
    resizing = false;
    resizeDir = "";
  };

  cropBox.addEventListener("pointerup", stopInteraction);
  cropBox.addEventListener("pointercancel", stopInteraction);
  cropBox.addEventListener("lostpointercapture", stopInteraction);
}

function resizeCropBox({ startCrop, dx, dy, bounds, minW, minH, direction }) {
  const next = { ...startCrop };
  const left = startCrop.x;
  const top = startCrop.y;
  const right = startCrop.x + startCrop.w;
  const bottom = startCrop.y + startCrop.h;
  const minX = bounds.x;
  const minY = bounds.y;
  const maxRight = bounds.x + bounds.w;
  const maxBottom = bounds.y + bounds.h;

  if (direction.includes("e")) {
    next.w = clamp(startCrop.w + dx, minW, maxRight - left);
  }
  if (direction.includes("s")) {
    next.h = clamp(startCrop.h + dy, minH, maxBottom - top);
  }
  if (direction.includes("w")) {
    const nextLeft = clamp(left + dx, minX, right - minW);
    next.x = nextLeft;
    next.w = right - nextLeft;
  }
  if (direction.includes("n")) {
    const nextTop = clamp(top + dy, minY, bottom - minH);
    next.y = nextTop;
    next.h = bottom - nextTop;
  }

  next.x = clamp(next.x, minX, maxRight - next.w);
  next.y = clamp(next.y, minY, maxBottom - next.h);
  next.w = clamp(next.w, minW, maxRight - next.x);
  next.h = clamp(next.h, minH, maxBottom - next.y);

  return next;
}

function applyCropStyle() {
  const cropBox = app.querySelector("[data-crop-box]");
  if (!cropBox || !state.creator.crop) return;
  const { x, y, w, h } = state.creator.crop;
  cropBox.style.left = x + "px";
  cropBox.style.top = y + "px";
  cropBox.style.width = w + "px";
  cropBox.style.height = h + "px";
  syncVideoCropSelection();
}

function clampCropToBounds(crop, bounds, minW, minH) {
  const next = {
    x: crop.x,
    y: crop.y,
    w: crop.w,
    h: crop.h,
  };
  next.w = clamp(next.w, minW, bounds.w);
  next.h = clamp(next.h, minH, bounds.h);
  next.x = clamp(next.x, bounds.x, bounds.x + bounds.w - next.w);
  next.y = clamp(next.y, bounds.y, bounds.y + bounds.h - next.h);
  return next;
}

function normalizeCropPayload(crop) {
  if (!crop) return null;
  const x = clamp(Number(crop.x ?? 0), 0, 1);
  const y = clamp(Number(crop.y ?? 0), 0, 1);
  const width = clamp(Number(crop.width ?? 0), 0.05, 1);
  const height = clamp(Number(crop.height ?? 0), 0.05, 1);
  return {
    x,
    y,
    width: Math.min(width, 1 - x),
    height: Math.min(height, 1 - y),
  };
}

function computeCoverPlacement(mediaWidth, mediaHeight, containerWidth, containerHeight) {
  if (!mediaWidth || !mediaHeight || !containerWidth || !containerHeight) {
    return null;
  }
  const scale = Math.max(containerWidth / mediaWidth, containerHeight / mediaHeight);
  const drawWidth = mediaWidth * scale;
  const drawHeight = mediaHeight * scale;
  return {
    drawWidth,
    drawHeight,
    offsetX: (containerWidth - drawWidth) / 2,
    offsetY: (containerHeight - drawHeight) / 2,
  };
}

function getCurrentNormalizedCrop() {
  const crop = state.creator.crop;
  const mediaElement = runtime.elements.mediaElement;
  const mediaStage = runtime.elements.mediaStage || app.querySelector("[data-media-stage]");
  if (!crop || !mediaElement || !mediaStage) {
    return null;
  }

  if (state.creator.sourceType === "image" && state.creator.sourceRect) {
    const sr = state.creator.sourceRect;
    return normalizeCropPayload({
      x: (crop.x - sr.x) / sr.w,
      y: (crop.y - sr.y) / sr.h,
      width: crop.w / sr.w,
      height: crop.h / sr.h,
    });
  }

  if (state.creator.sourceType !== "video") {
    return null;
  }

  const stageRect = mediaStage.getBoundingClientRect();
  const sourceSize = getSourceDimensions(mediaElement);
  const placement = computeCoverPlacement(sourceSize.width, sourceSize.height, stageRect.width, stageRect.height);
  if (!placement) {
    return null;
  }

  return normalizeCropPayload({
    x: (crop.x - placement.offsetX) / placement.drawWidth,
    y: (crop.y - placement.offsetY) / placement.drawHeight,
    width: crop.w / placement.drawWidth,
    height: crop.h / placement.drawHeight,
  });
}

function syncVideoCropSelection() {
  if (state.creator.sourceType !== "video") {
    state.creator.normalizedCrop = null;
    return;
  }
  state.creator.normalizedCrop = getCurrentNormalizedCrop();
}

function normalizeVideoSegment(segment, durationSeconds) {
  const safeDuration = Math.max(Number(durationSeconds) || 0, 0);
  if (!safeDuration) {
    return { start: 0, end: 0, duration: 0 };
  }
  const maxSpan = Math.min(MAX_VIDEO_SEGMENT_SECONDS, safeDuration);
  const minSpan = Math.min(MIN_VIDEO_SEGMENT_SECONDS, maxSpan);
  let start = clamp(Number(segment?.start ?? 0), 0, safeDuration);
  let end = clamp(Number(segment?.end ?? maxSpan), 0, safeDuration);

  if (end <= start) {
    end = Math.min(safeDuration, start + minSpan);
  }
  if (end - start > maxSpan) {
    end = Math.min(safeDuration, start + maxSpan);
  }
  if (end - start < minSpan) {
    end = Math.min(safeDuration, start + minSpan);
  }
  if (end <= start) {
    start = Math.max(0, end - minSpan);
  }
  if (end - start < minSpan) {
    start = Math.max(0, end - minSpan);
    end = Math.min(safeDuration, start + minSpan);
  }

  return {
    start: Number(start.toFixed(3)),
    end: Number(end.toFixed(3)),
    duration: Number((end - start).toFixed(3)),
  };
}

function syncVideoSegmentWithDuration(durationSeconds) {
  const existing = state.creator.segment || { start: 0, end: 0 };
  const safeDuration = Math.max(Number(durationSeconds) || 0, 0);
  state.creator.sourceDuration = safeDuration;
  state.creator.segment = normalizeVideoSegment(
    {
      start: existing.start,
      end: existing.end > 0 ? existing.end : Math.min(safeDuration, MAX_VIDEO_SEGMENT_SECONDS),
    },
    safeDuration,
  );
}

function updateVideoSegment(field, value) {
  const duration = state.creator.sourceDuration;
  const next = normalizeVideoSegment(
    {
      ...state.creator.segment,
      [field]: Number(value),
    },
    duration,
  );
  state.creator.segment = next;
  renderApp();
}

function formatSeconds(value) {
  return Number(value || 0).toFixed(1);
}

function formatDecimal(value) {
  return Number(value || 0).toFixed(3);
}

function isVideoTaskPending(task) {
  return VIDEO_TASK_ACTIVE_STATUSES.has(task?.status);
}

function getRegionTaskStageLabel(stage) {
  const stageMap = {
    preprocessing: "预处理",
    submitted: "已提交",
    queued: "排队中",
    processing: "处理中",
    generating: "生成中",
    downloading: "下载结果",
    compositing: "本地合成",
    succeeded: "已完成",
    failed: "失败",
  };
  return stageMap[stage] || String(stage || "待处理");
}

function stopVideoTaskPolling() {
  if (runtime.pollTimerId) {
    window.clearTimeout(runtime.pollTimerId);
    runtime.pollTimerId = 0;
  }
}

function scheduleVideoTaskPoll(taskId, delay = VIDEO_TASK_POLL_INTERVAL_MS) {
  stopVideoTaskPolling();
  runtime.pollTimerId = window.setTimeout(() => {
    pollVideoRegionTask(taskId);
  }, delay);
}

function applyVideoTask(task) {
  if (!task) return;

  state.creator.task = task;
  state.creator.submitting = false;
  state.creator.errorText = task.error || "";
  if (task.edit?.segment) {
    state.creator.segment = task.edit.segment;
  }
  if (task.edit?.crop) {
    state.creator.normalizedCrop = task.edit.crop;
  }

  if (task.status === "succeeded") {
    stopVideoTaskPolling();
    state.creator.previewMode = true;
    state.creator.previewAssetType = "video";
    state.creator.previewVideoUrl = task.result?.videoUrl || task.media?.finalVideo?.publicUrl || "";
    state.creator.regionVideoUrl = task.result?.regionVideoUrl || task.media?.regionOutput?.publicUrl || "";
    updateCreatorStatus(task.message || "局部邮票化视频已生成完成。");
    renderApp();
    return;
  }

  if (task.status === "failed") {
    stopVideoTaskPolling();
    state.creator.previewMode = false;
    state.creator.previewAssetType = "";
    state.creator.previewVideoUrl = "";
    state.creator.regionVideoUrl = "";
    updateCreatorStatus(task.message || task.error || "视频任务失败，请调整后重试。");
    renderApp();
    return;
  }

  updateCreatorStatus(task.message || "视频任务处理中...");
  renderApp();

  if (isVideoTaskPending(task)) {
    scheduleVideoTaskPoll(task.id);
  } else {
    stopVideoTaskPolling();
  }
}

async function submitVideoRegionTask() {
  if (state.creator.sourceType !== "video") {
    return;
  }

  const sourceFile = runtime.sourceFile;
  if (!sourceFile) {
    updateCreatorStatus("缺少视频文件，请重新选择素材。");
    return;
  }

  const crop = getCurrentNormalizedCrop();
  if (!crop) {
    updateCreatorStatus("请等待视频加载完成后再创建任务。");
    return;
  }

  const segment = normalizeVideoSegment(state.creator.segment, state.creator.sourceDuration);
  if (!segment.duration) {
    updateCreatorStatus("请先选择有效的视频时间段。");
    return;
  }

  stopVideoTaskPolling();
  state.creator.previewMode = false;
  state.creator.previewAssetType = "";
  state.creator.previewVideoUrl = "";
  state.creator.regionVideoUrl = "";
  state.creator.submitting = true;
  state.creator.errorText = "";
  state.creator.task = null;
  state.creator.normalizedCrop = crop;
  updateCreatorStatus("正在创建局部邮票化视频任务…");
  renderApp();

  try {
    const form = new FormData();
    form.append("file", sourceFile, sourceFile.name);
    form.append(
      "edit",
      JSON.stringify({
        crop,
        segment,
        styleId: "travel-memory",
        prompt: "Turn the selected region into a clean premium travel stamp animation while preserving framing and motion continuity.",
        quality: "720p",
      }),
    );

    const response = await fetch("/api/video-region-stamp-tasks", {
      method: "POST",
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "创建视频任务失败。");
      error.task = data.task || null;
      throw error;
    }
    applyVideoTask(data.task);
  } catch (error) {
    state.creator.submitting = false;
    if (error.task) {
      applyVideoTask(error.task);
      return;
    }
    state.creator.errorText = error.message || "创建视频任务失败。";
    updateCreatorStatus(state.creator.errorText);
    renderApp();
  }
}

async function pollVideoRegionTask(taskId) {
  if (!taskId) {
    return;
  }

  try {
    const response = await fetch(`/api/video-region-stamp-tasks/${taskId}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "轮询视频任务失败。");
    }
    applyVideoTask(data.task);
  } catch (error) {
    state.creator.errorText = error.message || "轮询视频任务失败。";
    updateCreatorStatus("任务状态同步失败，稍后自动重试…");
    renderApp();
    scheduleVideoTaskPoll(taskId, VIDEO_TASK_POLL_INTERVAL_MS * 2);
  }
}

function cropMediaToBase64() {
  const { mediaElement } = runtime.elements;
  if (!mediaElement || !state.creator.crop) return null;

  const stage = app.querySelector(".creator-stage");
  if (!stage) return null;

  const stageRect = stage.getBoundingClientRect();
  const crop = state.creator.crop;
  const mediaW = mediaElement.videoWidth || mediaElement.naturalWidth || 1024;
  const mediaH = mediaElement.videoHeight || mediaElement.naturalHeight || 1024;

  const sr = state.creator.sourceRect;
  let sx, sy, sw, sh;

  if (state.creator.sourceType === "image" && sr) {
    const cropPixels = getImageCropPixels(mediaElement, crop, sr);
    if (!cropPixels) return null;
    ({ sx, sy, sw, sh } = cropPixels);
    state.creator.crop = cropPixels.displayCrop;
  } else {
    const scaleX = mediaW / stageRect.width;
    const scaleY = mediaH / stageRect.height;
    sx = clamp(Math.round(crop.x * scaleX), 0, mediaW - 1);
    sy = clamp(Math.round(crop.y * scaleY), 0, mediaH - 1);
    sw = clamp(Math.round(crop.w * scaleX), 1, mediaW - sx);
    sh = clamp(Math.round(crop.h * scaleY), 1, mediaH - sy);
  }

  const canvas = document.createElement("canvas");
  const targetMaxSide = 1280;
  const targetMinSide = 768;
  const upscale = Math.min(
    targetMaxSide / Math.max(sw, sh),
    Math.max(1, targetMinSide / Math.min(sw, sh)),
  );
  canvas.width = Math.max(1, Math.round(sw * upscale));
  canvas.height = Math.max(1, Math.round(sh * upscale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mediaElement, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

function cropSnapshotCanvasToBase64(snapshotCanvas, crop) {
  const canvas = document.createElement("canvas");
  const cropW = Math.max(1, Math.round(crop.w));
  const cropH = Math.max(1, Math.round(crop.h));
  const targetMaxSide = 1280;
  const targetMinSide = 768;
  const upscale = Math.min(
    targetMaxSide / Math.max(cropW, cropH),
    Math.max(1, targetMinSide / Math.min(cropW, cropH)),
  );
  canvas.width = Math.max(1, Math.round(cropW * upscale));
  canvas.height = Math.max(1, Math.round(cropH * upscale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    snapshotCanvas,
    Math.round(crop.x),
    Math.round(crop.y),
    cropW,
    cropH,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas.toDataURL("image/png");
}

function sourceImageToBase64(sourceImage) {
  const sourceSize = getSourceDimensions(sourceImage);
  if (!sourceSize.width || !sourceSize.height) return null;
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(sourceSize.width, sourceSize.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sourceSize.width * scale));
  canvas.height = Math.max(1, Math.round(sourceSize.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceImage, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.88);
}

function setStaticStampProgress({ step = 0, percent = 0, title = "正在生成邮票", message = "" } = {}) {
  state.creator.staticProgress = {
    active: true,
    step,
    percent,
    title,
    message,
  };
  renderApp();
}

function clearStaticStampProgress() {
  state.creator.staticProgress = null;
}

async function generateAIStamp() {
  if (state.creator.sourceType === "video") {
    await submitVideoRegionTask();
    return;
  }

  let base64 = null;
  let preparedSource = null;

  if (state.creator.sourceType === "image") {
    base64 = cropMediaToBase64();
    preparedSource = captureSourceForGeneration();
  } else {
    const captured = await captureRealtimeSourceFrame();
    if (captured) {
      preparedSource = {
        sourceImage: captured.image,
        sourceRect: captured.sourceRect,
      };
      if (state.creator.crop) {
        base64 = cropSnapshotCanvasToBase64(captured.image, state.creator.crop);
      }
    }
  }

  if (!base64) {
    updateCreatorStatus("请先打开相机或导入图片。");
    return;
  }

  if (!preparedSource) {
    updateCreatorStatus("生成失败：无法获取当前底图。");
    return;
  }

  runtime.sourceImage = preparedSource.sourceImage;
  state.creator.sourceRect = preparedSource.sourceRect;
  state.creator.previewImage = null;
  state.creator.archiveImage = null;
  state.creator.stampImage = null;
  state.creator.seriesDraft = readCreatorSeriesDraft();
  state.creator.stampStyleId = readCreatorStampStyleId();
  state.creator.stampSubjectId = readCreatorStampSubjectId();
  state.creator.generationIntentId = readCreatorGenerationIntentId();
  state.creator.submitting = true;
  setStaticStampProgress({
    step: 0,
    percent: 12,
    message: "正在把照片拆成可以收藏的小小画面。",
  });
  await preloadStampOverlayAssets(state.creator.stampStyleId);
  const analysisImageBase64 = sourceImageToBase64(preparedSource.sourceImage) || base64;

  updateCreatorStatus("正在生成邮票…");

  try {
    let stampAnalysis = null;
    try {
      setStaticStampProgress({
        step: 1,
        percent: 28,
        message: "正在识别整张图是什么，再决定怎么盖上风格。",
      });
      const analysisResp = await fetch("/api/analyze-stamp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: analysisImageBase64,
          focus: state.creator.crop,
          styleId: state.creator.stampStyleId,
          userPrompt: [
            `subject=${getStampSubjectMode(state.creator.stampSubjectId).name}`,
            `intent=${getStampIntentMode(state.creator.generationIntentId).name}`,
          ].join("; "),
          date: new Date().toISOString().slice(0, 7).replace("-", "."),
        }),
      });
      if (analysisResp.ok) {
        const analysisData = await analysisResp.json();
        stampAnalysis = analysisData.analysis || analysisData.meta || null;
      }
    } catch {
      stampAnalysis = null;
    }

    setStaticStampProgress({
      step: 2,
      percent: 48,
      message: "正在匹配这张图适合的邮票语气。",
    });
    const prompt = buildSeriesAwareStaticPrompt(state.creator.seriesDraft, stampAnalysis);

    setStaticStampProgress({
      step: 3,
      percent: 68,
      message: "正在上色、压纸纹、轻轻盖上邮戳。",
    });
    const resp = await fetch("/api/generate-stamp-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: base64,
        prompt,
      }),
    });

    if (!resp.ok) throw new Error("API error");

    const data = await resp.json();
    if (data.success === false) {
      throw new Error(data.warning || "AI 生成失败");
    }
    const resultBase64 = data.imageBase64 || data.image_base64;
    if (resultBase64) {
      const img = new Image();
      img.src = resultBase64.startsWith("data:") ? resultBase64 : "data:image/png;base64," + resultBase64;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });
      const artifacts = prepareStampArtifacts(img, preparedSource);
      if (!artifacts) {
        state.creator.submitting = false;
        clearStaticStampProgress();
        updateCreatorStatus("预览生成失败：缺少底图或选区数据。");
        return;
      }
      state.creator.generatedImage = img;
      state.creator.previewAssetType = "image";
      state.creator.previewImage = artifacts.previewImage;
      state.creator.archiveImage = artifacts.archiveImage;
      state.creator.stampImage = artifacts.stampImage;
      setStaticStampProgress({
        step: 4,
        percent: 100,
        message: "邮票已经印好，可以收进邮集了。",
      });
      updateCreatorStatus("预览已生成，可保存邮票，也可下载带邮票原图。");
      state.creator.previewMode = true;
      state.creator.submitting = false;
      clearStaticStampProgress();
      renderApp();
      return;
    }
    throw new Error("No image in response");
  } catch (err) {
    state.creator.submitting = false;
    clearStaticStampProgress();
    renderApp();
    updateCreatorStatus("AI 生成失败，请重试。");
  }
}

function savePreviewStamp() {
  if (state.creator.previewAssetType === "video") {
    updateCreatorStatus("视频结果已生成，可直接返回首页查看。");
    return;
  }
  const stampDataUrl = state.creator.stampImage || state.creator.archiveImage;
  const originalDataUrl = state.creator.archiveImage;
  if (!stampDataUrl) {
    updateCreatorStatus("保存失败，缺少必要数据。");
    return;
  }
  const now = new Date();
  const existingStamps = loadStamps();
  const serialNumber = generateStampSerialNumber(existingStamps, now);
  const dateStr = formatDisplayDate(now);
  const backForm = readStampBackForm();
  const location = `${state.location.city} · ${state.location.district}`;
  const backData = buildStampBackData(backForm, {
    serialNumber,
    location,
    date: dateStr,
  });
  const stamp = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    image: stampDataUrl,
    originalImage: originalDataUrl || stampDataUrl,
    date: dateStr,
    location,
    shape: "square",
    createdAt: Date.now(),
    ...backData,
  };
  const saved = saveStamp(stamp);
  if (!saved) {
    updateCreatorStatus("保存失败：本地存储空间不足，请先删除几张旧邮票再试。");
    return;
  }
  const progress = getSeriesProgress([stamp, ...existingStamps]).find((series) => series.id === stamp.seriesId);
  updateCreatorStatus(`已收录到${stamp.seriesName} ${progress?.count || 1}/${stamp.seriesTarget}`);
  state.creator.previewMode = false;
  state.creator.generatedImage = null;
  state.mode = "home";
  renderApp();
}

function readStampBackForm() {
  const draft = state.creator.seriesDraft || {};
  const selectedSeries = app.querySelector("[data-back-series]")?.value || draft.seriesId || "";
  return {
    recipient: app.querySelector("[data-back-recipient]")?.value || "",
    moodTag: app.querySelector("[data-back-mood]")?.value || "",
    backNote: app.querySelector("[data-back-note]")?.value || "",
    seriesId: selectedSeries,
    openAt: app.querySelector("[data-back-open-at]")?.value || "",
    customSeriesName: draft.customSeriesName || "",
    customSeriesDescription: draft.customSeriesDescription || "",
    customSeriesTarget: draft.customSeriesTarget || "",
  };
}

function downloadPreviewStamp() {
  if (state.creator.previewAssetType === "video") {
    const videoUrl = state.creator.previewVideoUrl || state.creator.regionVideoUrl;
    if (!videoUrl) {
      updateCreatorStatus("下载失败，缺少视频结果。");
      return;
    }
    downloadFile(videoUrl, `stampvlog-video-${Date.now()}.mp4`);
    return;
  }

  const stampImage = state.creator.stampImage || state.creator.archiveImage;
  if (!stampImage) {
    updateCreatorStatus("下载失败，缺少邮票图片。");
    return;
  }

  downloadFile(stampImage, `stampvlog-stamp-${formatDownloadDate(new Date())}.png`);
  updateCreatorStatus("单枚邮票已开始下载。");
}

function downloadPreviewOriginal() {
  if (!state.creator.archiveImage) {
    updateCreatorStatus("下载失败，缺少带邮票原图。");
    return;
  }

  downloadFile(state.creator.archiveImage, `stampvlog-original-${formatDownloadDate(new Date())}.jpg`);
  updateCreatorStatus("带邮票原图已开始下载。");
}

function downloadStampAsset(stamp) {
  const source = stamp?.isVideo ? stamp.videoUrl : stamp?.image;
  if (!source) return;
  const ext = stamp.isVideo ? "webm" : "png";
  const serial = String(stamp.serialNumber || stamp.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "-");
  downloadFile(source, `stampvlog-${serial}.${ext}`);
}

function downloadOriginalAsset(stamp) {
  const source = stamp?.isVideo ? stamp.videoUrl : stamp?.originalImage || stamp?.image;
  if (!source) return;
  const ext = stamp.isVideo ? "webm" : source.startsWith("data:image/png") ? "png" : "jpg";
  const serial = String(stamp.serialNumber || stamp.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "-");
  downloadFile(source, `stampvlog-original-${serial}.${ext}`);
}

function downloadFile(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function formatDownloadDate(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}-${String(date.getHours()).padStart(2, "0")}${String(date.getMinutes()).padStart(2, "0")}`;
}

function cancelPreview() {
  state.creator.previewMode = false;
  state.creator.previewAssetType = "";
  state.creator.generatedImage = null;
  state.creator.previewImage = null;
  state.creator.previewVideoUrl = "";
  state.creator.regionVideoUrl = "";
  state.creator.archiveImage = null;
  state.creator.stampImage = null;
  renderApp();
}

function createStampFromAI(imageBase64) {
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    image: imageBase64.startsWith("data:") ? imageBase64 : "data:image/png;base64," + imageBase64,
    date: dateStr,
    location: `${state.location.city} · ${state.location.district}`,
    shape: "square",
    createdAt: Date.now(),
  };
}

function generateLocalFallbackStamp() {
  return generateStamp();
}

function getStampVisualStyle(styleId = "") {
  return STAMP_VISUAL_STYLES.find((style) => style.id === styleId) || STAMP_VISUAL_STYLES[0];
}

function getStampSubjectMode(subjectId = "") {
  return STAMP_SUBJECT_MODES.find((mode) => mode.id === subjectId) || STAMP_SUBJECT_MODES[0];
}

function getStampIntentMode(intentId = "") {
  return STAMP_INTENT_MODES.find((mode) => mode.id === intentId) || STAMP_INTENT_MODES[0];
}

function pickStampVisualStyle() {
  return STAMP_VISUAL_STYLES[Math.floor(Math.random() * STAMP_VISUAL_STYLES.length)];
}

function getStampOverlayPack(styleId = "") {
  const style = getStampVisualStyle(styleId);
  return STAMP_OVERLAY_PACKS[style.id] || STAMP_OVERLAY_PACKS[STAMP_VISUAL_STYLES[0].id];
}

function getStampOverlayAssetSrc(fileName = "") {
  return fileName ? `${STAMP_OVERLAY_BASE}${fileName}` : "";
}

function loadStampOverlayImage(src) {
  if (!src) return Promise.resolve(null);
  const cached = runtime.stampOverlayImageCache.get(src);
  if (cached) return cached.promise;

  const entry = {
    image: null,
    promise: null,
  };
  entry.promise = new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      entry.image = image;
      resolve(image);
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
  runtime.stampOverlayImageCache.set(src, entry);
  return entry.promise;
}

async function preloadStampOverlayAssets(styleId = "") {
  const pack = getStampOverlayPack(styleId);
  await Promise.all(
    STAMP_OVERLAY_PRELOAD_ORDER.map((key) => loadStampOverlayImage(getStampOverlayAssetSrc(pack[key]))),
  );
}

function getLoadedStampOverlayImage(src) {
  return runtime.stampOverlayImageCache.get(src)?.image || null;
}

function drawLoadedOverlayImage(ctx, image, x, y, w, h, alpha = 1) {
  if (!image) return false;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, x, y, w, h);
  ctx.restore();
  return true;
}

function drawStampDecorationAssets(ctx, x, y, w, h, styleId = "") {
  const pack = getStampOverlayPack(styleId);
  const minSide = Math.min(w, h);
  let drawn = false;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  drawn = drawLoadedOverlayImage(ctx, getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.paper)), x, y, w, h, 0.18) || drawn;
  drawn = drawLoadedOverlayImage(ctx, getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.watermark)), x, y, w, h, 0.16) || drawn;
  drawn = drawLoadedOverlayImage(ctx, getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.microtext)), x, y, w, h, 0.32) || drawn;
  drawn = drawLoadedOverlayImage(ctx, getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.corner)), x, y, w, h, 0.5) || drawn;
  ctx.restore();

  const postmarkSize = Math.max(22, minSide * 0.38);
  const postmarkX = x + w - postmarkSize * 0.82;
  const postmarkY = y + minSide * 0.04;
  drawn =
    drawLoadedOverlayImage(
      ctx,
      getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.postmark)),
      postmarkX,
      postmarkY,
      postmarkSize,
      postmarkSize,
      0.72,
    ) || drawn;

  const denominationSize = Math.max(20, minSide * 0.28);
  const denominationX = x + w - denominationSize * 1.02;
  const denominationY = y + h - denominationSize * 1.02;
  drawn =
    drawLoadedOverlayImage(
      ctx,
      getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.denomination)),
      denominationX,
      denominationY,
      denominationSize,
      denominationSize,
      0.88,
    ) || drawn;

  return drawn;
}

function getStampEditionCode(styleId = "") {
  const raw = `${styleId || "stamp"}-${state.creator.seriesDraft?.seriesId || "daily"}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) % 997;
  }
  return `NO.${String(hash + 1).padStart(3, "0")}`;
}

function drawStampPaperGrain(ctx, x, y, w, h, style) {
  const grainCount = Math.max(28, Math.min(140, Math.round((w * h) / 1800)));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.globalAlpha = 0.24;
  for (let i = 0; i < grainCount; i++) {
    const gx = x + ((i * 47) % Math.max(1, Math.round(w)));
    const gy = y + ((i * 83) % Math.max(1, Math.round(h)));
    const len = Math.max(1, Math.min(w, h) * (0.008 + ((i % 5) * 0.0015)));
    ctx.strokeStyle = i % 3 === 0 ? style.ink : style.border;
    ctx.lineWidth = Math.max(0.4, Math.min(w, h) * 0.0015);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + len, gy + len * 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEngravedFrame(ctx, x, y, w, h, inset, style) {
  const lineCount = 5;
  ctx.save();
  for (let i = 0; i < lineCount; i++) {
    const offset = inset * (1.2 + i * 0.38);
    ctx.strokeStyle = i % 2 === 0 ? style.softInk : style.border;
    ctx.lineWidth = Math.max(0.45, Math.min(w, h) * 0.0018);
    ctx.setLineDash(i % 2 === 0 ? [] : [Math.max(2, inset * 0.35), Math.max(2, inset * 0.22)]);
    ctx.strokeRect(x + offset, y + offset, w - offset * 2, h - offset * 2);
  }
  ctx.restore();
}

function drawGuillocheCorner(ctx, cx, cy, size, style, flipX = 1, flipY = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flipX, flipY);
  ctx.strokeStyle = style.softInk;
  ctx.lineWidth = Math.max(0.5, size * 0.018);
  for (let ring = 0; ring < 3; ring++) {
    const radius = size * (0.25 + ring * 0.16);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI * 1.35;
      const wobble = Math.sin(t * 5) * size * 0.025;
      const px = Math.cos(t) * (radius + wobble);
      const py = Math.sin(t) * (radius - wobble);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawMicroText(ctx, x, y, w, h, inset, style) {
  const text = `${style.micro || style.label}   ${getStampEditionCode(style.id)}   `;
  const fontSize = Math.max(4, Math.min(w, h) * 0.018);
  ctx.save();
  ctx.fillStyle = style.softInk;
  ctx.font = `${fontSize}px Georgia, serif`;
  ctx.textBaseline = "middle";

  const drawRepeated = (startX, startY, maxW) => {
    let cursor = startX;
    while (cursor < startX + maxW) {
      ctx.fillText(text, cursor, startY);
      cursor += ctx.measureText(text).width;
    }
  };

  drawRepeated(x + inset * 2.4, y + inset * 1.15, w - inset * 4.8);
  drawRepeated(x + inset * 2.4, y + h - inset * 1.15, w - inset * 4.8);

  ctx.translate(x + inset * 1.15, y + h - inset * 2.4);
  ctx.rotate(-Math.PI / 2);
  drawRepeated(0, 0, h - inset * 4.8);
  ctx.restore();

  ctx.save();
  ctx.translate(x + w - inset * 1.15, y + inset * 2.4);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = style.softInk;
  ctx.font = `${fontSize}px Georgia, serif`;
  ctx.textBaseline = "middle";
  drawRepeated(0, 0, h - inset * 4.8);
  ctx.restore();
}

function drawWatermark(ctx, x, y, w, h, style) {
  ctx.save();
  ctx.globalAlpha = 0.13;
  ctx.fillStyle = style.ink;
  ctx.font = `bold ${Math.max(18, Math.min(w, h) * 0.18)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.translate(x + w * 0.5, y + h * 0.5);
  ctx.rotate(-Math.PI / 9);
  ctx.fillText(style.watermark || "SV", 0, 0);
  ctx.restore();
}

function drawDenominationBadge(ctx, x, y, w, h, inset, style) {
  const size = Math.max(22, Math.min(w, h) * 0.17);
  const bx = x + w - inset - size * 0.58;
  const by = y + inset + size * 0.58;
  ctx.save();
  ctx.fillStyle = "rgba(255, 250, 241, 0.72)";
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = Math.max(0.8, size * 0.035);
  ctx.beginPath();
  ctx.arc(bx, by, size * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bx, by, size * 0.37, 0, Math.PI * 2);
  ctx.strokeStyle = style.softInk;
  ctx.stroke();
  ctx.fillStyle = style.ink;
  ctx.font = `bold ${size * 0.42}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(style.denomination || "36", bx, by - size * 0.05);
  ctx.font = `${size * 0.14}px Georgia, serif`;
  ctx.fillText("POST", bx, by + size * 0.23);
  ctx.restore();
}

function drawRegistrationMarks(ctx, x, y, w, h, inset, style) {
  const r = Math.max(3, Math.min(w, h) * 0.018);
  const points = [
    [x + inset * 1.55, y + inset * 1.55],
    [x + w - inset * 1.55, y + h - inset * 1.55],
  ];
  ctx.save();
  ctx.strokeStyle = style.ink;
  ctx.fillStyle = style.border;
  ctx.lineWidth = Math.max(0.5, r * 0.22);
  points.forEach(([px, py]) => {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - r * 1.6, py);
    ctx.lineTo(px + r * 1.6, py);
    ctx.moveTo(px, py - r * 1.6);
    ctx.lineTo(px, py + r * 1.6);
    ctx.stroke();
  });
  ctx.restore();
}

function drawPerforatedBorder(ctx, x, y, w, h, styleId = "") {
  const style = getStampVisualStyle(styleId);
  const holeRadius = Math.max(2, Math.min(w, h) * 0.012);
  const gap = holeRadius * 3.2;
  ctx.save();
  ctx.shadowColor = "rgba(17, 24, 29, 0.22)";
  ctx.shadowBlur = Math.max(1, holeRadius * 0.55);
  ctx.shadowOffsetY = Math.max(0.5, holeRadius * 0.18);
  ctx.fillStyle = style.hole;
  const drawHolesAlongEdge = (startX, startY, count, horizontal) => {
    for (let i = 0; i < count; i++) {
      const hx = horizontal ? startX + i * gap : startX;
      const hy = horizontal ? startY : startY + i * gap;
      ctx.beginPath();
      ctx.arc(hx, hy, holeRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const topBottomCount = Math.floor(w / gap);
  const leftRightCount = Math.floor(h / gap);
  drawHolesAlongEdge(x + gap / 2, y - gap * 0.15, topBottomCount, true);
  drawHolesAlongEdge(x + gap / 2, y + h + gap * 0.15, topBottomCount, true);
  drawHolesAlongEdge(x - gap * 0.15, y + gap / 2, leftRightCount, false);
  drawHolesAlongEdge(x + w + gap * 0.15, y + gap / 2, leftRightCount, false);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
  ctx.lineWidth = Math.max(0.5, holeRadius * 0.18);
  ctx.setLineDash([Math.max(2, gap * 0.24), Math.max(2, gap * 0.24)]);
  ctx.strokeRect(x - holeRadius * 1.05, y - holeRadius * 1.05, w + holeRadius * 2.1, h + holeRadius * 2.1);
  ctx.restore();
}

function drawPostmark(ctx, cx, cy, radius, styleId = "") {
  const style = getStampVisualStyle(styleId);
  const r = Math.max(8, radius);
  ctx.save();
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([Math.max(1, r * 0.08), Math.max(1, r * 0.06)]);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = style.ink;
  ctx.font = `${Math.max(5, r * 0.2)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(style.mark, cx, cy - r * 0.1);
  ctx.fillText("LOG", cx, cy + r * 0.15);
  ctx.restore();
}

function drawSmallSeal(ctx, cx, cy, radius, styleId = "") {
  const style = getStampVisualStyle(styleId);
  const r = Math.max(5, radius);
  ctx.save();
  ctx.fillStyle = style.ink;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 250, 245, 0.9)";
  ctx.font = `bold ${Math.max(4, r * 0.5)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("印", cx, cy);
  ctx.restore();
}

function drawStampCorners(ctx, x, y, w, h, inset, style) {
  const length = Math.max(8, Math.min(w, h) * 0.1);
  ctx.save();
  ctx.strokeStyle = style.border;
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.006);
  ctx.beginPath();
  ctx.moveTo(x + inset, y + inset + length);
  ctx.lineTo(x + inset, y + inset);
  ctx.lineTo(x + inset + length, y + inset);
  ctx.moveTo(x + w - inset - length, y + inset);
  ctx.lineTo(x + w - inset, y + inset);
  ctx.lineTo(x + w - inset, y + inset + length);
  ctx.moveTo(x + inset, y + h - inset - length);
  ctx.lineTo(x + inset, y + h - inset);
  ctx.lineTo(x + inset + length, y + h - inset);
  ctx.moveTo(x + w - inset - length, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset - length);
  ctx.stroke();
  ctx.restore();
}

function drawPostalWaves(ctx, x, y, w, h, style) {
  const waveW = Math.max(20, w * 0.2);
  const waveH = Math.max(4, h * 0.022);
  const startX = x + w * 0.08;
  const startY = y + h * 0.18;
  ctx.save();
  ctx.strokeStyle = style.softInk;
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.005);
  for (let row = 0; row < 3; row++) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const px = startX + t * waveW;
      const py = startY + row * waveH * 1.4 + Math.sin(t * Math.PI * 4) * waveH * 0.35;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawStampOverlay(ctx, x, y, w, h, styleId = "") {
  const style = getStampVisualStyle(styleId);
  const pack = getStampOverlayPack(style.id);
  const inset = Math.max(2, Math.min(w, h) * 0.03);
  ctx.save();
  ctx.fillStyle = style.paper;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  drawStampPaperGrain(ctx, x, y, w, h, style);
  drawWatermark(ctx, x, y, w, h, style);

  ctx.save();
  ctx.strokeStyle = style.border;
  ctx.lineWidth = Math.max(0.5, Math.min(w, h) * 0.005);
  ctx.beginPath();
  ctx.rect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  ctx.stroke();
  ctx.setLineDash([Math.max(2, inset * 0.8), Math.max(2, inset * 0.55)]);
  ctx.strokeStyle = style.softInk;
  ctx.lineWidth = Math.max(0.5, Math.min(w, h) * 0.0025);
  ctx.strokeRect(x + inset * 2, y + inset * 2, w - inset * 4, h - inset * 4);
  ctx.restore();
  drawEngravedFrame(ctx, x, y, w, h, inset, style);
  drawStampCorners(ctx, x, y, w, h, inset, style);
  drawGuillocheCorner(ctx, x + inset * 3.15, y + inset * 3.15, inset * 2.5, style, 1, 1);
  drawGuillocheCorner(ctx, x + w - inset * 3.15, y + inset * 3.15, inset * 2.5, style, -1, 1);
  drawGuillocheCorner(ctx, x + inset * 3.15, y + h - inset * 3.15, inset * 2.5, style, 1, -1);
  drawGuillocheCorner(ctx, x + w - inset * 3.15, y + h - inset * 3.15, inset * 2.5, style, -1, -1);
  drawPostalWaves(ctx, x, y, w, h, style);
  drawMicroText(ctx, x, y, w, h, inset, style);

  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  const fontSize = Math.max(6, Math.min(w, h) * 0.04);
  ctx.save();
  ctx.font = `${fontSize}px Georgia, serif`;
  ctx.fillStyle = style.ink;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillText(dateStr, x + w - inset - fontSize * 0.3, y + h - inset - fontSize * 0.2);

  ctx.textAlign = "left";
  ctx.font = `${fontSize * 0.8}px Georgia, serif`;
  ctx.fillStyle = style.ink;
  ctx.fillText(style.label, x + inset + fontSize * 0.2, y + h - inset - fontSize * 0.2);

  const labelSize = Math.max(5, fontSize * 0.7);
  ctx.font = `${labelSize}px Georgia, serif`;
  ctx.fillStyle = style.softInk;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(style.issue || "LIVE MEMORY", x + inset + fontSize * 0.2, y + inset + fontSize * 0.3);

  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.font = `${Math.max(5, fontSize * 0.62)}px Georgia, serif`;
  ctx.fillText(getStampEditionCode(style.id), x + w * 0.5, y + h - inset - fontSize * 0.25);
  ctx.restore();

  if (!getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.postmark))) {
    const postmarkR = Math.max(10, Math.min(w, h) * 0.12);
    drawPostmark(ctx, x + w - postmarkR * 1.1, y + postmarkR * 1.1, postmarkR, style.id);
  }
  if (!getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.denomination))) {
    drawDenominationBadge(ctx, x, y, w, h, inset, style);
  }

  if (!getLoadedStampOverlayImage(getStampOverlayAssetSrc(pack.denomination))) {
    const sealR = Math.max(6, Math.min(w, h) * 0.055);
    drawSmallSeal(ctx, x + w - sealR * 1.5, y + h * 0.35, sealR, style.id);
  }
  drawStampDecorationAssets(ctx, x, y, w, h, style.id);
}

function generateStamp() {
  const { mediaElement } = runtime.elements;
  if (!mediaElement || !state.creator.crop) return null;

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
  ctx.beginPath();
  ctx.roundRect(inner, inner, stampSize - inner * 2, stampSize - inner * 2, 14);
  ctx.clip();

  const stage = app.querySelector(".creator-stage");
  if (stage) {
    const stageRect = stage.getBoundingClientRect();
    const crop = state.creator.crop;
    const mediaW = mediaElement.videoWidth || mediaElement.naturalWidth || 1024;
    const mediaH = mediaElement.videoHeight || mediaElement.naturalHeight || 1024;
    const scaleX = mediaW / stageRect.width;
    const scaleY = mediaH / stageRect.height;
    const sx = crop.x * scaleX;
    const sy = crop.y * scaleY;
    const sw = crop.w * scaleX;
    const sh = crop.h * scaleY;
    ctx.drawImage(mediaElement, sx, sy, sw, sh, inner, inner, stampSize - inner * 2, stampSize - inner * 2);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(216, 200, 187, 0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(inner, inner, stampSize - inner * 2, stampSize - inner * 2, 14);
  ctx.stroke();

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
    shape: "square",
    createdAt: Date.now(),
  };
}

async function openCamera() {
  setCreatorState({
    sourceType: "",
    sourceLabel: "连接相机",
    statusText: "正在尝试打开后置相机…",
    errorText: "",
    crop: null,
    normalizedCrop: null,
    sourceRect: null,
    previewMode: false,
    panelCollapsed: false,
    generatedImage: null,
    previewImage: null,
    archiveImage: null,
    stampImage: null,
    stampSubjectId: "auto",
    generationIntentId: "warm-memory",
    staticProgress: null,
    sourceDuration: 0,
    segment: { start: 0, end: 0, duration: 0 },
    task: null,
    submitting: false,
    previewAssetType: "",
    previewVideoUrl: "",
    regionVideoUrl: "",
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
    crop: null,
    normalizedCrop: null,
    sourceRect: null,
    previewMode: false,
    panelCollapsed: false,
    generatedImage: null,
    previewImage: null,
    archiveImage: null,
    stampImage: null,
    stampSubjectId: "auto",
    generationIntentId: "warm-memory",
    staticProgress: null,
    sourceDuration: 0,
    segment: { start: 0, end: 0, duration: 0 },
    task: null,
    submitting: false,
    previewAssetType: "",
    previewVideoUrl: "",
    regionVideoUrl: "",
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
  runtime.creatorPanelScrollTop = 0;
  runtime.sourceFile = file;

  if (file.type.startsWith("image/")) {
    runtime.mediaUrl = URL.createObjectURL(file);
    setCreatorState({
      sourceType: "image",
      sourceLabel: "导入图片",
      statusText: "图片已选择，正在准备邮票取景。",
      errorText: "",
      crop: null,
      panelCollapsed: false,
      normalizedCrop: null,
      sourceRect: null,
      previewMode: false,
      generatedImage: null,
      previewImage: null,
      archiveImage: null,
      stampImage: null,
      stampSubjectId: "auto",
      generationIntentId: "warm-memory",
      staticProgress: null,
      sourceDuration: 0,
      segment: { start: 0, end: 0, duration: 0 },
      task: null,
      submitting: false,
      previewAssetType: "",
      previewVideoUrl: "",
      regionVideoUrl: "",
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
      crop: null,
      panelCollapsed: false,
      normalizedCrop: null,
      sourceRect: null,
      previewMode: false,
      generatedImage: null,
      previewImage: null,
      archiveImage: null,
      stampImage: null,
      stampSubjectId: "auto",
      generationIntentId: "warm-memory",
      staticProgress: null,
      sourceDuration: 0,
      segment: { start: 0, end: 0, duration: 0 },
      task: null,
      submitting: false,
      previewAssetType: "",
      previewVideoUrl: "",
      regionVideoUrl: "",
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
  };
}

function toggleCreatorPanel() {
  state.creator.panelCollapsed = !state.creator.panelCollapsed;
  if (state.creator.panelCollapsed) {
    runtime.creatorPanelScrollTop = 0;
  }
  renderApp();
}

function updateCreatorStatus(message) {
  state.creator.statusText = message;
  const statusElement = app.querySelector(".creator-meta p");
  if (statusElement) {
    statusElement.textContent = message;
  }
  const hintElement = app.querySelector(".creator-panel__hint");
  if (hintElement) {
    hintElement.textContent = message;
  }
}

function leaveCreatorMode() {
  cleanupMediaResources();
  runtime.creatorPanelScrollTop = 0;
  state.mode = "home";
  state.creator = createEmptyCreatorState();
  renderApp();
}

function failCreator(message) {
  cleanupMediaResources();
  setCreatorState({
    sourceType: "",
    sourceLabel: "创作模式",
    statusText: "可重新打开相机，或从相册导入图片 / 视频。",
    errorText: message,
    panelCollapsed: false,
  });
  renderApp();
}

function cleanupMediaResources() {
  stopVideoTaskPolling();
  stopMediaLoop();
  stopRecording();

  if (runtime.stream) {
    runtime.stream.getTracks().forEach((track) => track.stop());
    runtime.stream = null;
  }

  if (runtime.mediaUrl) {
    URL.revokeObjectURL(runtime.mediaUrl);
    runtime.mediaUrl = "";
  }

  runtime.elements = {};
  runtime.sourceImage = null;
  runtime.sourceFile = null;
}

function startMediaLoop() {
  stopMediaLoop();
  runtime.mediaLoopEnabled = true;
  const draw = (timestamp) => {
    if (!runtime.mediaLoopEnabled) {
      return;
    }

    if (timestamp - runtime.lastRenderAt > 45) {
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

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function computeSourceRect(mediaElement, stageRect) {
  const mediaRect = mediaElement.getBoundingClientRect();
  if (!mediaRect.width || !mediaRect.height || !stageRect.width || !stageRect.height) return null;
  const w = mediaRect.width;
  const h = mediaRect.height;
  const x = mediaRect.left - stageRect.left;
  const y = mediaRect.top - stageRect.top;
  return { x, y, w, h };
}

const STORAGE_KEY = "stampvlog_stamps";

function loadStamps() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(normalizeLegacyStamp) : [];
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
    const now = new Date();
    const existingStamps = loadStamps();
    const serialNumber = generateStampSerialNumber(existingStamps, now);
    const location = `${state.location.city} · ${state.location.district}`;
    const series = resolveStampSeries({ location });
    const stamp = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      videoUrl: url,
      date: formatDisplayDate(now),
      location,
      shape: "square",
      createdAt: Date.now(),
      isVideo: true,
      serialNumber,
      seriesId: series.id,
      seriesName: series.name,
      seriesTarget: series.target,
      moodTag: "热闹",
      theme: series.theme,
      recipient: "未来的自己",
      backNote: "这是一段被保存下来的流动邮票。",
      openAt: "",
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

function initLocation() {
  if (!navigator.geolocation) {
    state.location.loading = false;
    return;
  }
  navigator.geolocation.getCurrentPosition(
    () => {
      state.location.loading = false;
    },
    () => {
      state.location.loading = false;
    }
  );
}
