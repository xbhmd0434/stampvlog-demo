const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const Busboy = require("busboy");
const {
  processUpload,
  processRegionStampUpload,
  materializeRegionStampVideoResult,
  composeRegionStampVideo,
  exportGif,
  MAX_UPLOAD_BYTES,
} = require("./media-pipeline.cjs");
const { SeedanceService } = require("./seedance-service.cjs");
const { buildPromptPackage, serializeCatalogForClient } = require("./style-catalog.cjs");
const { analyzeStamp, createFallbackAnalysis } = require("./stamp-analysis.cjs");
const { TaskStore, ensureDir } = require("./task-store.cjs");
const { DashScopeService } = require("./dashscope-service.cjs");

const DASH_SCOPE_ENDPOINT =
  process.env.DASHSCOPE_ENDPOINT || "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
const DASH_SCOPE_MODEL = process.env.DASHSCOPE_MODEL || "qwen-vl-max-latest";
const DASH_SCOPE_FALLBACK_MODELS = parseModelList(
  process.env.DASHSCOPE_FALLBACK_MODELS || process.env.DASHSCOPE_FALLBACK_MODEL || "",
  DASH_SCOPE_MODEL,
);
const WAN_IMAGE_ENDPOINT =
  process.env.WAN_IMAGE_ENDPOINT ||
  "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
const WAN_IMAGE_MODEL = process.env.WAN_IMAGE_MODEL || "wan2.7-image";

if (!process.env.DASHSCOPE_API_KEY) {
  console.warn("[server] DASHSCOPE_API_KEY is not set. AI image generation will not work.");
}

function extractJson(text) {
  const cleaned = text.replace(/```json|```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function parseModelList(value, primaryModel) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, all) => item !== primaryModel && all.indexOf(item) === index);
}

function isRetryableModelError(error) {
  const text = String(error?.message || error || "").toLowerCase();
  return /quota|limit|throttl|insufficient|exhaust|exceed|billing|balance|model|not found|not exist|unsupported|unavailable|invalid model|deployment|timeout|timed out|network|abort|503|502|504|429|rate/.test(text);
}

function normalizeMeta(meta = {}) {
  const compact = (value, fallback, maxLength) =>
    String(value || fallback).trim().replace(/\s+/g, " ").slice(0, maxLength);
  const hex = (value, fallback) => {
    const color = String(value || "").trim();
    return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
  };
  const numberInRange = (value, fallback, min, max) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  };
  return {
    location: compact(meta.location, "CITY WALK", 18).toUpperCase(),
    theme: compact(meta.theme, "FOCUS STAMP", 22).toUpperCase(),
    date: compact(meta.date, new Date().toISOString().slice(0, 7).replace("-", "."), 10),
    note: compact(meta.note, "DashScope generated a stamp memory.", 80),
    sceneType: compact(meta.sceneType || meta.subjectType, "unknown", 24).toLowerCase(),
    subjectSummary: compact(meta.subjectSummary, "Selected image region for a stamp.", 120),
    mood: compact(meta.mood, "memory", 40),
    recommendedIntent: compact(meta.recommendedIntent, "warm-memory", 32),
    safetyNotes: Array.isArray(meta.safetyNotes)
      ? meta.safetyNotes.map((item) => compact(item, "", 80)).filter(Boolean).slice(0, 4)
      : [],
    palette: {
      primary: hex(meta.palette?.primary, "#d95d39"),
      secondary: hex(meta.palette?.secondary, "#245c73"),
      paper: hex(meta.palette?.paper, "#f7f3ec"),
      accent: hex(meta.palette?.accent, "#b43c2f"),
    },
    intensity: numberInRange(meta.intensity, 0.32, 0.15, 0.65),
    postmark: compact(meta.postmark, "AI SCENE", 12).toUpperCase(),
  };
}

function isDataImageUrl(value) {
  return Boolean(value) && String(value).startsWith("data:image/");
}

function dataUrlToMimeType(dataUrl) {
  const match = String(dataUrl).match(/^data:([^;]+);base64,/);
  return match?.[1] || "image/png";
}

function extractWanImageUrl(result) {
  const content = result?.output?.choices?.[0]?.message?.content || result?.output?.choices?.[0]?.content || [];
  if (Array.isArray(content)) {
    for (const item of content) {
      if (item?.image) return item.image;
      if (item?.image_url?.url) return item.image_url.url;
      if (item?.url) return item.url;
    }
  }
  return (
    result?.output?.image_url ||
    result?.output?.url ||
    result?.output?.results?.[0]?.url ||
    result?.output?.results?.[0]?.image_url ||
    null
  );
}

async function downloadImageAsDataUrl(imageUrl) {
  if (String(imageUrl).startsWith("data:image/")) return imageUrl;
  const imageResponse = await fetch(imageUrl);
  if (!imageResponse.ok) {
    throw new Error(`Unable to download generated image: ${imageResponse.status}`);
  }
  const mimeType = imageResponse.headers.get("content-type") || "image/png";
  const buffer = Buffer.from(await imageResponse.arrayBuffer());
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function buildStampStylePrompt(style) {
  return [
    "STRICT TASK: style-transfer this exact cropped image region only. Content must remain unchanged.",
    "Do not reinterpret the scene. Do not redesign the scene. Do not generate a new image.",
    "Keep the exact same people, face, hands, clothing, props, background, sky, ground, edge-cut objects, composition, pose, scale, camera angle, and spatial relationships.",
    "Do not move, remove, replace, add, simplify, center, zoom, recrop, extend, or invent any visual element.",
    "Be bold ONLY in visual style, not in content.",
    style ||
      "Apply an innovative collectible stamp-art treatment to the existing crop: experimental risograph print, silkscreen ink layers, bold duotone/tritone palette, halftone texture, tactile paper grain, editorial travel-poster color blocking, crisp illustrated edge accents, subtle postal cancellation ink, tiny denomination-like print marks, and faint microtext-like decorative details integrated into the print surface.",
    "Make the style clearly different from the original photo while preserving all original content and shapes.",
    "Keep the output sharp, detailed, high-resolution, readable, and not blurry. Preserve facial details, important props, object edges, clothing folds, and background shapes.",
    "The stylized scene must fill the whole crop edge to edge. Do not add a separate white margin, mat, inset picture, checkerboard area, or decorative empty space.",
    "Return only the same crop with a new visual style. The frontend will paste it back into the original photo and add the outer stamp border.",
  ].join(" ");
}

function createHttpError(statusCode, payload) {
  const error = new Error(payload?.error || "Request failed.");
  error.statusCode = statusCode;
  error.payload = payload;
  return error;
}

async function requestWanStylizedImage({ imageBase64, style, requestId, outputSize = "1024*1024" }) {
  if (!process.env.DASHSCOPE_API_KEY) {
    throw createHttpError(503, {
      error: "Missing DASHSCOPE_API_KEY.",
      requestId,
      source: "local",
    });
  }
  if (!isDataImageUrl(imageBase64)) {
    throw createHttpError(400, { error: "imageBase64 must be a data:image URL.", requestId });
  }
  const startedAt = Date.now();
  const prompt = buildStampStylePrompt(style);
  try {
    const wanResponse = await fetch(WAN_IMAGE_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.DASHSCOPE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: WAN_IMAGE_MODEL,
        input: {
          messages: [
            {
              role: "user",
              content: [
                { image: imageBase64 },
                { text: prompt },
              ],
            },
          ],
        },
        parameters: { size: outputSize, n: 1 },
      }),
    });
    const result = await wanResponse.json();
    const latencyMs = Date.now() - startedAt;
    if (!wanResponse.ok) {
      console.warn(`[WanImage] ${requestId} failed ${wanResponse.status} model=${WAN_IMAGE_MODEL} latency=${latencyMs}ms`);
      throw createHttpError(wanResponse.status, {
        error: result?.message || result?.error?.message || "Wan image generation failed.",
        detail: result,
        requestId,
        source: "wan-error",
        model: WAN_IMAGE_MODEL,
        latencyMs,
      });
    }
    const imageUrl = extractWanImageUrl(result);
    if (!imageUrl) {
      console.warn(`[WanImage] ${requestId} missing image url model=${WAN_IMAGE_MODEL} latency=${latencyMs}ms`);
      throw createHttpError(502, {
        error: "Wan image generation did not return an image URL.",
        detail: result,
        requestId,
        source: "wan-no-image",
        model: WAN_IMAGE_MODEL,
        latencyMs,
      });
    }
    const imageDataUrl = await downloadImageAsDataUrl(imageUrl);
    console.log(`[WanImage] ${requestId} ok model=${WAN_IMAGE_MODEL} latency=${latencyMs}ms`);
    return {
      imageBase64: imageDataUrl,
      imageUrl,
      mimeType: dataUrlToMimeType(imageDataUrl),
      requestId,
      source: "wan-image",
      model: WAN_IMAGE_MODEL,
      latencyMs,
    };
  } catch (error) {
    if (error?.payload) throw error;
    const latencyMs = Date.now() - startedAt;
    console.warn(`[WanImage] ${requestId} network-error model=${WAN_IMAGE_MODEL} latency=${latencyMs}ms`);
    throw createHttpError(502, {
      error: error.message || "Unable to generate styled image.",
      requestId,
      source: "wan-network-error",
      model: WAN_IMAGE_MODEL,
      latencyMs,
    });
  }
}

async function requestDashScopeMeta({ imageBase64, requestId, userPrompt = "", model = DASH_SCOPE_MODEL }) {
  if (!process.env.DASHSCOPE_API_KEY) {
    throw createHttpError(503, {
      error: "Missing DASHSCOPE_API_KEY.",
      requestId,
      source: "local",
    });
  }
  if (!isDataImageUrl(imageBase64)) {
    throw createHttpError(400, { error: "imageBase64 must be a data:image URL.", requestId });
  }
  const startedAt = Date.now();
  const prompt = [
    "You are helping a mobile app turn a user photo into a collectible postage stamp.",
    "First understand the whole image, then recommend how the app should stylize only the selected crop.",
    "Look at the image and return ONLY valid JSON with these keys:",
    "sceneType: one of food, portrait, group_portrait, landscape, city, object, pet, document, other,",
    "subjectSummary: one concise Chinese sentence describing what the whole image shows,",
    "mood: 1-4 Chinese words describing the emotional tone,",
    "recommendedIntent: one of warm-memory, beauty, faithful, prank, dark-food,",
    "safetyNotes: an array of short Chinese guardrails for preserving the subject,",
    userPrompt ? `User selected options: ${String(userPrompt).slice(0, 180)}` : "",
    "location: 2-3 English words suitable for a stamp,",
    "theme: 2-3 English words describing the mood,",
    "date: YYYY.MM,",
    "note: one short Chinese sentence for the UI.",
    "palette: an object with primary, secondary, paper, accent as #RRGGBB colors inspired by the image,",
    "intensity: a number from 0.15 to 0.65 for how strong the visual tint should be,",
    "postmark: 1-2 short English words for the circular postmark.",
    "Default rule: food should look edible and appealing; portraits should remain natural and recognizable. Only recommend dark-food when the user's prompt clearly asks for dark cuisine or the food looks intentionally unpleasant.",
    "Keep location, theme, and postmark uppercase and concise.",
  ].join("\n");
  try {
    const dashscopeResponse = await fetch(DASH_SCOPE_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.DASHSCOPE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: imageBase64 } },
            ],
          },
        ],
      }),
    });
    const result = await dashscopeResponse.json();
    const latencyMs = Date.now() - startedAt;
    if (!dashscopeResponse.ok) {
      console.warn(`[DashScope] ${requestId} failed ${dashscopeResponse.status} model=${model} latency=${latencyMs}ms`);
      throw createHttpError(dashscopeResponse.status, {
        error: result?.message || result?.error?.message || "DashScope request failed.",
        detail: result,
        requestId,
        source: "dashscope-error",
        model,
        latencyMs,
      });
    }
    const content = result?.choices?.[0]?.message?.content || "";
    const parsed = extractJson(content);
    if (!parsed) {
      console.warn(`[DashScope] ${requestId} returned non-json model=${model} latency=${latencyMs}ms`);
      throw createHttpError(502, {
        error: "DashScope did not return JSON metadata.",
        raw: content,
        requestId,
        source: "dashscope-non-json",
        model,
        latencyMs,
      });
    }
    console.log(`[DashScope] ${requestId} ok model=${model} latency=${latencyMs}ms`);
    return {
      ...normalizeMeta(parsed),
      requestId,
      source: "dashscope",
      model,
      latencyMs,
    };
  } catch (error) {
    if (error?.payload) throw error;
    const latencyMs = Date.now() - startedAt;
    console.warn(`[DashScope] ${requestId} network-error model=${model} latency=${latencyMs}ms`);
    throw createHttpError(502, {
      error: error.message || "Unable to reach DashScope.",
      requestId,
      source: "dashscope-network-error",
      model,
      latencyMs,
    });
  }
}

function normalizeSequenceFrames(frames = []) {
  return frames.map((item, index) => {
    if (typeof item === "string") {
      return { index, imageBase64: item, key: "" };
    }
    return {
      index: Number.isFinite(Number(item?.index)) ? Number(item.index) : index,
      imageBase64: item?.imageBase64,
      key: item?.key || "",
    };
  });
}

async function parseJsonBody(request, maxBytes = 11 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Request body is too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    request.on("error", reject);
  });
}

const DIST_ROOT = path.join(__dirname, "..", "dist");
const STORAGE_ROOT = path.join(__dirname, "..", ".runtime");
const TASKS_ROOT = path.join(STORAGE_ROOT, "tasks");
const UPLOAD_ROOT = path.join(STORAGE_ROOT, "media", "uploads");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".m4v": "video/x-m4v",
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(message);
}

function buildBaseUrl(request) {
  const protocol = request.headers["x-forwarded-proto"] || "http";
  return `${protocol}://${request.headers.host}`;
}

function createTaskId() {
  return `task_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function parseJsonField(value, fallback = {}) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

async function parseJsonRequest(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

function sanitizeFileName(fileName) {
  return String(fileName || "upload.bin").replace(/[^a-zA-Z0-9._-]/g, "_");
}

function isSeedanceTerminalStatus(status) {
  return (
    status === "succeeded" ||
    status === "failed" ||
    status === "timeout" ||
    status === "review_failed" ||
    status === "quota_exceeded" ||
    status === "invalid_request"
  );
}

function dedupeWarnings(...groups) {
  return [...new Set(groups.flat().filter(Boolean).map((item) => String(item).trim()).filter(Boolean))];
}

function createRegionStampInitialTask({ taskId, createdAt, uploadFile, edit, promptPackage, pollUrl }) {
  return {
    id: taskId,
    type: "video-region-stamp",
    status: "processing",
    stage: "preprocessing",
    progress: 12,
    message: "正在预处理局部视频片段。",
    createdAt,
    updatedAt: createdAt,
    warnings: [],
    providerMode: "pending",
    retryCount: 0,
    error: "",
    api: {
      pollUrl,
    },
    capabilities: {
      seedanceMode: "region-only",
      composeLocally: true,
    },
    resultProvenance: {
      regionInput: "pending",
      regionOutput: "pending",
      finalVideo: "pending",
      gif: "not-exported",
    },
    media: {
      original: {
        fileName: uploadFile.fileName,
        mimeType: uploadFile.mimeType,
        localPath: uploadFile.filePath,
      },
      regionInput: null,
      regionOutput: null,
      finalVideo: null,
    },
    edit: {
      ratio: edit.ratio || "9:16",
      crop: edit.crop || null,
      segment: edit.segment || null,
      prompt: String(edit.prompt || "").trim(),
      styleId: edit.styleId || "",
      promptPackage,
      analysisMeta: edit.analysisMeta || null,
      customLabel: String(edit.customLabel || "").trim(),
      quality: edit.quality || "720p",
      output: edit.output || null,
      businessLabel: String(edit.businessLabel || edit.tag || "").trim(),
    },
    seedance: null,
    result: {
      videoUrl: "",
      localPath: "",
      regionVideoUrl: "",
      regionLocalPath: "",
      gifUrl: "",
      gifLocalPath: "",
    },
  };
}

function isRegionTaskActive(task) {
  return ["processing", "generating", "compositing"].includes(task?.status);
}

async function parseMultipartRequest(request, taskId) {
  await ensureDir(UPLOAD_ROOT);

  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: request.headers,
      limits: {
        files: 1,
        fileSize: MAX_UPLOAD_BYTES,
      },
    });

    const fields = {};
    let uploadFile = null;
    let aborted = false;

    busboy.on("field", (fieldName, value) => {
      fields[fieldName] = value;
    });

    busboy.on("file", (fieldName, fileStream, info) => {
      const originalName = sanitizeFileName(info.filename || `${taskId}.bin`);
      const outputPath = path.join(UPLOAD_ROOT, `${taskId}-${originalName}`);
      const writeStream = fs.createWriteStream(outputPath);
      uploadFile = {
        fieldName,
        fileName: originalName,
        mimeType: info.mimeType || "application/octet-stream",
        filePath: outputPath,
      };

      fileStream.on("limit", () => {
        aborted = true;
        writeStream.destroy();
        reject(new Error(`文件过大，单文件请控制在 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB 内。`));
      });
      fileStream.on("error", reject);
      writeStream.on("error", reject);
      fileStream.pipe(writeStream);
    });

    busboy.on("finish", async () => {
      if (aborted) {
        return;
      }
      if (!uploadFile) {
        reject(new Error("缺少上传文件。"));
        return;
      }
      resolve({ fields, uploadFile });
    });

    busboy.on("error", reject);
    request.pipe(busboy);
  });
}

async function createServer() {
  await ensureDir(STORAGE_ROOT);
  const taskStore = new TaskStore({ storageRoot: TASKS_ROOT });
  await taskStore.ready();

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, buildBaseUrl(request));

    try {
      if (request.method === "GET" && url.pathname === "/api/style-catalog") {
        sendJson(response, 200, { catalog: serializeCatalogForClient() });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/analyze-stamp") {
        const payload = await parseJsonRequest(request);
        let analyzed;
        if (isDataImageUrl(payload.imageBase64) && process.env.DASHSCOPE_API_KEY) {
          const analysisModels = [DASH_SCOPE_MODEL, ...DASH_SCOPE_FALLBACK_MODELS];
          let lastAnalysisError = null;
          for (let index = 0; index < analysisModels.length; index += 1) {
            const model = analysisModels[index];
            try {
              const metaResult = await requestDashScopeMeta({
                imageBase64: payload.imageBase64,
                requestId: `analysis_${Date.now().toString(36)}`,
                userPrompt: payload.userPrompt,
                model,
              });
              analyzed = {
                success: true,
                fallbackUsed: index > 0,
                warnings: index > 0 ? [`Vision analysis fallback model used: ${model}`] : [],
                analysis: metaResult,
                meta: metaResult,
              };
              break;
            } catch (error) {
              lastAnalysisError = error;
              console.warn(`[server] DashScope whole-image analysis failed on ${model}:`, error.message);
              if (!isRetryableModelError(error)) break;
            }
          }
          if (!analyzed && lastAnalysisError) {
            console.warn("[server] DashScope whole-image analysis exhausted fallback models:", lastAnalysisError.message);
          }
        }
        try {
          if (!analyzed) {
            analyzed = analyzeStamp({
              hints: payload.hints || {},
              styleId: payload.styleId,
              userPrompt: payload.userPrompt,
              customLabel: payload.customLabel,
            });
          }
        } catch (error) {
          analyzed = createFallbackAnalysis({
            styleId: payload.styleId,
            reason: error.message,
            userPrompt: payload.userPrompt,
            customLabel: payload.customLabel,
          });
        }

        const promptPackage = buildPromptPackage({
          channel: "static",
          styleId: payload.styleId,
          userPrompt: payload.userPrompt,
          analysisMeta: analyzed.meta,
          customLabel: payload.customLabel,
        });
        sendJson(response, 200, {
          analysis: analyzed.analysis,
          meta: analyzed.meta,
          warnings: analyzed.warnings,
          fallbackUsed: analyzed.fallbackUsed,
          promptPackage,
        });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/generate-stamp-image") {
        const payload = await parseJsonRequest(request);
        const dashscopeService = new DashScopeService();
        
        if (!dashscopeService.isConfigured()) {
          sendJson(response, 200, {
            success: false,
            fallbackUsed: true,
            warning: "DASHSCOPE_API_KEY environment variable is not configured. Falling back to original image."
          });
          return;
        }

        try {
          const imageBase64Input = payload.imageBase64 || payload.image_base64;
          if (!isDataImageUrl(imageBase64Input)) {
            sendJson(response, 400, {
              success: false,
              error: "imageBase64 must be a cropped data:image URL.",
            });
            return;
          }
          const prompt = payload.prompt || buildStampStylePrompt(payload.style || payload.styleLabel);
          const result = await dashscopeService.submitAndPollTask({
            imageBase64: imageBase64Input,
            prompt,
            styleLabel: payload.styleLabel || "Travel Memory"
          });
          sendJson(response, 200, {
            success: true,
            imageBase64: result.imageBase64,
            image_base64: result.imageBase64,
            taskId: result.taskId,
            model: result.model,
            fallbackUsed: Boolean(result.fallbackUsed),
          });
        } catch (error) {
          console.error("[server] DashScope image editing error:", error.message);
          sendJson(response, 200, {
            success: false,
            fallbackUsed: true,
            warning: `DashScope stylization failed: ${error.message}. Falling back to original image.`
          });
        }
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/generate-live-stamp-sequence") {
        const requestId = `seq_${Date.now().toString(36)}`;
        const startedAt = Date.now();
        const LIVE_SEQUENCE_MAX_FRAMES = 12;
        const LIVE_SEQUENCE_MAX_BYTES = 80 * 1024 * 1024;

        let body;
        try {
          body = await parseJsonBody(request, LIVE_SEQUENCE_MAX_BYTES);
        } catch (error) {
          sendJson(response, 400, { error: error.message, requestId });
          return;
        }

        const frames = normalizeSequenceFrames(body.frames);
        if (!frames.length) {
          sendJson(response, 400, { error: "frames must be a non-empty array.", requestId });
          return;
        }

        if (frames.length > LIVE_SEQUENCE_MAX_FRAMES) {
          sendJson(response, 400, {
            error: `frames exceeds the limit of ${LIVE_SEQUENCE_MAX_FRAMES}.`,
            requestId,
            maxFrames: LIVE_SEQUENCE_MAX_FRAMES,
          });
          return;
        }

        for (const frame of frames) {
          if (!isDataImageUrl(frame.imageBase64)) {
            sendJson(response, 400, {
              error: `frames[${frame.index}] must include imageBase64 as a data:image URL.`,
              requestId,
            });
            return;
          }
        }

        try {
          const analyzeFirstFrame = body.analyzeFirstFrame !== false;
          let meta = null;
          if (analyzeFirstFrame) {
            try {
              meta = await requestDashScopeMeta({
                imageBase64: frames[0].imageBase64,
                requestId: `${requestId}_meta`,
              });
            } catch (error) {
              console.warn(`[LiveSequence] ${requestId} metadata skipped: ${error.message}`);
            }
          }

          const styledFrames = [];
          for (const frame of frames) {
            const styled = await requestWanStylizedImage({
              imageBase64: frame.imageBase64,
              style: body.style,
              requestId: `${requestId}_f${frame.index}`,
            });
            styledFrames.push({
              index: frame.index,
              key: frame.key || "",
              imageBase64: styled.imageBase64,
              mimeType: styled.mimeType,
              source: styled.source,
              model: styled.model,
              latencyMs: styled.latencyMs,
              requestId: styled.requestId,
            });
          }

          sendJson(response, 200, {
            requestId,
            source: "wan-image-sequence",
            mode: "live_stamp_sequence",
            frameCount: styledFrames.length,
            fps: Number.isFinite(Number(body.fps)) ? Number(body.fps) : 8,
            preserveTiming: true,
            processingContract: {
              inputType: "cropped_focus_frames",
              outputType: "styled_focus_frames",
              composition: "replace the same frame index back into the original live-photo/video timeline",
            },
            meta,
            frames: styledFrames,
            style: body.style || null,
            latencyMs: Date.now() - startedAt,
          });
        } catch (error) {
          sendJson(response, error.statusCode || 502, error.payload || { error: error.message, requestId });
        }
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/video-region-stamp-tasks") {
        const taskId = createTaskId();
        const createdAt = new Date().toISOString();
        const baseUrl = buildBaseUrl(request);
        const pollUrl = `${baseUrl}/api/video-region-stamp-tasks/${taskId}`;
        const seedanceService = new SeedanceService({ storageRoot: STORAGE_ROOT, baseUrl });
        const parsed = await parseMultipartRequest(request, taskId);
        const edit = parseJsonField(parsed.fields.edit, {});
        const promptPackage = buildPromptPackage({
          channel: "video",
          styleId: edit.styleId,
          userPrompt: edit.prompt,
          analysisMeta: edit.analysisMeta || null,
          customLabel: edit.customLabel || "",
        });

        const initialTask = createRegionStampInitialTask({
          taskId,
          createdAt,
          uploadFile: parsed.uploadFile,
          edit,
          promptPackage,
          pollUrl,
        });
        await taskStore.set(initialTask);

        try {
          const mediaResult = await processRegionStampUpload({
            taskId,
            filePath: parsed.uploadFile.filePath,
            fileName: parsed.uploadFile.fileName,
            mimeType: parsed.uploadFile.mimeType,
            edit: {
              ...edit,
              promptPackage,
            },
            storageRoot: STORAGE_ROOT,
            baseUrl,
          });

          const seedance = await seedanceService.submitRegionStampTask({
            taskId,
            regionInput: mediaResult.regionInput,
            regionReferenceImage: mediaResult.regionReferenceImage,
            edit: mediaResult.edit,
            promptPackage,
          });

          const nextTask = await taskStore.replace(taskId, (current) => ({
            ...current,
            status: "generating",
            stage: "submitted",
            progress: 38,
            message: "局部片段预处理完成，已提交 Seedance 2.0。",
            providerMode: seedance.providerMode,
            warnings: dedupeWarnings(current.warnings, seedance.warnings),
            resultProvenance: {
              ...current.resultProvenance,
              regionInput: "local:ffmpeg",
              regionOutput: seedance.resultProvenance || "pending",
            },
            media: {
              ...current.media,
              original: mediaResult.original,
              regionInput: mediaResult.regionInput,
              regionReferenceImage: mediaResult.regionReferenceImage,
            },
            composition: mediaResult.composition,
            edit: mediaResult.edit,
            seedance,
          }));

          sendJson(response, 202, { task: nextTask });
        } catch (error) {
          const normalizedError = seedanceService.normalizeError(error);
          const failedTask = await taskStore.replace(taskId, (current) => ({
            ...current,
            status: "failed",
            stage: "failed",
            progress: 100,
            message: normalizedError.message,
            error: normalizedError.message,
            warnings: dedupeWarnings(current.warnings, normalizedError.rawMessage),
          }));
          sendJson(response, 400, { error: normalizedError.message, task: failedTask });
        }
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/video-region-stamp-tasks/")) {
        const taskId = url.pathname.split("/")[3];
        if (!taskId) {
          sendJson(response, 400, { error: "缺少任务 ID。" });
          return;
        }

        const baseUrl = buildBaseUrl(request);
        const seedanceService = new SeedanceService({ storageRoot: STORAGE_ROOT, baseUrl });
        let task = await taskStore.get(taskId);
        if (!task || task.type !== "video-region-stamp") {
          sendJson(response, 404, { error: "任务不存在。" });
          return;
        }

        if (isRegionTaskActive(task) && task.seedance?.providerTaskId) {
          try {
            const polled = await seedanceService.pollRegionStampTask(task);

            if (polled.status === "succeeded" && polled.result) {
              task = await taskStore.replace(taskId, (current) => ({
                ...current,
                status: "compositing",
                stage: "downloading",
                progress: 92,
                message: "模型片段已完成，正在下载并准备本地合成。",
                providerMode: polled.providerMode || current.providerMode,
                warnings: dedupeWarnings(current.warnings, polled.warnings),
                seedance: {
                  ...current.seedance,
                  pollCount: polled.pollCount,
                  providerStatus: polled.status,
                  rawStatus: polled.rawStatus || polled.status,
                },
              }));

              const regionOutput = await materializeRegionStampVideoResult({
                taskId,
                providerResult: polled.result,
                storageRoot: STORAGE_ROOT,
                baseUrl,
              });

              task = await taskStore.replace(taskId, (current) => ({
                ...current,
                status: "compositing",
                stage: "compositing",
                progress: 96,
                message: "正在将局部视频贴回原视频。",
                media: {
                  ...current.media,
                  regionOutput,
                },
                resultProvenance: {
                  ...current.resultProvenance,
                  regionOutput: polled.resultProvenance || current.resultProvenance?.regionOutput || "pending",
                },
                result: {
                  ...current.result,
                  regionVideoUrl: regionOutput.publicUrl,
                  regionLocalPath: regionOutput.localPath,
                },
              }));

              const finalVideo = await composeRegionStampVideo({
                taskId,
                originalVideoPath: task.media.original.localPath,
                regionVideoPath: regionOutput.localPath,
                edit: task.edit,
                storageRoot: STORAGE_ROOT,
                baseUrl,
              });

              task = await taskStore.replace(taskId, (current) => ({
                ...current,
                status: "succeeded",
                stage: "succeeded",
                progress: 100,
                message: "局部邮票化视频已生成完成。",
                warnings: dedupeWarnings(current.warnings, polled.warnings),
                media: {
                  ...current.media,
                  regionOutput,
                  finalVideo,
                },
                resultProvenance: {
                  ...current.resultProvenance,
                  regionOutput: polled.resultProvenance || current.resultProvenance?.regionOutput || "pending",
                  finalVideo: "local:ffmpeg-compose",
                },
                seedance: {
                  ...current.seedance,
                  pollCount: polled.pollCount,
                  providerStatus: polled.status,
                  rawStatus: polled.rawStatus || polled.status,
                },
                result: {
                  ...current.result,
                  videoUrl: finalVideo.publicUrl,
                  localPath: finalVideo.localPath,
                  regionVideoUrl: regionOutput.publicUrl,
                  regionLocalPath: regionOutput.localPath,
                },
              }));
            } else if (isSeedanceTerminalStatus(polled.status)) {
              task = await taskStore.replace(taskId, (current) => ({
                ...current,
                status: "failed",
                stage: "failed",
                progress: 100,
                message: seedanceService.normalizeError(polled.message).message,
                error: seedanceService.normalizeError(polled.message).message,
                warnings: dedupeWarnings(current.warnings, polled.warnings, polled.message),
                seedance: {
                  ...current.seedance,
                  pollCount: polled.pollCount,
                  providerStatus: polled.status,
                  rawStatus: polled.rawStatus || polled.status,
                },
              }));
            } else {
              task = await taskStore.replace(taskId, (current) => ({
                ...current,
                status: "generating",
                stage: polled.status,
                progress: polled.progress,
                message: polled.message,
                warnings: dedupeWarnings(current.warnings, polled.warnings),
                seedance: {
                  ...current.seedance,
                  pollCount: polled.pollCount,
                  providerStatus: polled.status,
                  rawStatus: polled.rawStatus || polled.status,
                },
              }));
            }
          } catch (error) {
            const normalizedError = seedanceService.normalizeError(error);
            task = await taskStore.replace(taskId, (current) => ({
              ...current,
              status: "failed",
              stage: "failed",
              progress: 100,
              message: normalizedError.message,
              error: normalizedError.message,
              warnings: dedupeWarnings(current.warnings, normalizedError.rawMessage),
            }));
          }
        }

        sendJson(response, 200, { task });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/video-tasks") {
        const taskId = createTaskId();
        const createdAt = new Date().toISOString();
        const baseUrl = buildBaseUrl(request);
        const seedanceService = new SeedanceService({ storageRoot: STORAGE_ROOT, baseUrl });
        const parsed = await parseMultipartRequest(request, taskId);
        const edit = parseJsonField(parsed.fields.edit, {});
        const promptPackage = buildPromptPackage({
          channel: "video",
          styleId: edit.styleId,
          userPrompt: edit.prompt,
          analysisMeta: edit.analysisMeta || null,
          customLabel: edit.customLabel || "",
        });

        const initialTask = {
          id: taskId,
          type: "video-generation",
          status: "processing",
          stage: "processing",
          progress: 20,
          message: "后端正在处理上传素材。",
          createdAt,
          updatedAt: createdAt,
          warnings: [],
          providerMode: "pending",
          retryCount: 0,
          resultProvenance: {
            video: "pending",
            gif: "not-exported",
          },
          error: "",
          media: {
            original: {
              fileName: parsed.uploadFile.fileName,
              mimeType: parsed.uploadFile.mimeType,
              localPath: parsed.uploadFile.filePath,
            },
            processed: null,
          },
          edit: {
            ratio: edit.ratio || "9:16",
            crop: edit.crop || null,
            segment: edit.segment || null,
            prompt: String(edit.prompt || "").trim(),
            styleId: edit.styleId || "",
            promptPackage,
            analysisMeta: edit.analysisMeta || null,
            customLabel: String(edit.customLabel || "").trim(),
            quality: edit.quality || "720p",
          },
          seedance: null,
          result: {
            videoUrl: "",
            gifUrl: "",
            localPath: "",
            gifLocalPath: "",
          },
        };
        await taskStore.set(initialTask);

        try {
          const mediaResult = await processUpload({
            taskId,
            filePath: parsed.uploadFile.filePath,
            fileName: parsed.uploadFile.fileName,
            mimeType: parsed.uploadFile.mimeType,
            edit,
            storageRoot: STORAGE_ROOT,
            baseUrl,
          });

          const seedance = await seedanceService.submitTask({
            taskId,
            processedMedia: mediaResult.processed,
            edit: mediaResult.edit,
            promptPackage,
          });

          const nextTask = await taskStore.replace(taskId, (current) => ({
            ...current,
            status: "generating",
            stage: "generating",
            progress: 56,
            message: "素材处理完成，已提交 Seedance。",
            providerMode: seedance.providerMode,
            warnings: dedupeWarnings(current.warnings, seedance.warnings),
            resultProvenance: {
              ...current.resultProvenance,
              video: seedance.resultProvenance || "pending",
            },
            media: mediaResult,
            edit: mediaResult.edit,
            seedance,
          }));

          sendJson(response, 202, { task: nextTask });
        } catch (error) {
          const normalizedError = seedanceService.normalizeError(error);
          const failedTask = await taskStore.replace(taskId, (current) => ({
            ...current,
            status: "failed",
            stage: "failed",
            progress: 100,
            message: normalizedError.message,
            error: normalizedError.message,
            warnings: dedupeWarnings(current.warnings, normalizedError.rawMessage),
          }));
          sendJson(response, 400, { error: normalizedError.message, task: failedTask });
        }
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/video-tasks/recent") {
        const recent = await taskStore.listRecent(1);
        sendJson(response, 200, { task: recent[0] || null });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/video-tasks/")) {
        const taskId = url.pathname.split("/")[3];
        if (!taskId) {
          sendJson(response, 400, { error: "缺少任务 ID。" });
          return;
        }

        const baseUrl = buildBaseUrl(request);
        const seedanceService = new SeedanceService({ storageRoot: STORAGE_ROOT, baseUrl });
        let task = await taskStore.get(taskId);
        if (!task) {
          sendJson(response, 404, { error: "任务不存在。" });
          return;
        }

        if (task.status === "generating" || task.status === "processing") {
          try {
            const polled = await seedanceService.pollTask(task);
            task = await taskStore.replace(taskId, (current) => ({
              ...current,
              providerMode: polled.providerMode || current.providerMode,
              status: isSeedanceTerminalStatus(polled.status)
                ? polled.status === "succeeded"
                  ? "succeeded"
                  : "failed"
                : "generating",
              stage: polled.status,
              progress: polled.progress,
              message: polled.message,
              error:
                polled.status === "succeeded"
                  ? ""
                  : isSeedanceTerminalStatus(polled.status)
                  ? seedanceService.normalizeError(polled.message).message
                  : "",
              warnings: dedupeWarnings(current.warnings, polled.warnings),
              resultProvenance: polled.resultProvenance
                ? {
                    ...current.resultProvenance,
                    video: polled.resultProvenance,
                  }
                : current.resultProvenance,
              seedance: {
                ...current.seedance,
                pollCount: polled.pollCount,
              },
              result: polled.result
                ? {
                    ...current.result,
                    videoUrl: polled.result.videoUrl,
                    localPath: polled.result.localPath,
                  }
                : current.result,
            }));
          } catch (error) {
            const normalizedError = seedanceService.normalizeError(error);
            task = await taskStore.replace(taskId, (current) => ({
              ...current,
              status: "failed",
              stage: "failed",
              progress: 100,
              message: normalizedError.message,
              error: normalizedError.message,
              warnings: dedupeWarnings(current.warnings, normalizedError.rawMessage),
            }));
          }
        }

        sendJson(response, 200, { task });
        return;
      }

      if (request.method === "POST" && /\/api\/video-tasks\/[^/]+\/retry$/.test(url.pathname)) {
        const taskId = url.pathname.split("/")[3];
        const existing = await taskStore.get(taskId);
        if (!existing) {
          sendJson(response, 404, { error: "任务不存在。" });
          return;
        }

        const baseUrl = buildBaseUrl(request);
        const seedanceService = new SeedanceService({ storageRoot: STORAGE_ROOT, baseUrl });
        const promptPackage = buildPromptPackage({
          channel: "video",
          styleId: existing.edit?.styleId,
          userPrompt: existing.edit?.prompt,
          analysisMeta: existing.edit?.analysisMeta || null,
          customLabel: existing.edit?.customLabel || "",
        });
        const seedance = await seedanceService.submitTask({
          taskId,
          processedMedia: existing.media.processed,
          edit: existing.edit,
          promptPackage,
        });

        const task = await taskStore.replace(taskId, (current) => ({
          ...current,
          status: "generating",
          stage: "generating",
          progress: 56,
          message: "已重新提交 Seedance 任务。",
          error: "",
          providerMode: seedance.providerMode,
          retryCount: Number(current.retryCount || 0) + 1,
          warnings: dedupeWarnings(current.warnings, seedance.warnings),
          resultProvenance: {
            ...current.resultProvenance,
            video: seedance.resultProvenance || current.resultProvenance?.video || "pending",
          },
          edit: {
            ...current.edit,
            promptPackage,
          },
          seedance,
        }));

        sendJson(response, 200, { task });
        return;
      }

      if (request.method === "POST" && /\/api\/video-tasks\/[^/]+\/export-gif$/.test(url.pathname)) {
        const taskId = url.pathname.split("/")[3];
        const task = await taskStore.get(taskId);
        if (!task) {
          sendJson(response, 404, { error: "任务不存在。" });
          return;
        }
        if (!task.result?.localPath) {
          sendJson(response, 409, { error: "结果视频尚未生成完成。" });
          return;
        }

        const gif = await exportGif({
          taskId,
          inputVideoPath: task.result.localPath,
          storageRoot: STORAGE_ROOT,
          baseUrl: buildBaseUrl(request),
        });

        const nextTask = await taskStore.replace(taskId, (current) => ({
          ...current,
          resultProvenance: {
            ...current.resultProvenance,
            gif: "local:ffmpeg",
          },
          result: {
            ...current.result,
            gifUrl: gif.publicUrl,
            gifLocalPath: gif.localPath,
          },
        }));

        sendJson(response, 200, { task: nextTask, gifUrl: gif.publicUrl });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/media/")) {
        const filePath = path.normalize(path.join(STORAGE_ROOT, url.pathname));
        if (!filePath.startsWith(STORAGE_ROOT)) {
          sendText(response, 403, "Forbidden");
          return;
        }

        fs.readFile(filePath, (error, data) => {
          if (error) {
            sendText(response, 404, "Not found");
            return;
          }
          response.writeHead(200, {
            "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
            "Cache-Control": "no-store",
          });
          response.end(data);
        });
        return;
      }

      if (request.method === "GET") {
        const cleanPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
        const filePath = path.normalize(path.join(DIST_ROOT, cleanPath));
        if (!filePath.startsWith(DIST_ROOT)) {
          sendText(response, 403, "Forbidden");
          return;
        }

        fs.readFile(filePath, (error, data) => {
          if (error) {
            fs.readFile(path.join(DIST_ROOT, "index.html"), (fallbackError, fallbackData) => {
              if (fallbackError) {
                sendText(response, 404, "Not found");
                return;
              }
              response.writeHead(200, {
                "Content-Type": mimeTypes[".html"],
              });
              response.end(fallbackData);
            });
            return;
          }

          response.writeHead(200, {
            "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
          });
          response.end(data);
        });
        return;
      }

      sendText(response, 405, "Method not allowed");
    } catch (error) {
      console.error("[server]", error);
      if (request.method === "POST" && url.pathname === "/api/video-region-stamp-tasks") {
        sendJson(response, 400, { error: error.message || "创建局部邮票化任务失败。" });
        return;
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/video-region-stamp-tasks/")) {
        sendJson(response, 500, { error: error.message || "局部邮票化任务查询失败。" });
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/video-tasks") {
        sendJson(response, 400, { error: error.message || "创建任务失败。" });
        return;
      }
      if (request.method === "POST" && /\/api\/video-tasks\/[^/]+\/export-gif$/.test(url.pathname)) {
        sendJson(response, 500, { error: error.message || "GIF 导出失败。" });
        return;
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/video-tasks/")) {
        sendJson(response, 500, { error: error.message || "任务查询失败。" });
        return;
      }
      sendJson(response, 500, { error: error.message || "服务异常。" });
    }
  });

  return server;
}

async function startServer({ port = Number(process.env.PORT || 3000) } = {}) {
  const server = await createServer();
  server.listen(port, () => {
    console.log(`StampVlog demo server is running at http://localhost:${port}`);
  });
  return server;
}

module.exports = {
  createServer,
  startServer,
};
