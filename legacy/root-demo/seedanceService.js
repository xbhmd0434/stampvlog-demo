const DEFAULT_BASE_URL = "https://toapis.com";
const DEFAULT_MODEL = "seedance-2";

function createHttpError(statusCode, payload) {
  const error = new Error(payload?.error || "Seedance request failed.");
  error.statusCode = statusCode;
  error.payload = payload;
  return error;
}

function normalizeSeedanceStatus(status) {
  const value = String(status || "").toLowerCase();
  if (["queued", "submitted", "pending"].includes(value)) return "queued";
  if (["running", "generating", "processing", "in_progress"].includes(value)) return "running";
  if (["completed", "succeeded", "success"].includes(value)) return "succeeded";
  if (["failed", "error", "expired", "cancelled", "canceled", "rejected"].includes(value)) return "failed";
  return value || "queued";
}

function normalizeAppStatus(providerStatus) {
  const status = normalizeSeedanceStatus(providerStatus);
  if (status === "queued") return "queued";
  if (status === "running") return "generating";
  if (status === "succeeded") return "succeeded";
  return "failed";
}

function detectReferenceKind(url) {
  const value = String(url || "").trim().toLowerCase();
  if (!value) return null;
  if (value.startsWith("asset://")) return /\.(mp4|mov|m4v|webm)(\?|#|$)/.test(value) ? "video" : "image";
  if (value.startsWith("data:video/")) return "video";
  if (value.startsWith("data:image/")) return "image";
  if (/\.(mp4|mov)(\?|#|$)/.test(value)) return "video";
  if (/\.(jpg|jpeg|png|webp|bmp|tiff)(\?|#|$)/.test(value)) return "image";
  return "image";
}

function buildSeedancePrompt({
  prompt,
  label,
  focus,
  durationSeconds,
  aspectRatio,
  sourceMediaKind,
}) {
  const segments = [];
  const cleanPrompt = String(prompt || "").trim();
  if (cleanPrompt) {
    segments.push(cleanPrompt);
  } else {
    segments.push("Turn the reference media into a poetic travel-memory video with stable composition.");
  }

  if (label) {
    segments.push(`Keep the visual identity aligned with the label "${label}".`);
  }

  if (focus?.w && focus?.h) {
    segments.push(
      `Preserve the selected subject focus area near x=${Math.round(focus.x)}, y=${Math.round(focus.y)}, width=${Math.round(focus.w)}, height=${Math.round(focus.h)}.`,
    );
  }

  if (aspectRatio) {
    segments.push(`Output ratio should be ${aspectRatio}.`);
  }

  if (durationSeconds) {
    segments.push(`Target duration ${durationSeconds} seconds.`);
  }

  segments.push("Return one clean final video without watermarks.");
  return segments.join(" ");
}

function pushUniqueReference(items, entry) {
  if (!entry?.url || !entry?.role) return;
  if (items.some((item) => item.url === entry.url && item.role === entry.role)) return;
  items.push(entry);
}

function buildSeedancePayload({
  prompt,
  referenceImageBase64,
  referenceExampleUrl,
  publicSourceVideoUrl,
  aspectRatio,
  durationSeconds,
  resolution,
  model,
  clientBusinessId,
}) {
  const imageWithRoles = [];
  const videoWithRoles = [];

  if (referenceImageBase64) {
    pushUniqueReference(imageWithRoles, {
      url: referenceImageBase64,
      role: "reference_image",
    });
  }

  const referenceKind = detectReferenceKind(referenceExampleUrl);
  if (referenceKind === "video") {
    pushUniqueReference(videoWithRoles, {
      url: referenceExampleUrl,
      role: "reference_video",
    });
  } else if (referenceKind === "image") {
    pushUniqueReference(imageWithRoles, {
      url: referenceExampleUrl,
      role: "reference_image",
    });
  }

  if (publicSourceVideoUrl) {
    pushUniqueReference(videoWithRoles, {
      url: publicSourceVideoUrl,
      role: "reference_video",
    });
  }

  const payload = {
    model,
    prompt,
    duration: Number(durationSeconds) || 5,
    aspect_ratio: aspectRatio || "9:16",
    resolution: resolution || "720p",
    generate_audio: false,
  };

  if (clientBusinessId) {
    payload.client_business_id = clientBusinessId;
  }

  if (imageWithRoles.length) {
    payload.image_with_roles = imageWithRoles.slice(0, 9);
  }

  if (videoWithRoles.length) {
    payload.video_with_roles = videoWithRoles.slice(0, 3);
  }

  return payload;
}

function extractTaskId(payload) {
  return payload?.id || payload?.task_id || payload?.data?.id || payload?.data?.task_id || null;
}

function extractResultUrl(payload) {
  return (
    payload?.video_url ||
    payload?.content?.video_url ||
    payload?.video?.url ||
    payload?.output?.video_url ||
    payload?.result?.video_url ||
    payload?.data?.content?.video_url ||
    null
  );
}

function extractProviderStatus(payload) {
  return payload?.status || payload?.state || payload?.data?.status || "queued";
}

function classifyProviderError(message) {
  const text = String(message || "").toLowerCase();
  if (
    text.includes("moderation") ||
    text.includes("policy") ||
    text.includes("safety") ||
    text.includes("audit")
  ) {
    return "content_moderation_failed";
  }
  if (
    text.includes("quota") ||
    text.includes("balance") ||
    text.includes("credit") ||
    text.includes("insufficient")
  ) {
    return "insufficient_quota";
  }
  if (text.includes("unauthorized") || text.includes("authentication") || text.includes("api key")) {
    return "unauthorized";
  }
  if (text.includes("rate limit") || text.includes("too many requests")) {
    return "rate_limit_exceeded";
  }
  if (text.includes("timeout") || text.includes("timed out") || text.includes("expired")) {
    return "timeout";
  }
  if (text.includes("unsupported") || text.includes("invalid") || text.includes("format")) {
    return "invalid_input";
  }
  return "provider_error";
}

function extractProviderError(payload) {
  const providerError = payload?.error || payload?.last_error || payload?.data?.error;
  if (!providerError) return null;

  if (typeof providerError === "string") {
    return {
      code: classifyProviderError(providerError),
      message: providerError,
    };
  }

  return {
    code: providerError.type || providerError.code || classifyProviderError(providerError.message || providerError.name),
    message: providerError.message || providerError.name || "Seedance request failed.",
    detail: providerError,
  };
}

function buildSubmitWarnings({
  hasProvider,
  publicSourceVideoUrl,
  sourceMediaKind,
  referenceExampleUrl,
}) {
  const warnings = [];

  if (!hasProvider) {
    warnings.push("未配置 Seedance API Key，当前任务会以本地 mock 流程演示。");
  }

  if (sourceMediaKind === "video" && !publicSourceVideoUrl) {
    warnings.push("未配置可公网访问的视频地址，真实 Seedance 提交时仅会带参考图，不会带原始视频引用。");
  }

  if (referenceExampleUrl && detectReferenceKind(referenceExampleUrl) === "image") {
    warnings.push("参考示例使用图片引用提交。");
  }

  return warnings;
}

function createSeedanceService(options = {}) {
  const apiKey =
    options.apiKey ||
    process.env.TOAPIS_API_KEY ||
    process.env.SEEDANCE_API_KEY ||
    "";
  const baseUrl = String(options.baseUrl || process.env.SEEDANCE_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const model = options.model || process.env.SEEDANCE_MODEL || DEFAULT_MODEL;
  const hasProvider = Boolean(apiKey);

  async function submitTask(input) {
    const prompt = buildSeedancePrompt(input);
    const requestPayload = buildSeedancePayload({
      prompt,
      referenceImageBase64: input.referenceImageBase64,
      referenceExampleUrl: input.referenceExampleUrl,
      publicSourceVideoUrl: input.publicSourceVideoUrl,
      aspectRatio: input.aspectRatio,
      durationSeconds: input.durationSeconds,
      resolution: input.resolution,
      model,
      clientBusinessId: input.clientBusinessId,
    });
    const warnings = buildSubmitWarnings({
      hasProvider,
      publicSourceVideoUrl: input.publicSourceVideoUrl,
      sourceMediaKind: input.sourceMediaKind,
      referenceExampleUrl: input.referenceExampleUrl,
    });

    if (!hasProvider) {
      const providerTaskId = `mock_${Date.now().toString(36)}`;
      return {
        providerMode: "mock",
        providerTaskId,
        providerStatus: "queued",
        status: "queued",
        resultUrl: null,
        providerPayload: {
          id: providerTaskId,
          status: "queued",
        },
        warnings,
        submittedInput: requestPayload,
      };
    }

    const response = await fetch(`${baseUrl}/v1/videos/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestPayload),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const providerError = extractProviderError(payload) || {
        code: classifyProviderError(payload?.message),
        message: payload?.message || "Seedance submit failed.",
        detail: payload,
      };
      throw createHttpError(response.status || 502, {
        error: providerError.message,
        code: providerError.code,
        detail: providerError.detail || payload,
      });
    }

    const providerTaskId = extractTaskId(payload);
    if (!providerTaskId) {
      throw createHttpError(502, {
        error: "Seedance submit succeeded but task id is missing.",
        code: "missing_task_id",
        detail: payload,
      });
    }

    const providerStatus = normalizeSeedanceStatus(extractProviderStatus(payload));
    return {
      providerMode: "toapis",
      providerTaskId,
      providerStatus,
      status: normalizeAppStatus(providerStatus),
      resultUrl: extractResultUrl(payload),
      providerPayload: payload,
      warnings,
      submittedInput: requestPayload,
    };
  }

  async function getTask(input) {
    if (input.providerMode === "mock") {
      const startedAt = new Date(input.providerStartedAt || input.updatedAt || Date.now()).getTime();
      const elapsedMs = Date.now() - startedAt;
      let providerStatus = "queued";
      if (elapsedMs >= 9000) {
        providerStatus = "succeeded";
      } else if (elapsedMs >= 3000) {
        providerStatus = "running";
      }

      return {
        providerMode: "mock",
        providerTaskId: input.providerTaskId,
        providerStatus,
        status: normalizeAppStatus(providerStatus),
        resultUrl: providerStatus === "succeeded" ? input.mockResultUrl || input.resultUrl || null : null,
        providerPayload: {
          id: input.providerTaskId,
          status: providerStatus,
          content: providerStatus === "succeeded" ? { video_url: input.mockResultUrl || input.resultUrl || null } : {},
        },
        error: null,
      };
    }

    if (!hasProvider) {
      throw createHttpError(503, {
        error: "Seedance API key is missing.",
        code: "missing_api_key",
      });
    }

    const response = await fetch(
      `${baseUrl}/v1/videos/generations/${encodeURIComponent(input.providerTaskId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
    );

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const providerError = extractProviderError(payload) || {
        code: classifyProviderError(payload?.message),
        message: payload?.message || "Seedance polling failed.",
        detail: payload,
      };
      throw createHttpError(response.status || 502, {
        error: providerError.message,
        code: providerError.code,
        detail: providerError.detail || payload,
      });
    }

    const providerStatus = normalizeSeedanceStatus(extractProviderStatus(payload));
    return {
      providerMode: "toapis",
      providerTaskId: input.providerTaskId,
      providerStatus,
      status: normalizeAppStatus(providerStatus),
      resultUrl: extractResultUrl(payload),
      providerPayload: payload,
      error: extractProviderError(payload),
    };
  }

  return {
    hasProvider,
    model,
    baseUrl,
    submitTask,
    getTask,
    normalizeSeedanceStatus,
    normalizeAppStatus,
  };
}

module.exports = {
  createSeedanceService,
  normalizeSeedanceStatus,
  normalizeAppStatus,
  classifyProviderError,
};
