const fs = require("node:fs");
const path = require("node:path");

const CATALOG_PATH = path.join(__dirname, "..", "config", "style-catalog.json");

const DEFAULT_STYLE_CATALOG = {
  version: "1.0.0",
  defaultStyleId: "travel-memory",
  systemPrompt:
    "Preserve the cropped subject, keep the composition coherent, and produce a polished stamp-inspired memory artifact with clear focal hierarchy.",
  constraints: [
    "Respect the selected crop, motion direction, and visible subject boundaries.",
    "Keep the output safe, brand-neutral, and free of copyrighted characters or logos.",
    "Use tactile paper, ink, and postmark cues instead of generic neon sci-fi effects.",
  ],
  channels: {
    static: {
      prefix: "Create a collectible static postage stamp frame from the cropped image.",
      analysisTemplate: "Ground the stamp metadata in the analyzed location, theme, palette, postmark, and note.",
    },
    video: {
      prefix: "Create a short cinematic Seedance video continuation from the processed clip.",
      analysisTemplate:
        "Retain the analyzed travel-memory cues in motion, color, and pacing when metadata is available.",
    },
  },
  fallback: {
    staticPrompt: "Keep the result warm, tactile, and suitable for a printed stamp souvenir.",
    videoPrompt: "Keep the motion natural and preserve the original subject as a travel-memory vignette.",
  },
  styles: [
    {
      id: "travel-memory",
      label: "Travel Memory",
      description: "Warm postcard nostalgia with balanced paper texture and documentary realism.",
      prompt: "Warm travel postcard, tactile paper grain, documentary framing, soft postal ink, refined souvenir mood.",
      palette: {
        primary: "#d95d39",
        secondary: "#245c73",
        paper: "#f7f3ec",
        accent: "#b43c2f",
      },
    },
  ],
};

function sanitizeText(value, maxLength = 240) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, maxLength);
}

function readCatalogFile() {
  try {
    const raw = fs.readFileSync(CATALOG_PATH, "utf8");
    return JSON.parse(raw);
  } catch {
    return DEFAULT_STYLE_CATALOG;
  }
}

function mergeCatalog(catalog = {}) {
  const styles = Array.isArray(catalog.styles) && catalog.styles.length ? catalog.styles : DEFAULT_STYLE_CATALOG.styles;
  return {
    ...DEFAULT_STYLE_CATALOG,
    ...catalog,
    channels: {
      ...DEFAULT_STYLE_CATALOG.channels,
      ...(catalog.channels || {}),
    },
    fallback: {
      ...DEFAULT_STYLE_CATALOG.fallback,
      ...(catalog.fallback || {}),
    },
    constraints: Array.isArray(catalog.constraints) && catalog.constraints.length ? catalog.constraints : DEFAULT_STYLE_CATALOG.constraints,
    styles,
  };
}

function getStyleCatalog() {
  return mergeCatalog(readCatalogFile());
}

function resolveStyleEntry(styleId, catalog = getStyleCatalog()) {
  const styles = Array.isArray(catalog.styles) ? catalog.styles : [];
  const fallbackId = catalog.defaultStyleId || DEFAULT_STYLE_CATALOG.defaultStyleId;
  return (
    styles.find((style) => style.id === styleId) ||
    styles.find((style) => style.id === fallbackId) ||
    styles[0] ||
    DEFAULT_STYLE_CATALOG.styles[0]
  );
}

function compactMeta(meta = {}) {
  const palette = meta.palette || {};
  return {
    location: sanitizeText(meta.location, 40),
    theme: sanitizeText(meta.theme, 40),
    sceneType: sanitizeText(meta.sceneType || meta.subjectType, 40),
    subjectSummary: sanitizeText(meta.subjectSummary, 140),
    mood: sanitizeText(meta.mood, 40),
    recommendedIntent: sanitizeText(meta.recommendedIntent, 40),
    postmark: sanitizeText(meta.postmark, 24),
    note: sanitizeText(meta.note, 120),
    palette: {
      primary: sanitizeText(palette.primary, 16),
      secondary: sanitizeText(palette.secondary, 16),
      paper: sanitizeText(palette.paper, 16),
      accent: sanitizeText(palette.accent, 16),
    },
  };
}

function buildPromptPackage({
  channel = "video",
  styleId,
  userPrompt = "",
  analysisMeta = null,
  customLabel = "",
} = {}) {
  const catalog = getStyleCatalog();
  const resolvedChannel = catalog.channels[channel] ? channel : "video";
  const style = resolveStyleEntry(styleId, catalog);
  const analysis = analysisMeta ? compactMeta(analysisMeta) : null;
  const systemPrompt = sanitizeText(catalog.systemPrompt, 400);
  const constraintPrompt = sanitizeText(catalog.constraints.join(" "), 500);
  const channelPrompt = sanitizeText(catalog.channels[resolvedChannel]?.prefix, 240);
  const analysisPrompt = analysis
    ? sanitizeText(
        [
          catalog.channels[resolvedChannel]?.analysisTemplate || "",
          analysis.sceneType ? `sceneType=${analysis.sceneType}` : "",
          analysis.subjectSummary ? `subject=${analysis.subjectSummary}` : "",
          analysis.mood ? `mood=${analysis.mood}` : "",
          analysis.recommendedIntent ? `recommendedIntent=${analysis.recommendedIntent}` : "",
          analysis.location ? `location=${analysis.location}` : "",
          analysis.theme ? `theme=${analysis.theme}` : "",
          analysis.postmark ? `postmark=${analysis.postmark}` : "",
          analysis.note ? `note=${analysis.note}` : "",
          analysis.palette.primary ? `palette.primary=${analysis.palette.primary}` : "",
          analysis.palette.secondary ? `palette.secondary=${analysis.palette.secondary}` : "",
          analysis.palette.paper ? `palette.paper=${analysis.palette.paper}` : "",
          analysis.palette.accent ? `palette.accent=${analysis.palette.accent}` : "",
        ]
          .filter(Boolean)
          .join(" "),
        500,
      )
    : "";
  const stylePrompt = sanitizeText(style.prompt || catalog.fallback[`${resolvedChannel}Prompt`] || "", 320);
  const labelPrompt = sanitizeText(customLabel ? `label=${customLabel}` : "", 80);
  const normalizedUserPrompt = sanitizeText(userPrompt, 320);
  const parts = [systemPrompt, constraintPrompt, channelPrompt, stylePrompt, analysisPrompt, labelPrompt, normalizedUserPrompt].filter(Boolean);

  return {
    catalogVersion: catalog.version,
    channel: resolvedChannel,
    styleId: style.id,
    styleLabel: style.label,
    systemPrompt,
    constraintPrompt,
    channelPrompt,
    stylePrompt,
    analysisPrompt,
    userPrompt: normalizedUserPrompt,
    finalPrompt: parts.join("\n"),
  };
}

function serializeCatalogForClient() {
  const catalog = getStyleCatalog();
  return {
    version: catalog.version,
    defaultStyleId: catalog.defaultStyleId,
    systemPrompt: catalog.systemPrompt,
    constraints: catalog.constraints,
    channels: catalog.channels,
    styles: catalog.styles.map((style) => ({
      id: style.id,
      label: style.label,
      description: style.description,
      prompt: style.prompt,
      palette: style.palette,
    })),
  };
}

module.exports = {
  buildPromptPackage,
  getStyleCatalog,
  resolveStyleEntry,
  serializeCatalogForClient,
};
