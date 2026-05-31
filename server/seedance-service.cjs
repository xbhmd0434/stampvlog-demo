const fs = require("node:fs/promises");
const path = require("node:path");

const OUTCOME_MESSAGES = {
  failed: "Seedance 生成失败，请稍后重试。",
  timeout: "Seedance 生成超时，请重试。",
  review_failed: "Seedance 审核未通过，请调整素材或提示词。",
  quota_exceeded: "Seedance 额度不足，请稍后重试。",
  invalid_request: "Seedance 请求参数无效，请检查提示词与素材。",
};

function createProviderConfig(edit = {}, processedMedia = {}, promptPackage = null) {
  return {
    provider: process.env.SEEDANCE_PROVIDER || "seedance",
    model: process.env.SEEDANCE_MODEL || "seedance-v1-pro",
    aspectRatio: edit.ratio || "9:16",
    durationSeconds: Number(edit.segment?.duration || 0),
    quality: edit.quality || "720p",
    prompt: promptPackage?.finalPrompt || String(edit.prompt || "").trim(),
    promptPackage,
    inputVideoUrl: processedMedia.publicUrl || "",
    inputVideoMimeType: processedMedia.mimeType || "video/mp4",
  };
}

function createRegionProviderConfig(edit = {}, regionInput = {}, promptPackage = null, regionReferenceImage = null) {
  return {
    provider: process.env.SEEDANCE_PROVIDER || "seedance",
    model: process.env.SEEDANCE_REGION_MODEL || process.env.SEEDANCE_MODEL || "seedance-2.0-video",
    aspectRatio: edit.ratio || "9:16",
    durationSeconds: Number(edit.segment?.duration || 0),
    quality: edit.quality || "720p",
    prompt: promptPackage?.finalPrompt || String(edit.prompt || "").trim(),
    promptPackage,
    inputVideoUrl: regionInput.publicUrl || "",
    inputVideoMimeType: regionInput.mimeType || "video/mp4",
    inputImageUrl: regionReferenceImage?.publicUrl || "",
    inputImageMimeType: regionReferenceImage?.mimeType || "image/png",
    crop: edit.crop || null,
    cropPixels: edit.cropPixels || null,
    timeoutMs: Number(process.env.SEEDANCE_REGION_TIMEOUT_MS || 180000),
    maxPolls: Number(process.env.SEEDANCE_REGION_MAX_POLLS || 30),
  };
}

function mapOutcomeCode(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "failed";
  if (["failed", "error"].includes(raw)) return "failed";
  if (["timeout", "timed_out"].includes(raw)) return "timeout";
  if (["review_failed", "rejected", "audit_rejected", "content_rejected"].includes(raw)) return "review_failed";
  if (["quota_exceeded", "quota", "limit", "insufficient_quota"].includes(raw)) return "quota_exceeded";
  if (["invalid_request", "bad_request", "parameter_error"].includes(raw)) return "invalid_request";
  return raw;
}

function resolveMockOutcome(edit = {}, promptPackage = null) {
  const forced = String(process.env.SEEDANCE_FORCE_OUTCOME || "").trim().toLowerCase();
  if (forced) {
    return mapOutcomeCode(forced);
  }

  const prompt = `${String(edit.prompt || "").toLowerCase()} ${String(promptPackage?.finalPrompt || "").toLowerCase()}`;
  if (/\[(quota|limit)\]/.test(prompt)) return "quota_exceeded";
  if (/\[(review|audit|policy)\]/.test(prompt)) return "review_failed";
  if (/\[(timeout|slow)\]/.test(prompt)) return "timeout";
  if (/\[(invalid|param)\]/.test(prompt)) return "invalid_request";
  if (/\[(fail|error)\]/.test(prompt)) return "failed";
  return "succeeded";
}

function mapErrorCode(message) {
  const normalized = String(message || "");
  if (/quota|limit|insufficient|额度不足/i.test(normalized)) return "quota_exceeded";
  if (/review|audit|policy|审核/i.test(normalized)) return "review_failed";
  if (/timeout|timed out|超时/i.test(normalized)) return "timeout";
  if (/invalid|bad request|parameter|参数/i.test(normalized)) return "invalid_request";
  return "failed";
}

function createNormalizedError(error) {
  const fallbackMessage = String(error?.message || error || "Seedance 任务失败。");
  const code = mapErrorCode(fallbackMessage);
  return {
    code,
    message: code === "invalid_request" ? fallbackMessage : (OUTCOME_MESSAGES[code] || fallbackMessage),
    rawMessage: fallbackMessage,
  };
}

function mapProviderStatus(status) {
  const normalized = String(status || "").trim().toLowerCase();
  if (["queued", "submitted"].includes(normalized)) {
    return {
      status: "queued",
      progress: 18,
      message: "任务已提交，等待 Seedance 排队。",
    };
  }
  if (["processing", "running", "pending"].includes(normalized)) {
    return {
      status: "processing",
      progress: 68,
      message: "Seedance 正在准备视频语义与镜头信息。",
    };
  }
  if (["generating", "rendering"].includes(normalized)) {
    return {
      status: "generating",
      progress: 88,
      message: "Seedance 正在生成结果视频。",
    };
  }
  if (["succeeded", "completed", "done"].includes(normalized)) {
    return {
      status: "succeeded",
      progress: 100,
      message: "视频已生成，可预览和下载。",
    };
  }
  if (normalized) {
    return {
      status: mapOutcomeCode(normalized),
      progress: 100,
      message: OUTCOME_MESSAGES[mapOutcomeCode(normalized)] || "Seedance 任务失败。",
    };
  }
  return {
    status: "failed",
    progress: 100,
    message: OUTCOME_MESSAGES.failed,
  };
}

function buildPollPath(template, providerTaskId) {
  return String(template || "/v1/tasks/{taskId}").replace("{taskId}", encodeURIComponent(providerTaskId));
}

function extractOutputVideo(payload = {}) {
  return (
    payload.output?.video_url ||
    payload.output?.url ||
    payload.output?.video?.url ||
    payload.result?.video_url ||
    payload.result?.url ||
    payload.result?.video?.url ||
    payload.video_url ||
    payload.url ||
    null
  );
}

async function fileToDataUrl(filePath, mimeType = "application/octet-stream") {
  const buffer = await fs.readFile(filePath);
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

class MockSeedanceProvider {
  constructor({ storageRoot, baseUrl }) {
    this.storageRoot = storageRoot;
    this.baseUrl = baseUrl;
    this.mode = "mock";
    this.name = "mock-seedance";
  }

  async submitTask({ taskId, processedMedia, edit, promptPackage }) {
    return {
      providerTaskId: `seed_${taskId}`,
      providerMode: this.mode,
      providerName: this.name,
      config: createProviderConfig(edit, processedMedia, promptPackage),
      status: "queued",
      submittedAt: new Date().toISOString(),
      pollCount: 0,
      outcome: resolveMockOutcome(edit, promptPackage),
      warnings: [],
      resultProvenance: "mock:seedance",
    };
  }

  async submitRegionStampTask({ taskId, regionInput, regionReferenceImage, edit, promptPackage }) {
    const config = createRegionProviderConfig(edit, regionInput, promptPackage, regionReferenceImage);
    return {
      providerTaskId: `seed2_${taskId}`,
      providerMode: this.mode,
      providerName: this.name,
      providerModel: config.model,
      config,
      requestSummary: {
        inputType: config.inputImageUrl ? "region-image" : "region-video",
        outputType: "region-video",
        model: config.model,
        durationSeconds: config.durationSeconds,
        inputVideoUrl: config.inputVideoUrl,
        inputImageUrl: config.inputImageUrl,
        cropPixels: config.cropPixels,
        timeoutMs: config.timeoutMs,
        maxPolls: config.maxPolls,
      },
      status: "queued",
      submittedAt: new Date().toISOString(),
      pollCount: 0,
      outcome: resolveMockOutcome(edit, promptPackage),
      warnings: [],
      resultProvenance: "mock:seedance2-region",
    };
  }

  async pollTask(task) {
    const pollCount = Number(task.seedance?.pollCount || 0) + 1;
    const outcome = task.seedance?.outcome || "succeeded";
    if (pollCount === 1) {
      return {
        providerMode: this.mode,
        providerName: this.name,
        status: "processing",
        pollCount,
        progress: 68,
        message: "Seedance 正在准备视频语义与镜头信息。",
        warnings: task.warnings || [],
      };
    }

    if (pollCount === 2) {
      if (outcome !== "succeeded") {
        return {
          providerMode: this.mode,
          providerName: this.name,
          status: outcome,
          pollCount,
          progress: 100,
          message: OUTCOME_MESSAGES[outcome] || "Seedance 任务失败。",
          warnings: task.warnings || [],
        };
      }
      return {
        providerMode: this.mode,
        providerName: this.name,
        status: "generating",
        pollCount,
        progress: 88,
        message: "Seedance 正在生成结果视频。",
        warnings: task.warnings || [],
      };
    }

    const resultDir = path.join(this.storageRoot, "media", "results");
    await fs.mkdir(resultDir, { recursive: true });
    const resultFileName = `${task.id}.mp4`;
    const resultFilePath = path.join(resultDir, resultFileName);
    await fs.copyFile(task.media.processed.localPath, resultFilePath);

    return {
      providerMode: this.mode,
      providerName: this.name,
      status: "succeeded",
      pollCount,
      progress: 100,
      message: "视频已生成，可预览和下载。",
      warnings: task.warnings || [],
      resultProvenance: "mock:seedance",
      result: {
        videoUrl: `${this.baseUrl}/media/results/${resultFileName}`,
        localPath: resultFilePath,
        mimeType: "video/mp4",
      },
    };
  }

  async pollRegionStampTask(task) {
    const pollCount = Number(task.seedance?.pollCount || 0) + 1;
    const outcome = task.seedance?.outcome || "succeeded";
    if (pollCount === 1) {
      return {
        providerMode: this.mode,
        providerName: this.name,
        status: "processing",
        pollCount,
        progress: 68,
        message: "Seedance 2.0 正在理解局部片段内容。",
        warnings: task.warnings || [],
      };
    }

    if (pollCount === 2) {
      if (outcome !== "succeeded") {
        return {
          providerMode: this.mode,
          providerName: this.name,
          status: outcome,
          pollCount,
          progress: 100,
          message: OUTCOME_MESSAGES[outcome] || "Seedance 任务失败。",
          warnings: task.warnings || [],
        };
      }
      return {
        providerMode: this.mode,
        providerName: this.name,
        status: "generating",
        pollCount,
        progress: 88,
        message: "Seedance 2.0 正在生成局部邮票化片段。",
        warnings: task.warnings || [],
      };
    }

    const resultDir = path.join(this.storageRoot, "media", "provider-region-results");
    await fs.mkdir(resultDir, { recursive: true });
    const resultFileName = `${task.id}.mp4`;
    const resultFilePath = path.join(resultDir, resultFileName);
    await fs.copyFile(task.media.regionInput.localPath, resultFilePath);

    return {
      providerMode: this.mode,
      providerName: this.name,
      status: "succeeded",
      pollCount,
      progress: 100,
      message: "局部视频片段已生成，可进入本地合成。",
      warnings: task.warnings || [],
      resultProvenance: "mock:seedance2-region",
      result: {
        videoUrl: `${this.baseUrl}/media/provider-region-results/${resultFileName}`,
        localPath: resultFilePath,
        mimeType: "video/mp4",
      },
    };
  }
}

class ArkSeedanceProvider {
  constructor({ baseUrl }) {
    this.mode = "real";
    this.name = "ark-seedance";
    this.baseUrl = baseUrl;
    this.apiBaseUrl = String(
      process.env.SEEDANCE_API_BASE_URL || "https://ark.cn-beijing.volces.com/api/v3",
    ).replace(/\/$/, "");
    this.apiKey = String(
      process.env.SEEDANCE_API_KEY || process.env.ARK_API_KEY || "",
    );
    this.model = process.env.SEEDANCE_MODEL || "doubao-seedance-1-5-pro-251215";
    this.submitPath = "/contents/generations/tasks";
    this.pollPathTemplate = "/contents/generations/tasks/{taskId}";
    this.defaultDuration = Number(process.env.SEEDANCE_DEFAULT_DURATION || 5);
    this.defaultRatio = process.env.SEEDANCE_DEFAULT_RATIO || "adaptive";
    this.defaultResolution = process.env.SEEDANCE_DEFAULT_RESOLUTION || "720p";
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  buildHeaders() {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
  }

  async requestJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(
        payload.error?.message || payload.message || payload.error?.code
          ? `${payload.error.code}: ${payload.error.message}`
          : `Ark API request failed with status ${response.status}.`,
      );
      error.code = payload.error?.code || payload.code || response.status;
      throw error;
    }
    return payload;
  }

  _usesImageReferenceForRegionTask(modelName = this.model) {
    const normalized = String(modelName || "").trim().toLowerCase();
    return /(?:^|[-_.])1(?:[-_.]?5)(?:[-_.]|$)/.test(normalized) || normalized.includes("1.5");
  }

  _buildContent({ prompt, videoUrl, imageUrl, useImageReference = false }) {
    const content = [];
    if (prompt) {
      content.push({ type: "text", text: prompt });
    }
    if (useImageReference && imageUrl) {
      content.push({
        type: "image_url",
        image_url: {
          url: imageUrl,
        },
      });
    } else if (videoUrl) {
      content.push({
        type: "video_url",
        role: "reference_video",
        video_url: {
          url: videoUrl,
        },
      });
    }
    return content;
  }

  _extractTaskId(payload) {
    return String(payload.id || payload.task_id || payload.taskId || Date.now());
  }

  _normalizeGenerationDuration(durationSeconds) {
    const rounded = Math.round(Number(durationSeconds || 0));
    if (rounded >= 4 && rounded <= 12) {
      return rounded;
    }
    return this.defaultDuration;
  }

  _mapArkStatus(arkStatus) {
    const s = String(arkStatus || "").trim().toLowerCase();
    if (["queued"].includes(s)) return { status: "queued", progress: 18 };
    if (["running"].includes(s)) return { status: "processing", progress: 55 };
    if (["succeeded"].includes(s)) return { status: "succeeded", progress: 100 };
    if (["failed"].includes(s)) return { status: "failed", progress: 100 };
    if (["expired"].includes(s)) return { status: "timeout", progress: 100 };
    return mapProviderStatus(s);
  }

  _extractVideoUrl(payload) {
    const choices = payload.output?.choices || payload.output?.content || [];
    for (const choice of choices) {
      const items = choice.content || choice.items || [choice];
      for (const item of items) {
        if (item.type === "video" && item.video_url) return item.video_url;
        if (item.type === "video_url" && item.video_url?.url) return item.video_url.url;
        if (item.type === "video_result" && item.video_url) return item.video_url;
        if (item.video_url) return item.video_url;
        if (item.url && /\.(mp4|mov|webm)/i.test(item.url)) return item.url;
      }
    }
    return extractOutputVideo(payload);
  }

  async submitTask({ processedMedia, edit, promptPackage }) {
    const prompt = promptPackage?.finalPrompt || String(edit.prompt || "").trim();
    const videoUrl = processedMedia.publicUrl || "";
    const content = this._buildContent({ prompt, videoUrl });

    const requestBody = {
      model: this.model,
      content,
    };

    requestBody.duration = this._normalizeGenerationDuration(edit.segment?.duration);

    const ratio = edit.ratio || this.defaultRatio;
    if (ratio) requestBody.ratio = ratio;

    const resolution = edit.quality || this.defaultResolution;
    if (resolution) requestBody.resolution = resolution;

    requestBody.generate_audio = false;

    const payload = await this.requestJson(`${this.apiBaseUrl}${this.submitPath}`, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(requestBody),
    });

    return {
      providerTaskId: this._extractTaskId(payload),
      providerMode: this.mode,
      providerName: this.name,
      providerModel: this.model,
      config: createProviderConfig(edit, processedMedia, promptPackage),
      status: "queued",
      submittedAt: new Date().toISOString(),
      pollCount: 0,
      outcome: "",
      warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
      resultProvenance: "real:ark-seedance",
    };
  }

  async submitRegionStampTask({ regionInput, regionReferenceImage, edit, promptPackage }) {
    const config = createRegionProviderConfig(edit, regionInput, promptPackage, regionReferenceImage);
    const prompt = config.prompt;
    const videoUrl = regionInput.publicUrl || "";
    const useImageReference = this._usesImageReferenceForRegionTask(config.model);
    const imageUrl = useImageReference && regionReferenceImage?.localPath
      ? await fileToDataUrl(regionReferenceImage.localPath, regionReferenceImage.mimeType || config.inputImageMimeType)
      : config.inputImageUrl;
    const content = this._buildContent({
      prompt,
      videoUrl,
      imageUrl,
      useImageReference,
    });

    const requestBody = {
      model: this.model,
      content,
    };

    requestBody.duration = this._normalizeGenerationDuration(config.durationSeconds);

    requestBody.ratio = config.aspectRatio || this.defaultRatio;
    requestBody.resolution = config.quality || this.defaultResolution;
    requestBody.generate_audio = false;

    const payload = await this.requestJson(`${this.apiBaseUrl}${this.submitPath}`, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(requestBody),
    });

    return {
      providerTaskId: this._extractTaskId(payload),
      providerMode: this.mode,
      providerName: this.name,
      providerModel: this.model,
      config,
      requestSummary: {
        inputType: useImageReference ? "region-image" : "region-video",
        outputType: "region-video",
        model: this.model,
        durationSeconds: config.durationSeconds,
        inputVideoUrl: config.inputVideoUrl,
        inputImageUrl: config.inputImageUrl,
        cropPixels: config.cropPixels,
        timeoutMs: config.timeoutMs,
        maxPolls: config.maxPolls,
      },
      status: "queued",
      submittedAt: new Date().toISOString(),
      pollCount: 0,
      outcome: "",
      warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
      resultProvenance: "real:ark-seedance-region",
    };
  }

  async pollTask(task) {
    const pollUrl = `${this.apiBaseUrl}${buildPollPath(this.pollPathTemplate, task.seedance.providerTaskId)}`;
    const payload = await this.requestJson(pollUrl, {
      method: "GET",
      headers: this.buildHeaders(),
    });

    const mapped = this._mapArkStatus(payload.status || payload.state);
    const videoUrl = this._extractVideoUrl(payload);

    return {
      providerMode: this.mode,
      providerName: this.name,
      status: mapped.status,
      pollCount: Number(task.seedance?.pollCount || 0) + 1,
      progress: Number(payload.progress ?? mapped.progress),
      message: String(payload.message || mapped.message || "任务处理中"),
      warnings: Array.isArray(payload.warnings) ? payload.warnings : task.warnings || [],
      resultProvenance: videoUrl ? "real:ark-seedance" : task.resultProvenance?.video || "",
      result: videoUrl
        ? {
            videoUrl,
            localPath: "",
            mimeType: "video/mp4",
          }
        : null,
    };
  }

  async pollRegionStampTask(task) {
    const pollUrl = `${this.apiBaseUrl}${buildPollPath(this.pollPathTemplate, task.seedance.providerTaskId)}`;
    const payload = await this.requestJson(pollUrl, {
      method: "GET",
      headers: this.buildHeaders(),
    });

    const mapped = this._mapArkStatus(payload.status || payload.state);
    const videoUrl = this._extractVideoUrl(payload);

    return {
      providerMode: this.mode,
      providerName: this.name,
      status: mapped.status,
      pollCount: Number(task.seedance?.pollCount || 0) + 1,
      progress: Number(payload.progress ?? mapped.progress),
      message: String(payload.message || mapped.message || "任务处理中"),
      warnings: Array.isArray(payload.warnings) ? payload.warnings : task.warnings || [],
      resultProvenance: videoUrl ? "real:ark-seedance-region" : task.resultProvenance?.regionOutput || "",
      result: videoUrl
        ? {
            videoUrl,
            localPath: "",
            mimeType: "video/mp4",
          }
        : null,
      rawStatus: String(payload.status || payload.state || ""),
    };
  }
}

class SeedanceService {
  constructor({ storageRoot, baseUrl }) {
    this.storageRoot = storageRoot;
    this.baseUrl = baseUrl;
    this.mockProvider = new MockSeedanceProvider({ storageRoot, baseUrl });
    this.realProvider = new ArkSeedanceProvider({ baseUrl });
  }

  resolveProviderChoice() {
    const explicitMode = String(process.env.SEEDANCE_MODE || "").trim().toLowerCase();
    const realConfigured = this.realProvider.isConfigured();
    if (explicitMode === "mock") {
      return { provider: this.mockProvider, warnings: [] };
    }
    if (explicitMode === "real" && realConfigured) {
      return { provider: this.realProvider, warnings: [] };
    }
    if (explicitMode === "real" && !realConfigured) {
      return {
        provider: this.mockProvider,
        warnings: ["未检测到真实 Seedance 配置，已自动回退到 mock provider。"],
      };
    }
    if (realConfigured) {
      return { provider: this.realProvider, warnings: [] };
    }
    return { provider: this.mockProvider, warnings: [] };
  }

  getProviderForTask(task) {
    return task?.providerMode === "real" ? this.realProvider : this.mockProvider;
  }

  async submitTask({ taskId, processedMedia, edit, promptPackage }) {
    const { provider, warnings } = this.resolveProviderChoice();
    const submission = await provider.submitTask({ taskId, processedMedia, edit, promptPackage });
    return {
      ...submission,
      warnings: [...warnings, ...(submission.warnings || [])],
    };
  }

  async submitRegionStampTask({ taskId, regionInput, regionReferenceImage, edit, promptPackage }) {
    const { provider, warnings } = this.resolveProviderChoice();
    const submission = await provider.submitRegionStampTask({ taskId, regionInput, regionReferenceImage, edit, promptPackage });
    return {
      ...submission,
      warnings: [...warnings, ...(submission.warnings || [])],
    };
  }

  async pollTask(task) {
    const provider = this.getProviderForTask(task);
    const result = await provider.pollTask(task);
    return {
      ...result,
      warnings: Array.isArray(result.warnings) ? result.warnings : task.warnings || [],
    };
  }

  async pollRegionStampTask(task) {
    const provider = this.getProviderForTask(task);
    const result = await provider.pollRegionStampTask(task);
    return {
      ...result,
      warnings: Array.isArray(result.warnings) ? result.warnings : task.warnings || [],
    };
  }

  normalizeError(error) {
    return createNormalizedError(error);
  }
}

module.exports = {
  OUTCOME_MESSAGES,
  SeedanceService,
};
