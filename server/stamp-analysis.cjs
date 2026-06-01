const { resolveStyleEntry } = require("./style-catalog.cjs");

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createMetaDate() {
  const now = new Date();
  return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function normalizeColor(value, fallback) {
  const color = String(value || "").trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : fallback;
}

function shiftColor(hexColor, shift) {
  const color = normalizeColor(hexColor, "#888888");
  const channel = (offset) => clamp(parseInt(color.slice(offset, offset + 2), 16) + shift, 0, 255);
  return `#${channel(1).toString(16).padStart(2, "0")}${channel(3).toString(16).padStart(2, "0")}${channel(5)
    .toString(16)
    .padStart(2, "0")}`;
}

function toTag(value, fallback, maxLength) {
  return String(value || fallback)
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, maxLength)
    .toUpperCase();
}

function pickLocationTag(hints = {}, userPrompt = "", styleLabel = "") {
  const subject = String(hints.subject || "").trim();
  if (subject) {
    return toTag(subject, "CITY WALK", 18);
  }
  const fromPrompt = String(userPrompt || "").trim();
  if (fromPrompt) {
    const token = fromPrompt
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join(" ");
    if (token) {
      return toTag(token, "CITY WALK", 18);
    }
  }
  return toTag(styleLabel, "CITY WALK", 18);
}

function buildDefaultMeta(style) {
  const palette = style.palette || {};
  return {
    location: "CITY WALK",
    theme: toTag(style.label || "FOCUS STAMP", "FOCUS STAMP", 22),
    date: createMetaDate(),
    note: "Ready to turn this crop into a tactile travel stamp.",
    palette: {
      primary: normalizeColor(palette.primary, "#d95d39"),
      secondary: normalizeColor(palette.secondary, "#245c73"),
      paper: normalizeColor(palette.paper, "#f7f3ec"),
      accent: normalizeColor(palette.accent, "#b43c2f"),
    },
    intensity: 0.32,
    postmark: "AI SCENE",
  };
}

function analyzeStamp({ hints = {}, styleId, userPrompt = "", customLabel = "" } = {}) {
  if (process.env.STAMP_ANALYZE_FORCE_FAIL === "1" || /\[analyze-fail\]/i.test(String(userPrompt || ""))) {
    const error = new Error("analyze-stamp temporarily unavailable");
    error.code = "ANALYZE_UNAVAILABLE";
    throw error;
  }

  const style = resolveStyleEntry(styleId);
  const fallbackMeta = buildDefaultMeta(style);
  const brightness = clamp(Number(hints.brightness ?? 0.5), 0, 1);
  const contrast = clamp(Number(hints.contrast ?? 0.35), 0, 1);
  const dominantColor = normalizeColor(hints.dominantColor, fallbackMeta.palette.primary);
  const secondaryColor = normalizeColor(hints.secondaryColor, fallbackMeta.palette.secondary);
  const paperColor = normalizeColor(hints.paperColor, fallbackMeta.palette.paper);
  const accentColor = shiftColor(dominantColor, brightness > 0.5 ? -42 : 24);
  const orientation = Number(hints.aspectRatio || 1) > 1.15 ? "WIDE" : Number(hints.aspectRatio || 1) < 0.85 ? "PORTRAIT" : "SQUARE";
  const themeLabel = brightness > 0.72 ? "SUNLIT MEMORY" : brightness < 0.3 ? "NIGHT LETTER" : toTag(style.label, "FOCUS STAMP", 22);
  const location = pickLocationTag(hints, userPrompt, style.label);
  const postmark = toTag(customLabel || style.label || "AI SCENE", "AI SCENE", 12);

  return {
    success: true,
    fallbackUsed: false,
    warnings: [],
    analysis: {
      location,
      theme: themeLabel,
      palette: {
        primary: dominantColor,
        secondary: secondaryColor,
        paper: paperColor,
        accent: accentColor,
      },
      postmark,
      note: `${style.label} ${orientation} frame with brightness ${brightness.toFixed(2)} and contrast ${contrast.toFixed(2)}.`,
      sceneType: "unknown",
      subjectSummary: "本地模式下未调用视觉模型，按用户选择和画面亮度生成邮票。",
      mood: brightness > 0.72 ? "明亮" : brightness < 0.3 ? "夜色" : "纪念",
      recommendedIntent: "warm-memory",
      safetyNotes: ["保持主体不变", "美食默认保持可口", "人像默认保持自然"],
      signals: {
        brightness,
        contrast,
        orientation,
      },
    },
    meta: {
      location,
      theme: themeLabel,
      date: createMetaDate(),
      note: `${style.label} ${orientation.toLowerCase()} memory built from the selected crop.`,
      palette: {
        primary: dominantColor,
        secondary: secondaryColor,
        paper: paperColor,
        accent: accentColor,
      },
      intensity: clamp(0.22 + contrast * 0.35, 0.18, 0.58),
      postmark,
      sceneType: "unknown",
      subjectSummary: "本地模式下使用默认画面分析。",
      mood: "纪念",
      recommendedIntent: "warm-memory",
      safetyNotes: ["保持主体不变", "默认避免阴森和恶心质感"],
    },
  };
}

function createFallbackAnalysis({ styleId, reason = "", userPrompt = "", customLabel = "" } = {}) {
  const style = resolveStyleEntry(styleId);
  const meta = buildDefaultMeta(style);
  return {
    success: false,
    fallbackUsed: true,
    warnings: [reason || "analyze-stamp failed, fallback metadata applied."],
    analysis: {
      location: meta.location,
      theme: meta.theme,
      palette: meta.palette,
      postmark: customLabel ? toTag(customLabel, meta.postmark, 12) : meta.postmark,
      note: userPrompt ? `Fallback analysis used. Prompt hint: ${String(userPrompt).slice(0, 48)}` : meta.note,
      sceneType: "unknown",
      subjectSummary: "视觉分析失败，已使用默认邮票分析。",
      mood: "纪念",
      recommendedIntent: "warm-memory",
      safetyNotes: ["保持主体不变", "默认避免阴森和恶心质感"],
      signals: {
        brightness: 0.5,
        contrast: 0.35,
        orientation: "SQUARE",
      },
    },
    meta: {
      ...meta,
      sceneType: "unknown",
      subjectSummary: "视觉分析失败，已使用默认邮票分析。",
      mood: "纪念",
      recommendedIntent: "warm-memory",
      safetyNotes: ["保持主体不变", "默认避免阴森和恶心质感"],
      postmark: customLabel ? toTag(customLabel, meta.postmark, 12) : meta.postmark,
    },
  };
}

module.exports = {
  analyzeStamp,
  createFallbackAnalysis,
};
