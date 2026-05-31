const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");
const ffmpegPath = require("ffmpeg-static");
const ffprobeStatic = require("ffprobe-static");

const MAX_UPLOAD_BYTES = 35 * 1024 * 1024;
const MIN_SEGMENT_SECONDS = 4;
const MAX_SEGMENT_SECONDS = 8;
const MAX_DIMENSION = 1024;
const TARGET_FPS = 24;

const ACCEPTED_MIME_TYPES = new Map([
  ["video/mp4", "mp4"],
  ["video/quicktime", "mov"],
  ["video/webm", "webm"],
  ["image/gif", "gif"],
]);

async function runBinary(binaryPath, args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(binaryPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    let stdout = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      const error = new Error(`${label} failed with exit code ${code}.`);
      error.detail = stderr || stdout;
      reject(error);
    });
  });
}

async function probeMedia(filePath) {
  const { stdout } = await runBinary(
    ffprobeStatic.path,
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_streams",
      "-show_format",
      filePath,
    ],
    "ffprobe",
  );
  const parsed = JSON.parse(stdout || "{}");
  const videoStream = (parsed.streams || []).find((stream) => stream.codec_type === "video") || {};
  const audioStream = (parsed.streams || []).find((stream) => stream.codec_type === "audio") || null;
  return {
    width: Number(videoStream.width || 0),
    height: Number(videoStream.height || 0),
    duration: Number(parsed.format?.duration || 0),
    formatName: parsed.format?.format_name || "",
    hasAudio: Boolean(audioStream),
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeCrop(crop = {}) {
  const x = clamp(Number(crop.x ?? 0), 0, 1);
  const y = clamp(Number(crop.y ?? 0), 0, 1);
  const width = clamp(Number(crop.width ?? 1), 0.05, 1);
  const height = clamp(Number(crop.height ?? 1), 0.05, 1);
  return {
    x,
    y,
    width: Math.min(width, 1 - x),
    height: Math.min(height, 1 - y),
  };
}

function normalizeSegment(segment = {}, durationSeconds) {
  const safeDuration = Math.max(durationSeconds || 0, 0);
  const start = clamp(Number(segment.start ?? 0), 0, safeDuration || 0);
  const endCandidate = Number(segment.end ?? safeDuration ?? MAX_SEGMENT_SECONDS);
  const end = clamp(endCandidate, start, safeDuration || MAX_SEGMENT_SECONDS);
  const selectedDuration = Math.max(0.1, end - start);
  if (selectedDuration < MIN_SEGMENT_SECONDS) {
    throw new Error(`截取时长需在 ${MIN_SEGMENT_SECONDS} 到 ${MAX_SEGMENT_SECONDS} 秒之间。`);
  }
  if (selectedDuration > MAX_SEGMENT_SECONDS) {
    throw new Error(`截取时长需在 ${MIN_SEGMENT_SECONDS} 到 ${MAX_SEGMENT_SECONDS} 秒之间。`);
  }
  return {
    start,
    end,
    duration: selectedDuration,
  };
}

function makeEven(value) {
  const floored = Math.max(2, Math.floor(value));
  return floored % 2 === 0 ? floored : Math.max(2, floored - 1);
}

function buildPublicUrl(baseUrl, relativePath) {
  return `${baseUrl}/${relativePath.replaceAll("\\", "/")}`;
}

function createNormalizedEdit(edit, originalProbe) {
  if (!originalProbe.width || !originalProbe.height) {
    throw new Error("无法识别视频尺寸，暂不支持该素材。");
  }

  const crop = normalizeCrop(edit.crop);
  const segment = normalizeSegment(edit.segment, originalProbe.duration || 0);

  const cropWidth = makeEven(originalProbe.width * crop.width);
  const cropHeight = makeEven(originalProbe.height * crop.height);
  const cropX = clamp(Math.floor(originalProbe.width * crop.x), 0, Math.max(0, originalProbe.width - cropWidth));
  const cropY = clamp(Math.floor(originalProbe.height * crop.y), 0, Math.max(0, originalProbe.height - cropHeight));

  return {
    ratio: edit.ratio || "9:16",
    crop,
    cropPixels: {
      x: cropX,
      y: cropY,
      width: cropWidth,
      height: cropHeight,
    },
    segment,
    prompt: String(edit.prompt || "").trim(),
    styleId: String(edit.styleId || "").trim(),
    promptPackage: edit.promptPackage || null,
    analysisMeta: edit.analysisMeta || null,
    customLabel: String(edit.customLabel || "").trim(),
    quality: edit.quality || "720p",
    output: edit.output || null,
    businessLabel: String(edit.businessLabel || edit.tag || "").trim(),
  };
}

async function createRegionInputVideo({
  taskId,
  filePath,
  normalizedEdit,
  storageRoot,
  baseUrl,
}) {
  const regionInputDir = path.join(storageRoot, "media", "region-inputs");
  const relativePath = path.join("media", "region-inputs", `${taskId}.mp4`);
  const localPath = path.join(regionInputDir, `${taskId}.mp4`);
  await fs.mkdir(regionInputDir, { recursive: true });

  const vf = [
    `crop=${normalizedEdit.cropPixels.width}:${normalizedEdit.cropPixels.height}:${normalizedEdit.cropPixels.x}:${normalizedEdit.cropPixels.y}`,
    `scale='if(gt(iw,ih),min(${MAX_DIMENSION},iw),-2)':'if(gt(iw,ih),-2,min(${MAX_DIMENSION},ih))'`,
    `fps=${TARGET_FPS}`,
  ].join(",");

  await runBinary(
    ffmpegPath,
    [
      "-y",
      "-ss",
      normalizedEdit.segment.start.toFixed(3),
      "-t",
      normalizedEdit.segment.duration.toFixed(3),
      "-i",
      filePath,
      "-vf",
      vf,
      "-an",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      localPath,
    ],
    "ffmpeg region input",
  );

  const probe = await probeMedia(localPath);
  const stat = await fs.stat(localPath);

  return {
    mimeType: "video/mp4",
    sizeBytes: stat.size,
    width: probe.width,
    height: probe.height,
    duration: probe.duration,
    publicUrl: buildPublicUrl(baseUrl, relativePath),
    localPath,
    relativePath,
  };
}

async function createRegionReferenceFrame({
  taskId,
  regionInputPath,
  storageRoot,
  baseUrl,
}) {
  const outputDir = path.join(storageRoot, "media", "region-frames");
  const relativePath = path.join("media", "region-frames", `${taskId}.png`);
  const localPath = path.join(outputDir, `${taskId}.png`);
  await fs.mkdir(outputDir, { recursive: true });

  await runBinary(
    ffmpegPath,
    [
      "-y",
      "-i",
      regionInputPath,
      "-frames:v",
      "1",
      "-update",
      "1",
      localPath,
    ],
    "ffmpeg region reference frame",
  );

  const stat = await fs.stat(localPath);

  return {
    mimeType: "image/png",
    sizeBytes: stat.size,
    publicUrl: buildPublicUrl(baseUrl, relativePath),
    localPath,
    relativePath,
  };
}

async function processRegionStampUpload({
  taskId,
  filePath,
  fileName,
  mimeType,
  edit,
  storageRoot,
  baseUrl,
}) {
  const extension = ACCEPTED_MIME_TYPES.get(mimeType);
  if (!extension) {
    throw new Error("仅支持 mp4、mov、webm、gif 格式。");
  }

  const stat = await fs.stat(filePath);
  if (stat.size > MAX_UPLOAD_BYTES) {
    throw new Error(`文件过大，单文件请控制在 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB 内。`);
  }

  const originalProbe = await probeMedia(filePath);
  const normalizedEdit = createNormalizedEdit(edit, originalProbe);
  const regionInput = await createRegionInputVideo({
    taskId,
    filePath,
    normalizedEdit,
    storageRoot,
    baseUrl,
  });
  const regionReferenceImage = await createRegionReferenceFrame({
    taskId,
    regionInputPath: regionInput.localPath,
    storageRoot,
    baseUrl,
  });

  return {
    original: {
      fileName,
      mimeType,
      sizeBytes: stat.size,
      width: originalProbe.width,
      height: originalProbe.height,
      duration: originalProbe.duration,
      hasAudio: originalProbe.hasAudio,
      publicUrl: buildPublicUrl(baseUrl, path.join("media", "uploads", path.basename(filePath))),
      localPath: filePath,
    },
    regionInput,
    regionReferenceImage,
    composition: {
      start: normalizedEdit.segment.start,
      end: normalizedEdit.segment.end,
      duration: normalizedEdit.segment.duration,
      x: normalizedEdit.cropPixels.x,
      y: normalizedEdit.cropPixels.y,
      width: normalizedEdit.cropPixels.width,
      height: normalizedEdit.cropPixels.height,
      keepAudio: originalProbe.hasAudio,
    },
    edit: normalizedEdit,
  };
}

async function processUpload(options) {
  const result = await processRegionStampUpload(options);
  return {
    original: result.original,
    processed: result.regionInput,
    edit: result.edit,
  };
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function materializeRegionStampVideoResult({
  taskId,
  providerResult,
  storageRoot,
  baseUrl,
}) {
  if (!providerResult?.videoUrl && !providerResult?.localPath) {
    throw new Error("Seedance 未返回可用的视频片段。");
  }

  const regionOutputDir = path.join(storageRoot, "media", "region-results");
  const relativePath = path.join("media", "region-results", `${taskId}.mp4`);
  const localPath = path.join(regionOutputDir, `${taskId}.mp4`);
  await fs.mkdir(regionOutputDir, { recursive: true });

  if (providerResult.localPath && await fileExists(providerResult.localPath)) {
    if (path.resolve(providerResult.localPath) !== path.resolve(localPath)) {
      await fs.copyFile(providerResult.localPath, localPath);
    }
  } else {
    const response = await fetch(providerResult.videoUrl);
    if (!response.ok) {
      throw new Error(`下载 Seedance 结果片段失败: ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.writeFile(localPath, buffer);
  }

  const probe = await probeMedia(localPath);
  const stat = await fs.stat(localPath);

  return {
    mimeType: providerResult.mimeType || "video/mp4",
    sizeBytes: stat.size,
    width: probe.width,
    height: probe.height,
    duration: probe.duration,
    publicUrl: buildPublicUrl(baseUrl, relativePath),
    localPath,
    relativePath,
    sourceUrl: providerResult.videoUrl || "",
  };
}

async function composeRegionStampVideo({
  taskId,
  originalVideoPath,
  regionVideoPath,
  edit,
  storageRoot,
  baseUrl,
}) {
  if (!edit?.cropPixels || !edit?.segment) {
    throw new Error("缺少局部视频合成所需的 cropPixels 或 segment。");
  }

  const outputDir = path.join(storageRoot, "media", "results");
  const relativePath = path.join("media", "results", `${taskId}.mp4`);
  const localPath = path.join(outputDir, `${taskId}.mp4`);
  await fs.mkdir(outputDir, { recursive: true });

  const start = Number(edit.segment.start || 0);
  const end = Number(edit.segment.end || start);
  const duration = Math.max(0.1, Number(edit.segment.duration || end - start || 0.1));
  const { x, y, width, height } = edit.cropPixels;

  const filterGraph = [
    `[1:v]trim=duration=${duration.toFixed(3)},setpts=PTS-STARTPTS+${start.toFixed(3)}/TB,scale=${width}:${height}[region]`,
    `[0:v][region]overlay=${x}:${y}:eof_action=pass:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'[v]`,
  ].join(";");

  await runBinary(
    ffmpegPath,
    [
      "-y",
      "-i",
      originalVideoPath,
      "-i",
      regionVideoPath,
      "-filter_complex",
      filterGraph,
      "-map",
      "[v]",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-c:a",
      "copy",
      "-movflags",
      "+faststart",
      localPath,
    ],
    "ffmpeg region compose",
  );

  const probe = await probeMedia(localPath);
  const stat = await fs.stat(localPath);

  return {
    mimeType: "video/mp4",
    sizeBytes: stat.size,
    width: probe.width,
    height: probe.height,
    duration: probe.duration,
    publicUrl: buildPublicUrl(baseUrl, relativePath),
    localPath,
    relativePath,
  };
}

async function exportGif({ taskId, inputVideoPath, storageRoot, baseUrl }) {
  const outputRelativePath = path.join("media", "exports", `${taskId}.gif`);
  const outputPath = path.join(storageRoot, "media", "exports", `${taskId}.gif`);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  await runBinary(
    ffmpegPath,
    [
      "-y",
      "-i",
      inputVideoPath,
      "-vf",
      "fps=12,scale=480:-2:flags=lanczos",
      "-loop",
      "0",
      outputPath,
    ],
    "ffmpeg gif export",
  );

  return {
    mimeType: "image/gif",
    publicUrl: buildPublicUrl(baseUrl, outputRelativePath),
    localPath: outputPath,
    relativePath: outputRelativePath,
  };
}

module.exports = {
  ACCEPTED_MIME_TYPES,
  MAX_SEGMENT_SECONDS,
  MAX_UPLOAD_BYTES,
  composeRegionStampVideo,
  exportGif,
  materializeRegionStampVideoResult,
  processRegionStampUpload,
  processUpload,
  probeMedia,
};
