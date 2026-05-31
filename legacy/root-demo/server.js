const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { createSeedanceService } = require("./seedanceService");

const root = __dirname;

loadProjectEnv();

const port = Number(process.env.PORT || 5174);

const DASH_SCOPE_ENDPOINT =
  process.env.DASHSCOPE_ENDPOINT || "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
const DASH_SCOPE_MODEL = process.env.DASHSCOPE_MODEL || "qwen-vl-max-latest";
const WAN_IMAGE_ENDPOINT =
  process.env.WAN_IMAGE_ENDPOINT ||
  "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
const WAN_IMAGE_MODELS = parseEnvList(process.env.WAN_IMAGE_MODELS || process.env.WAN_IMAGE_MODEL, [
  "qwen-image-edit-plus",
]);
const SEEDANCE_MAX_UPLOAD_BYTES = Number(process.env.SEEDANCE_MAX_UPLOAD_BYTES || 50 * 1024 * 1024);
const SEEDANCE_MAX_BODY_BYTES = Number(process.env.SEEDANCE_MAX_BODY_BYTES || 70 * 1024 * 1024);
const SEEDANCE_MAX_DURATION_SECONDS = Number(process.env.SEEDANCE_MAX_DURATION_SECONDS || 15);
const SEEDANCE_STORAGE_ROOT = path.join(root, "storage", "seedance");
const SEEDANCE_UPLOAD_DIR = path.join(SEEDANCE_STORAGE_ROOT, "uploads");
const SEEDANCE_REFERENCE_DIR = path.join(SEEDANCE_STORAGE_ROOT, "references");
const SEEDANCE_RESULT_DIR = path.join(SEEDANCE_STORAGE_ROOT, "results");
const SEEDANCE_RECORDS_FILE = path.join(SEEDANCE_STORAGE_ROOT, "records.json");
const SEEDANCE_PUBLIC_BASE_URL = String(process.env.SEEDANCE_PUBLIC_BASE_URL || "").trim().replace(/\/$/, "");
const SAMPLE_MOCK_VIDEO = path.join(root, "5686ae110937ee4a7e209901d1002a0e.mp4");
const seedanceService = createSeedanceService();

ensureDir(SEEDANCE_STORAGE_ROOT);
ensureDir(SEEDANCE_UPLOAD_DIR);
ensureDir(SEEDANCE_REFERENCE_DIR);
ensureDir(SEEDANCE_RESULT_DIR);

const seedanceStore = loadSeedanceStore();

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
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function createHttpError(statusCode, payload) {
  const error = new Error(payload?.error || "Request failed.");
  error.statusCode = statusCode;
  error.payload = payload;
  return error;
}

function loadProjectEnv() {
  const envFiles = [".env", ".env.local"];
  const lockedKeys = new Set(Object.keys(process.env));

  for (const fileName of envFiles) {
    const filePath = path.join(root, fileName);
    if (!fs.existsSync(filePath)) continue;

    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;

      const separatorIndex = line.indexOf("=");
      if (separatorIndex === -1) continue;

      const key = line.slice(0, separatorIndex).trim();
      if (!key || lockedKeys.has(key)) continue;

      const rawValue = line.slice(separatorIndex + 1).trim();
      const value = rawValue.replace(/^(['"])([\s\S]*)\1$/, "$2");
      process.env[key] = value;
    }
  }
}

function parseEnvList(value, fallback = []) {
  const list = String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length ? list : fallback;
}

function ensureDir(directoryPath) {
  fs.mkdirSync(directoryPath, { recursive: true });
}

function loadSeedanceStore() {
  if (!fs.existsSync(SEEDANCE_RECORDS_FILE)) {
    return { jobs: [] };
  }

  try {
    const raw = fs.readFileSync(SEEDANCE_RECORDS_FILE, "utf8");
    const parsed = JSON.parse(raw || "{}");
    return {
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
    };
  } catch {
    return { jobs: [] };
  }
}

function saveSeedanceStore() {
  fs.writeFileSync(SEEDANCE_RECORDS_FILE, JSON.stringify(seedanceStore, null, 2));
}

function upsertSeedanceJob(job) {
  const index = seedanceStore.jobs.findIndex((item) => item.id === job.id);
  if (index === -1) {
    seedanceStore.jobs.unshift(job);
  } else {
    seedanceStore.jobs[index] = job;
  }
  seedanceStore.jobs = seedanceStore.jobs
    .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime())
    .slice(0, 80);
  saveSeedanceStore();
}

function getSeedanceJob(jobId) {
  return seedanceStore.jobs.find((job) => job.id === jobId) || null;
}

function makeJobId(prefix = "job") {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

function toPosixPath(filePath) {
  return filePath.split(path.sep).join("/");
}

function absoluteToRelativeUrl(filePath) {
  return `/${toPosixPath(path.relative(root, filePath))}`;
}

function ensureRelativeUrl(value) {
  return String(value || "").startsWith("/") ? value : `/${String(value || "").replace(/^\/+/, "")}`;
}

function buildPublicAssetUrl(relativeUrl) {
  if (!SEEDANCE_PUBLIC_BASE_URL) return null;
  return new URL(ensureRelativeUrl(relativeUrl), `${SEEDANCE_PUBLIC_BASE_URL}/`).toString();
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function dataUrlToBuffer(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (!match) {
    throw new Error("Invalid data URL.");
  }

  return {
    mimeType: match[1],
    buffer: Buffer.from(match[2], "base64"),
  };
}

function guessExtension(fileName, mimeType) {
  const originalExt = path.extname(String(fileName || "")).toLowerCase();
  if (originalExt) return originalExt;

  const map = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm",
  };

  return map[String(mimeType || "").toLowerCase()] || ".bin";
}

function writeDataUrlAsset({ dataUrl, fileName, directoryPath, filePrefix }) {
  const { buffer, mimeType } = dataUrlToBuffer(dataUrl);
  const extension = guessExtension(fileName, mimeType);
  const filePath = path.join(directoryPath, `${filePrefix}${extension}`);
  fs.writeFileSync(filePath, buffer);
  return {
    filePath,
    mimeType,
    bytes: buffer.length,
    relativeUrl: absoluteToRelativeUrl(filePath),
  };
}

function fileToDataUrl(filePath, mimeType) {
  const buffer = fs.readFileSync(filePath);
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function readStoredReferenceDataUrl(job) {
  if (!job.referenceAssetPath || !job.referenceMimeType || !fs.existsSync(job.referenceAssetPath)) {
    return null;
  }
  return fileToDataUrl(job.referenceAssetPath, job.referenceMimeType);
}

function getMockResultUrl(job) {
  if (job.sourceMediaKind === "video" && job.sourceUrl) {
    return job.sourceUrl;
  }
  if (fs.existsSync(SAMPLE_MOCK_VIDEO)) {
    return absoluteToRelativeUrl(SAMPLE_MOCK_VIDEO);
  }
  return job.sourceUrl || null;
}

function isSeedancePendingStatus(status) {
  return ["submitting", "queued", "generating"].includes(String(status || ""));
}

function getSeedanceProgress(job) {
  if (job.status === "failed") return 100;
  if (job.status === "succeeded") return 100;
  if (job.status === "generating") return 72;
  if (job.status === "queued") return 34;
  if (job.status === "submitting") return 16;
  return 0;
}

function normalizeSeedanceError(error) {
  if (!error) return null;
  return {
    code: error.code || "provider_error",
    message: error.message || error.error || "Seedance request failed.",
    detail: error.detail || null,
  };
}

function createSeedanceJobWarningSet(job) {
  return Array.from(new Set((job.warnings || []).filter(Boolean)));
}

function serializeSeedanceJob(job) {
  const warnings = createSeedanceJobWarningSet(job);
  return {
    id: job.id,
    status: job.status,
    providerMode: job.providerMode,
    providerTaskId: job.providerTaskId,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    sourceFileName: job.sourceFileName,
    sourceMediaKind: job.sourceMediaKind,
    sourceMimeType: job.sourceMimeType,
    sourceBytes: job.sourceBytes,
    sourceDurationSeconds: job.sourceDurationSeconds,
    sourceUrl: job.sourceUrl || null,
    focus: job.focus || null,
    prompt: job.prompt || "",
    label: job.label || "",
    aspectRatio: job.aspectRatio || "9:16",
    durationSeconds: job.durationSeconds || 5,
    resolution: job.resolution || "720p",
    referenceExampleUrl: job.referenceExampleUrl || "",
    promptStyle: job.promptStyle || null,
    resultUrl: job.resultUrl || null,
    resultSourceUrl: job.resultSourceUrl || null,
    progress: getSeedanceProgress(job),
    retryCount: job.retryCount || 0,
    warnings,
    error: normalizeSeedanceError(job.error),
    downloadUrl: `/api/seedance/jobs/${job.id}/download?format=mp4`,
    canRetry: job.status === "failed",
    canPreview: Boolean(job.resultUrl),
  };
}

async function readRemoteToBuffer(url) {
  const remoteResponse = await fetch(url);
  if (!remoteResponse.ok) {
    throw new Error(`Unable to download Seedance result: ${remoteResponse.status}`);
  }
  return {
    buffer: Buffer.from(await remoteResponse.arrayBuffer()),
    mimeType: remoteResponse.headers.get("content-type") || "video/mp4",
  };
}

async function persistSeedanceResult(job, resultUrl) {
  if (!resultUrl) return job;

  const targetExtension = ".mp4";
  const targetPath = path.join(SEEDANCE_RESULT_DIR, `${job.id}-output${targetExtension}`);

  if (fs.existsSync(targetPath)) {
    job.resultStoragePath = targetPath;
    job.resultUrl = absoluteToRelativeUrl(targetPath);
    job.updatedAt = new Date().toISOString();
    upsertSeedanceJob(job);
    return job;
  }

  if (isHttpUrl(resultUrl)) {
    const { buffer } = await readRemoteToBuffer(resultUrl);
    fs.writeFileSync(targetPath, buffer);
  } else {
    const sourcePath = path.normalize(path.join(root, resultUrl.replace(/^\/+/, "")));
    if (!sourcePath.startsWith(root) || !fs.existsSync(sourcePath)) {
      return job;
    }
    fs.copyFileSync(sourcePath, targetPath);
  }

  job.resultStoragePath = targetPath;
  job.resultUrl = absoluteToRelativeUrl(targetPath);
  job.updatedAt = new Date().toISOString();
  upsertSeedanceJob(job);
  return job;
}

function mapSeedanceHttpError(error, fallbackCode = 502) {
  return {
    statusCode: error.statusCode || fallbackCode,
    payload: error.payload || {
      error: error.message || "Seedance request failed.",
      code: "provider_error",
    },
  };
}

async function submitSeedanceJob(job) {
  const referenceImageBase64 = readStoredReferenceDataUrl(job);
  const publicSourceVideoUrl = job.sourceMediaKind === "video" ? buildPublicAssetUrl(job.sourceUrl) : null;

  const result = await seedanceService.submitTask({
    label: job.label,
    focus: job.focus,
    prompt: job.prompt,
    aspectRatio: job.aspectRatio,
    durationSeconds: job.durationSeconds,
    resolution: job.resolution,
    sourceMediaKind: job.sourceMediaKind,
    referenceImageBase64,
    referenceExampleUrl: job.referenceExampleUrl,
    publicSourceVideoUrl,
  });

  job.providerMode = result.providerMode;
  job.providerTaskId = result.providerTaskId;
  job.providerStatus = result.providerStatus;
  job.status = result.status;
  job.providerInput = result.submittedInput || null;
  job.providerStartedAt = new Date().toISOString();
  job.resultSourceUrl = result.resultUrl || null;
  job.warnings = [...(job.warnings || []), ...(result.warnings || [])];
  job.error = null;
  job.updatedAt = new Date().toISOString();

  if (result.providerMode === "mock" && !job.mockResultUrl) {
    job.mockResultUrl = getMockResultUrl(job);
  }

  if (result.status === "succeeded" && result.resultUrl) {
    await persistSeedanceResult(job, result.resultUrl);
  }

  upsertSeedanceJob(job);
  return job;
}

async function syncSeedanceJob(job) {
  if (!job || !isSeedancePendingStatus(job.status) || !job.providerTaskId) {
    return job;
  }

  try {
    const result = await seedanceService.getTask({
      providerMode: job.providerMode,
      providerTaskId: job.providerTaskId,
      providerStartedAt: job.providerStartedAt,
      updatedAt: job.updatedAt,
      mockResultUrl: job.mockResultUrl,
      resultUrl: job.resultUrl,
    });

    job.providerStatus = result.providerStatus;
    job.status = result.status;
    job.updatedAt = new Date().toISOString();
    job.error = normalizeSeedanceError(result.error);
    if (result.resultUrl) {
      job.resultSourceUrl = result.resultUrl;
      await persistSeedanceResult(job, result.resultUrl);
    }
  } catch (error) {
    const normalized = mapSeedanceHttpError(error);
    job.status = "failed";
    job.error = {
      code: normalized.payload.code || "provider_error",
      message: normalized.payload.error || "Seedance polling failed.",
      detail: normalized.payload.detail || null,
    };
    job.updatedAt = new Date().toISOString();
  }

  upsertSeedanceJob(job);
  return job;
}

function validateSeedanceCreatePayload(body) {
  if (!body?.mediaBase64 || !body?.fileName) {
    throw createHttpError(400, {
      error: "上传动态媒体时必须提供文件内容和文件名。",
      code: "missing_media",
    });
  }

  const duration = Number(body.durationSeconds || 5);
  if (!Number.isFinite(duration) || duration <= 0 || duration > SEEDANCE_MAX_DURATION_SECONDS) {
    throw createHttpError(400, {
      error: `生成时长必须在 1-${SEEDANCE_MAX_DURATION_SECONDS} 秒之间。`,
      code: "invalid_duration",
    });
  }

  const sourceDurationSeconds = Number(body.sourceDurationSeconds || 0);
  if (sourceDurationSeconds > SEEDANCE_MAX_DURATION_SECONDS) {
    throw createHttpError(400, {
      error: `原始视频过长，请先截取到 ${SEEDANCE_MAX_DURATION_SECONDS} 秒以内再上传。`,
      code: "source_too_long",
    });
  }

  if (body.sourceMediaKind && body.sourceMediaKind !== "video") {
    throw createHttpError(400, {
      error: "动态任务当前仅支持视频文件。",
      code: "unsupported_dynamic_media",
    });
  }
}

async function createSeedanceJobHandler(request, response) {
  let body;
  try {
    body = await readJsonBody(request, SEEDANCE_MAX_BODY_BYTES);
  } catch (error) {
    sendJson(response, 400, { error: error.message });
    return;
  }

  try {
    validateSeedanceCreatePayload(body);
  } catch (error) {
    sendJson(response, error.statusCode || 400, error.payload || { error: error.message });
    return;
  }

  let sourceAsset;
  let referenceAsset;

  try {
    sourceAsset = writeDataUrlAsset({
      dataUrl: body.mediaBase64,
      fileName: body.fileName,
      directoryPath: SEEDANCE_UPLOAD_DIR,
      filePrefix: makeJobId("src"),
    });
  } catch (error) {
    sendJson(response, 400, { error: "动态媒体内容无法解析。", detail: error.message });
    return;
  }

  if (sourceAsset.bytes > SEEDANCE_MAX_UPLOAD_BYTES) {
    fs.unlinkSync(sourceAsset.filePath);
    sendJson(response, 413, {
      error: `文件太大，请压缩到 ${(SEEDANCE_MAX_UPLOAD_BYTES / 1024 / 1024).toFixed(0)}MB 以内再上传。`,
      code: "file_too_large",
    });
    return;
  }

  try {
    referenceAsset = writeDataUrlAsset({
      dataUrl: body.referenceImageBase64,
      fileName: `${body.fileName}-reference.jpg`,
      directoryPath: SEEDANCE_REFERENCE_DIR,
      filePrefix: makeJobId("ref"),
    });
  } catch (error) {
    fs.unlinkSync(sourceAsset.filePath);
    sendJson(response, 400, { error: "取景框参考图生成失败。", detail: error.message });
    return;
  }

  const now = new Date().toISOString();
  const job = {
    id: makeJobId("seedance"),
    status: "submitting",
    createdAt: now,
    updatedAt: now,
    sourceFileName: body.fileName,
    sourceMediaKind: body.sourceMediaKind || "video",
    sourceMimeType: sourceAsset.mimeType,
    sourceBytes: sourceAsset.bytes,
    sourceDurationSeconds: Number(body.sourceDurationSeconds || 0),
    sourceAssetPath: sourceAsset.filePath,
    sourceUrl: sourceAsset.relativeUrl,
    referenceAssetPath: referenceAsset.filePath,
    referenceMimeType: referenceAsset.mimeType,
    focus: body.focus || null,
    prompt: String(body.prompt || "").trim(),
    userPrompt: String(body.userPrompt || "").trim(),
    label: String(body.label || "").trim(),
    aspectRatio: body.aspectRatio || "9:16",
    durationSeconds: Number(body.durationSeconds || 5),
    resolution: body.resolution || "720p",
    referenceExampleUrl: String(body.referenceExampleUrl || "").trim(),
    promptStyle: body.promptStyle || null,
    providerMode: null,
    providerTaskId: null,
    providerStatus: null,
    providerStartedAt: null,
    resultUrl: null,
    resultSourceUrl: null,
    resultStoragePath: null,
    retryCount: 0,
    warnings: [],
    error: null,
    mockResultUrl: null,
  };

  upsertSeedanceJob(job);

  try {
    await submitSeedanceJob(job);
    sendJson(response, 200, { job: serializeSeedanceJob(job) });
  } catch (error) {
    const normalized = mapSeedanceHttpError(error);
    job.status = "failed";
    job.error = {
      code: normalized.payload.code || "provider_error",
      message: normalized.payload.error || "Seedance 提交失败。",
      detail: normalized.payload.detail || null,
    };
    job.updatedAt = new Date().toISOString();
    upsertSeedanceJob(job);
    sendJson(response, 200, { job: serializeSeedanceJob(job) });
  }
}

async function getSeedanceJobHandler(request, response, jobId) {
  const job = getSeedanceJob(jobId);
  if (!job) {
    sendJson(response, 404, { error: "未找到对应的 Seedance 任务。" });
    return;
  }

  await syncSeedanceJob(job);
  sendJson(response, 200, { job: serializeSeedanceJob(job) });
}

async function retrySeedanceJobHandler(request, response, jobId) {
  const job = getSeedanceJob(jobId);
  if (!job) {
    sendJson(response, 404, { error: "未找到可重试的 Seedance 任务。" });
    return;
  }

  if (!job.sourceAssetPath || !fs.existsSync(job.sourceAssetPath) || !job.referenceAssetPath || !fs.existsSync(job.referenceAssetPath)) {
    sendJson(response, 409, { error: "原始素材或参考图已丢失，无法重试。" });
    return;
  }

  const staleResultFiles = [
    path.join(SEEDANCE_RESULT_DIR, `${job.id}-output.mp4`),
  ];
  staleResultFiles.forEach((filePath) => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });

  job.status = "submitting";
  job.error = null;
  job.resultUrl = null;
  job.resultSourceUrl = null;
  job.resultStoragePath = null;
  job.providerTaskId = null;
  job.providerStatus = null;
  job.providerStartedAt = null;
  job.retryCount = Number(job.retryCount || 0) + 1;
  job.updatedAt = new Date().toISOString();
  upsertSeedanceJob(job);

  try {
    await submitSeedanceJob(job);
  } catch (error) {
    const normalized = mapSeedanceHttpError(error);
    job.status = "failed";
    job.error = {
      code: normalized.payload.code || "provider_error",
      message: normalized.payload.error || "Seedance 重试失败。",
      detail: normalized.payload.detail || null,
    };
    job.updatedAt = new Date().toISOString();
    upsertSeedanceJob(job);
  }

  sendJson(response, 200, { job: serializeSeedanceJob(job) });
}

function streamLocalFile(response, filePath, downloadName) {
  const extension = path.extname(filePath).toLowerCase();
  response.writeHead(200, {
    "Content-Type": mimeTypes[extension] || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${encodeURIComponent(downloadName)}"`,
  });
  fs.createReadStream(filePath).pipe(response);
}

async function downloadSeedanceJobHandler(request, response, jobId, url) {
  const job = getSeedanceJob(jobId);
  if (!job) {
    sendJson(response, 404, { error: "未找到对应的下载任务。" });
    return;
  }

  await syncSeedanceJob(job);
  if (job.status !== "succeeded") {
    sendJson(response, 409, { error: "任务尚未完成，暂时不能下载。" });
    return;
  }

  const format = String(url.searchParams.get("format") || "mp4").toLowerCase();

  try {
    if (format !== "mp4") {
      sendJson(response, 400, { error: "当前只支持下载最终视频文件。" });
      return;
    }

    if (!job.resultStoragePath || !fs.existsSync(job.resultStoragePath)) {
      if (job.resultSourceUrl) {
        await persistSeedanceResult(job, job.resultSourceUrl);
      }
    }

    if (job.resultStoragePath && fs.existsSync(job.resultStoragePath)) {
      streamLocalFile(response, job.resultStoragePath, `${job.id}.mp4`);
      return;
    }

    sendJson(response, 409, { error: "最终视频还没有保存完成，请稍后再试。" });
  } catch (error) {
    sendJson(response, 503, { error: error.message });
  }
}

function readJsonBody(request, maxBytes = 11 * 1024 * 1024) {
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

function normalizeMeta(meta = {}) {
  const compact = (value, fallback, maxLength) =>
    String(value || fallback)
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, maxLength);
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

function dataUrlToMimeType(dataUrl) {
  const match = String(dataUrl).match(/^data:([^;]+);base64,/);
  return match?.[1] || "image/png";
}

function isDataImageUrl(value) {
  return Boolean(value) && String(value).startsWith("data:image/");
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

function ensureDashScopeKey(requestId, sourceLabel) {
  if (!process.env.DASHSCOPE_API_KEY) {
    throw createHttpError(503, {
      error: "Missing DASHSCOPE_API_KEY. Set it before starting the server.",
      requestId,
      source: sourceLabel,
    });
  }
}

function buildStampStylePrompt(style) {
  return [
    "Repaint only the cropped image content as a stylized illustration while preserving the exact crop framing, subject placement, scale, pose, and camera perspective.",
    style ||
      "Use refined painterly stylization with clean shapes, controlled texture, soft natural light, and elegant color simplification.",
    "Keep the crop aspect ratio and camera framing consistent with the input.",
    "Do not zoom in, zoom out, recrop, shift the subject, extend the scene, or redesign the layout.",
    "Make it clearly stylized and hand-drawn rather than realistic photography.",
    "Do not add text, numbers, logo, watermark, border, frame, external layout, paper margin, mat, inset picture, checkerboard area, or decorative empty space.",
    "Return only the repainted image content for the selected crop area, filling the whole output edge to edge.",
  ].join(" ");
}

function normalizeWanOutputSize(outputSize) {
  const match = String(outputSize || "").match(/^(\d+)\*(\d+)$/);
  const rawWidth = match ? Number(match[1]) : 1024;
  const rawHeight = match ? Number(match[2]) : 1024;
  const safeWidth = Math.max(1, Math.round(rawWidth || 1));
  const safeHeight = Math.max(1, Math.round(rawHeight || 1));
  const minEdge = 512;
  const maxEdge = 2048;
  const step = 16;
  const targetArea = 1024 * 1024;
  const ratio = Math.min(4, Math.max(0.25, safeWidth / safeHeight));
  const snap = (value) => Math.round(value / step) * step;
  let width = Math.sqrt(targetArea * ratio);
  let height = width / ratio;
  const scale = Math.min(maxEdge / width, maxEdge / height, 1);

  width = Math.min(maxEdge, Math.max(minEdge, snap(width * scale)));
  height = Math.min(maxEdge, Math.max(minEdge, snap(height * scale)));

  return `${width}*${height}`;
}

async function requestWanStylizedImage({ imageBase64, style, prompt, requestId, outputSize = "" }) {
  ensureDashScopeKey(requestId, "local");

  if (!isDataImageUrl(imageBase64)) {
    throw createHttpError(400, { error: "imageBase64 must be a data:image URL.", requestId });
  }

  const finalPrompt = [
    "This is a local crop repaint task.",
    "Only redraw the provided cropped content itself as a full-bleed style transfer.",
    "Fill the entire output image edge to edge with the repainted scene.",
    "Do not add an external layout, border, text, typography, logo, white canvas, mat, inset picture, checkerboard area, or margin.",
    String(prompt || "").trim() || buildStampStylePrompt(style),
  ]
    .filter(Boolean)
    .join(" ");
  const safeOutputSize = outputSize ? normalizeWanOutputSize(outputSize) : "";
  let lastError = null;
  const failures = [];

  for (const model of WAN_IMAGE_MODELS) {
    const startedAt = Date.now();

    try {
      const wanResponse = await fetch(WAN_IMAGE_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.DASHSCOPE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          input: {
            messages: [
              {
                role: "user",
                content: [
                  { image: imageBase64 },
                  { text: finalPrompt },
                ],
              },
            ],
          },
          parameters: {
            ...(safeOutputSize ? { size: safeOutputSize } : {}),
            n: 1,
          },
        }),
      });

      const result = await wanResponse.json();
      const latencyMs = Date.now() - startedAt;

      if (!wanResponse.ok) {
        console.warn(`[WanImage] ${requestId} failed ${wanResponse.status} model=${model} latency=${latencyMs}ms`);
        failures.push({
          model,
          statusCode: wanResponse.status,
          message: result?.message || result?.error?.message || "Wan image generation failed.",
          latencyMs,
        });
        lastError = createHttpError(wanResponse.status, {
          error: `图片模型 ${model} 调用失败：${result?.message || result?.error?.message || "Wan image generation failed."}`,
          detail: result,
          requestId,
          source: "wan-error",
          model,
          latencyMs,
          triedModels: WAN_IMAGE_MODELS,
          failures,
        });
        continue;
      }

      const imageUrl = extractWanImageUrl(result);
      if (!imageUrl) {
        console.warn(`[WanImage] ${requestId} missing image url model=${model} latency=${latencyMs}ms`);
        failures.push({
          model,
          statusCode: 502,
          message: "Image generation did not return an image URL.",
          latencyMs,
        });
        lastError = createHttpError(502, {
          error: `图片模型 ${model} 未返回图片地址。`,
          detail: result,
          requestId,
          source: "wan-no-image",
          model,
          latencyMs,
          triedModels: WAN_IMAGE_MODELS,
          failures,
        });
        continue;
      }

      const imageDataUrl = await downloadImageAsDataUrl(imageUrl);
      console.log(`[WanImage] ${requestId} ok model=${model} latency=${latencyMs}ms`);
      return {
        imageBase64: imageDataUrl,
        imageUrl,
        mimeType: dataUrlToMimeType(imageDataUrl),
        requestId,
        source: "wan-image",
        model,
        latencyMs,
        triedModels: WAN_IMAGE_MODELS,
      };
    } catch (error) {
      const latencyMs = Date.now() - startedAt;

      if (error?.payload) {
        lastError = error;
        continue;
      }

      console.warn(`[WanImage] ${requestId} network-error model=${model} latency=${latencyMs}ms`);
      failures.push({
        model,
        statusCode: 502,
        message: error.message || "Unable to generate styled image.",
        latencyMs,
      });
      lastError = createHttpError(502, {
        error: `图片模型 ${model} 网络请求失败：${error.message || "Unable to generate styled image."}`,
        requestId,
        source: "wan-network-error",
        model,
        latencyMs,
        triedModels: WAN_IMAGE_MODELS,
        failures,
      });
    }
  }

  throw (
    lastError ||
    createHttpError(502, {
      error: `所有图片模型都失败了：${failures.map((item) => `${item.model}(${item.statusCode || "?"}: ${item.message})`).join(" | ") || "未返回具体错误"}`,
      requestId,
      source: "wan-all-models-failed",
      triedModels: WAN_IMAGE_MODELS,
      failures,
    })
  );
}

async function requestDashScopeMeta({ imageBase64, requestId }) {
  ensureDashScopeKey(requestId, "local");

  if (!isDataImageUrl(imageBase64)) {
    throw createHttpError(400, { error: "imageBase64 must be a data:image URL.", requestId });
  }

  const startedAt = Date.now();
  const prompt = [
    "You are helping a mobile app turn a selected photo area into a travel stamp.",
    "Look at the image and return ONLY valid JSON with these keys:",
    "location: 2-3 English words suitable for a stamp,",
    "theme: 2-3 English words describing the mood,",
    "date: YYYY.MM,",
    "note: one short Chinese sentence for the UI.",
    "palette: an object with primary, secondary, paper, accent as #RRGGBB colors inspired by the image,",
    "intensity: a number from 0.15 to 0.65 for how strong the visual tint should be,",
    "postmark: 1-2 short English words for the circular postmark.",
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
        model: DASH_SCOPE_MODEL,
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
      console.warn(
        `[DashScope] ${requestId} failed ${dashscopeResponse.status} model=${DASH_SCOPE_MODEL} latency=${latencyMs}ms`,
      );
      throw createHttpError(dashscopeResponse.status, {
        error: result?.message || result?.error?.message || "DashScope request failed.",
        detail: result,
        requestId,
        source: "dashscope-error",
        model: DASH_SCOPE_MODEL,
        latencyMs,
      });
    }

    const content = result?.choices?.[0]?.message?.content || "";
    const parsed = extractJson(content);

    if (!parsed) {
      console.warn(`[DashScope] ${requestId} returned non-json model=${DASH_SCOPE_MODEL} latency=${latencyMs}ms`);
      throw createHttpError(502, {
        error: "DashScope did not return JSON metadata.",
        raw: content,
        requestId,
        source: "dashscope-non-json",
        model: DASH_SCOPE_MODEL,
        latencyMs,
      });
    }

    console.log(`[DashScope] ${requestId} ok model=${DASH_SCOPE_MODEL} latency=${latencyMs}ms`);
    return {
      ...normalizeMeta(parsed),
      requestId,
      source: "dashscope",
      model: DASH_SCOPE_MODEL,
      latencyMs,
    };
  } catch (error) {
    if (error?.payload) throw error;

    const latencyMs = Date.now() - startedAt;
    console.warn(`[DashScope] ${requestId} network-error model=${DASH_SCOPE_MODEL} latency=${latencyMs}ms`);
    throw createHttpError(502, {
      error: error.message || "Unable to reach DashScope.",
      requestId,
      source: "dashscope-network-error",
      model: DASH_SCOPE_MODEL,
      latencyMs,
    });
  }
}

async function generateStampImage(request, response) {
  const requestId = `img_${Date.now().toString(36)}`;

  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    sendJson(response, 400, { error: error.message, requestId });
    return;
  }

  try {
    const result = await requestWanStylizedImage({
      imageBase64: body.imageBase64,
      style: body.style,
      prompt: body.prompt,
      outputSize: body.outputSize,
      requestId,
    });
    sendJson(response, 200, result);
  } catch (error) {
    sendJson(response, error.statusCode || 502, error.payload || { error: error.message, requestId });
  }
}

async function analyzeStamp(request, response) {
  const requestId = `call_${Date.now().toString(36)}`;

  let body;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    sendJson(response, 400, { error: error.message, requestId });
    return;
  }

  try {
    const result = await requestDashScopeMeta({ imageBase64: body.imageBase64, requestId });
    sendJson(response, 200, result);
  } catch (error) {
    sendJson(response, error.statusCode || 502, error.payload || { error: error.message, requestId });
  }
}

function serveStatic(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  const cleanPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const filePath = path.normalize(path.join(root, cleanPath));

  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
    });
    response.end(data);
  });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  const seedanceJobMatch = url.pathname.match(/^\/api\/seedance\/jobs\/([^/]+)$/);
  const seedanceRetryMatch = url.pathname.match(/^\/api\/seedance\/jobs\/([^/]+)\/retry$/);
  const seedanceDownloadMatch = url.pathname.match(/^\/api\/seedance\/jobs\/([^/]+)\/download$/);

  if (request.method === "POST" && url.pathname === "/api/analyze-stamp") {
    analyzeStamp(request, response);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/generate-stamp-image") {
    generateStampImage(request, response);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/seedance/jobs") {
    createSeedanceJobHandler(request, response);
    return;
  }

  if (request.method === "GET" && seedanceJobMatch) {
    getSeedanceJobHandler(request, response, decodeURIComponent(seedanceJobMatch[1]));
    return;
  }

  if (request.method === "POST" && seedanceRetryMatch) {
    retrySeedanceJobHandler(request, response, decodeURIComponent(seedanceRetryMatch[1]));
    return;
  }

  if (request.method === "GET" && seedanceDownloadMatch) {
    downloadSeedanceJobHandler(request, response, decodeURIComponent(seedanceDownloadMatch[1]), url);
    return;
  }


  if (request.method === "GET") {
    serveStatic(request, response);
    return;
  }

  response.writeHead(405);
  response.end("Method not allowed");
});

server.listen(port, () => {
  console.log(`StampVlog demo is running at http://localhost:${port}`);
});
