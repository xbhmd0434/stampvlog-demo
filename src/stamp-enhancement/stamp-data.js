export const STAMP_SERIES = [
  {
    id: "seaside",
    name: "海边慢递",
    target: 5,
    theme: "SEA MEMORY",
    sampleAsset: "/assets/stamp-series/seaside.svg",
    finalAsset: "/assets/final-stamps/seaside.png",
    finalPrompt:
      "Design a premium collectible postage stamp named 海边慢递 / SEA MEMORY. A square stamp sheet with elegant perforated edges, sea breeze atmosphere, sunlit coastline, pale cyan and coral risograph ink, tactile paper grain, subtle postal cancellation mark, refined Chinese display title 海边慢递, no real brand logos, no watermark, high detail, crisp print texture, beautiful exhibition-ready composition.",
    description: "把海风、落日、沙滩和湿润空气寄成一组蓝绿色纪念邮票。",
    scenePrompt:
      "coastal travel stamp mood, sunlit sea breeze, pale cyan and coral risograph ink, tactile paper grain, relaxed holiday memory",
    scenes: ["海风吹乱头发的瞬间", "落日把水面染成橘色", "沙滩脚印和远处灯塔", "从码头望向城市海岸"],
    keywords: ["海", "海边", "海风", "沙滩", "港", "岛", "珠海"],
  },
  {
    id: "night",
    name: "夜色来信",
    target: 4,
    theme: "NIGHT WALK",
    sampleAsset: "/assets/stamp-series/night.svg",
    finalAsset: "/assets/final-stamps/night.png",
    finalPrompt:
      "Design a premium collectible postage stamp named 夜色来信 / NIGHT WALK. A square stamp sheet with elegant perforated edges, nocturne city mood, deep blue black ink, neon magenta highlights, rain-gloss street reflections, silkscreen texture, cinematic night walk feeling, subtle postal cancellation mark, refined Chinese display title 夜色来信, no real brand logos, no watermark, high detail, crisp print texture.",
    description: "收集霓虹、路灯、晚风和夜归路，把夜晚做成深色邮票。",
    scenePrompt:
      "nocturne city stamp mood, deep blue black ink, neon magenta highlights, silkscreen texture, cinematic night walk",
    scenes: ["霓虹照亮潮湿街角", "夜市摊位冒着热气", "路灯下的背影", "车窗外掠过的城市灯带"],
    keywords: ["夜", "灯", "霓虹", "晚上", "夜景", "月"],
  },
  {
    id: "street",
    name: "街角采样",
    target: 5,
    theme: "STREET CORNER",
    sampleAsset: "/assets/stamp-series/street.svg",
    finalAsset: "/assets/final-stamps/street.png",
    finalPrompt:
      "Design a premium collectible postage stamp named 街角采样 / STREET CORNER. A square stamp sheet with elegant perforated edges, lively urban street corner, shop signs as abstract graphic shapes, warm concrete texture, bold editorial poster color blocking, halftone print grain, energetic city rhythm, subtle postal cancellation mark, refined Chinese display title 街角采样, no real brand logos, no watermark, high detail.",
    description: "把城市里的招牌、路口、便利店、转角和偶遇变成街景邮票。",
    scenePrompt:
      "urban street stamp mood, bold editorial poster color blocking, warm concrete texture, halftone print grain, lively everyday city corner",
    scenes: ["便利店门口的短暂停留", "老街招牌和电线", "斑马线前的等待", "转角遇见一面好看的墙"],
    keywords: ["街", "巷", "路", "店", "城市", "转角"],
  },
  {
    id: "portrait",
    name: "人物切片",
    target: 4,
    theme: "PORTRAIT NOTE",
    sampleAsset: "/assets/stamp-series/portrait.svg",
    finalAsset: "/assets/final-stamps/portrait.png",
    finalPrompt:
      "Design a premium collectible postage stamp named 人物切片 / PORTRAIT NOTE. A square stamp sheet with elegant perforated edges, expressive faithful portrait-stamp mood, warm skin-tone friendly palette, crisp ink edges, tactile paper grain, collector character-card energy, subtle postal cancellation mark, refined Chinese display title 人物切片, no celebrity likeness, no real person identity, no real brand logos, no watermark, high detail.",
    description: "收集朋友、路人、自拍、合照里最有表情的一秒。",
    scenePrompt:
      "portrait stamp mood, expressive but faithful face-preserving illustration, crisp ink edges, warm skin-tone friendly palette, collectible character stamp",
    scenes: ["朋友看向镜头前一秒", "旅途中被风吹乱的笑", "一张只属于今天的自拍", "人群里最有故事的表情"],
    keywords: ["人", "朋友", "自拍", "我们", "她", "他", "脸"],
  },
  {
    id: "departure",
    name: "出发证明",
    target: 3,
    theme: "ON THE WAY",
    sampleAsset: "/assets/stamp-series/departure.svg",
    finalAsset: "/assets/final-stamps/departure.png",
    finalPrompt:
      "Design a premium collectible postage stamp named 出发证明 / ON THE WAY. A square stamp sheet with elegant perforated edges, departure and transit mood, luggage tag texture, station platform light, route signs as clean abstract symbols, muted orange and steel blue ink, optimistic journey poster composition, subtle postal cancellation mark, refined Chinese display title 出发证明, no real brand logos, no watermark, high detail.",
    description: "把车站、机场、行李、路牌和启程前的期待盖成通关邮戳。",
    scenePrompt:
      "departure stamp mood, transit ticket colors, luggage tag texture, muted orange and steel blue ink, optimistic journey poster",
    scenes: ["拖着行李箱的清晨", "车窗里的第一道光", "机场屏幕前的等待", "出发前拍下的路牌"],
    keywords: ["出发", "启程", "路上", "车", "机场", "高铁", "旅行"],
  },
  {
    id: "daily",
    name: "日常闪光",
    target: 5,
    theme: "DAILY MEMORY",
    sampleAsset: "/assets/stamp-series/daily.svg",
    finalAsset: "/assets/final-stamps/daily.png",
    finalPrompt:
      "Design a premium collectible postage stamp named 日常闪光 / DAILY MEMORY. A square stamp sheet with elegant perforated edges, cozy daily-life still life mood, morning light, coffee cup, meal table, real appetizing food texture, window shadow, small ordinary treasure feeling, cream paper grain, gentle but vivid color contrast, scrapbook print texture, subtle postal cancellation mark, refined Chinese display title 日常闪光, no real brand logos, no watermark, high detail.",
    description: "把咖啡、餐桌、热气、食物香气、阳台和日常小物做成温柔的生活邮票。",
    scenePrompt:
      "daily life and food memory stamp mood, preserve appetizing ingredient texture, steam, sauce gloss, plate edges and tableware, soft morning light, cozy scrapbook print, cream paper grain, gentle color contrast, small ordinary treasure",
    scenes: ["桌上一杯刚好的咖啡", "刚端上桌还冒着热气的食物", "晚饭前的一张餐桌", "被随手拍下的小物件"],
    keywords: ["咖啡", "餐", "饭", "食物", "美食", "菜", "甜品", "奶茶", "面包", "小吃", "晚饭", "午饭", "早餐"],
  },
];

export const MOOD_TAGS = ["轻盈", "想念", "松弛", "热闹", "勇敢", "安静"];

export function generateStampSerialNumber(stamps = [], now = new Date()) {
  const dateKey = formatSerialDate(now);
  const prefix = `ST-${dateKey}-`;
  const maxIndex = stamps.reduce((max, stamp) => {
    const serial = String(stamp?.serialNumber || "");
    if (!serial.startsWith(prefix)) return max;
    const value = Number(serial.slice(prefix.length));
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  return `${prefix}${String(maxIndex + 1).padStart(4, "0")}`;
}

export function resolveStampSeries(stampDraft = {}) {
  if (stampDraft.seriesId) {
    return getSeriesById(stampDraft.seriesId);
  }

  const haystack = [
    stampDraft.location,
    stampDraft.backNote,
    stampDraft.recipient,
    stampDraft.theme,
    stampDraft.moodTag,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const matched = STAMP_SERIES.find((series) =>
    series.keywords.some((keyword) => haystack.includes(keyword.toLowerCase())),
  );

  return matched || getSeriesById("daily");
}

export function getSeriesProgress(stamps = []) {
  const progress = STAMP_SERIES.map((series) => ({
    ...series,
    count: 0,
    completed: false,
  }));

  stamps.forEach((stamp) => {
    const seriesId = stamp?.seriesId || "daily";
    const item = progress.find((series) => series.id === seriesId) || progress.find((series) => series.id === "daily");
    if (item) item.count += 1;
  });

  progress.forEach((series) => {
    series.completed = series.count >= series.target;
  });
  return progress;
}

export function buildStampBackData(formValue = {}, context = {}) {
  const series = resolveStampSeries({
    ...context,
    ...formValue,
  });

  return {
    serialNumber: context.serialNumber,
    seriesId: series.id,
    seriesName: formValue.customSeriesName || series.name,
    seriesTarget: Number(formValue.customSeriesTarget || series.target),
    moodTag: formValue.moodTag || "轻盈",
    theme: formValue.customSeriesName || series.theme,
    recipient: compact(formValue.recipient, "未来的自己", 20),
    backNote: compact(formValue.backNote, "把今天寄给未来。", 80),
    openAt: formValue.openAt || "",
    seriesDescription: compact(formValue.customSeriesDescription, series.description, 120),
  };
}

export function normalizeLegacyStamp(stamp = {}, index = 0) {
  const createdAt = Number(stamp.createdAt || Date.now() - index);
  const date = stamp.date || formatDisplayDate(new Date(createdAt));
  const location = stamp.location || "珠海 · 香洲";
  const serialNumber = stamp.serialNumber || `ST-LEGACY-${String(index + 1).padStart(4, "0")}`;
  const series = getSeriesById(stamp.seriesId) || resolveStampSeries({ ...stamp, location });

  return {
    ...stamp,
    id: stamp.id || `legacy_${createdAt}_${index}`,
    date,
    location,
    createdAt,
    originalImage: stamp.originalImage || stamp.image || "",
    serialNumber,
    seriesId: stamp.seriesId || series.id,
    seriesName: stamp.seriesName || series.name,
    seriesTarget: Number(stamp.seriesTarget || series.target),
    moodTag: stamp.moodTag || "轻盈",
    theme: stamp.theme || series.theme,
    recipient: stamp.recipient || "未来的自己",
    backNote: stamp.backNote || "这张邮票还没有写下寄语。",
    openAt: stamp.openAt || "",
    shape: stamp.shape || "square",
    isVideo: Boolean(stamp.isVideo),
  };
}

export function getSeriesById(seriesId) {
  return STAMP_SERIES.find((series) => series.id === seriesId) || STAMP_SERIES[STAMP_SERIES.length - 1];
}

export function formatDisplayDate(date) {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
}

function formatSerialDate(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}

function compact(value, fallback, maxLength) {
  const text = String(value || fallback).trim().replace(/\s+/g, " ");
  return text.slice(0, maxLength);
}
