const globalFetch = fetch; // Use global fetch in Node 18+

class DashScopeService {
  constructor() {
    this.apiBaseUrl = "https://dashscope.aliyuncs.com";
    this.apiKey = String(process.env.DASHSCOPE_API_KEY || "").trim();
    this.model = process.env.DASHSCOPE_IMAGE_MODEL || "qwen-image-edit-plus";
    this.fallbackModels = parseFallbackModels(
      process.env.DASHSCOPE_IMAGE_FALLBACK_MODELS ||
        process.env.DASHSCOPE_IMAGE_FALLBACK_MODEL ||
        "wan2.7-videoedit",
      this.model,
    );
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  buildHeaders(isAsync = false) {
    const headers = {
      "Authorization": `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
    if (isAsync) {
      headers["X-DashScope-Async"] = "enable";
    }
    return headers;
  }

  async fetchWithTimeout(url, options, timeoutMs = 15000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await globalFetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(id);
      return response;
    } catch (error) {
      clearTimeout(id);
      throw error;
    }
  }

  async downloadImageAsBase64(imageUrl) {
    try {
      const response = await this.fetchWithTimeout(imageUrl, { method: "GET" }, 10000);
      if (!response.ok) {
        throw new Error(`Failed to download image from OSS: ${response.status}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const mimeType = response.headers.get("content-type") || "image/png";
      return `data:${mimeType};base64,${buffer.toString("base64")}`;
    } catch (error) {
      console.error("[DashScopeService] Download image failed:", error.message);
      throw new Error(`Failed to process generated image from URL: ${error.message}`);
    }
  }

  extractImageUrl(pollData) {
    const choices = pollData.output?.choices;
    if (Array.isArray(choices) && choices.length > 0) {
      const content = choices[0]?.message?.content;
      if (Array.isArray(content) && content.length > 0) {
        const imageItem = content.find((c) => c.image || c.type === "image");
        if (imageItem?.image) return imageItem.image;
      }
    }
    const results = pollData.output?.results;
    if (Array.isArray(results) && results.length > 0) {
      return results[0]?.url || null;
    }
    return null;
  }

  buildPayload(imageBase64, prompt, model = this.model) {
    return {
      model,
      input: {
        messages: [
          {
            role: "user",
            content: [
              { image: imageBase64 },
              { text: prompt }
            ]
          }
        ]
      },
      parameters: {
        n: 1
      }
    };
  }

  async submitSync(imageBase64, prompt, model = this.model) {
    const submitUrl = `${this.apiBaseUrl}/api/v1/services/aigc/multimodal-generation/generation`;
    const payload = this.buildPayload(imageBase64, prompt, model);

    console.log(`[DashScopeService] Trying SYNC call for ${model}...`);
    const resp = await this.fetchWithTimeout(submitUrl, {
      method: "POST",
      headers: this.buildHeaders(false),
      body: JSON.stringify(payload)
    }, 60000);

    const data = await resp.json();

    if (data.output?.choices) {
      const imageUrl = this.extractImageUrl(data);
      if (imageUrl) {
        console.log(`[DashScopeService] Sync response OK, downloading...`);
        const resultBase64 = await this.downloadImageAsBase64(imageUrl);
        return { success: true, imageBase64: resultBase64, taskId: data.request_id || "sync", model };
      }
    }

    if (data.code) {
      throw new Error(data.message || data.code);
    }

    return null;
  }

  async submitAsync(imageBase64, prompt, model = this.model) {
    const submitUrl = `${this.apiBaseUrl}/api/v1/services/aigc/multimodal-generation/generation`;
    const payload = this.buildPayload(imageBase64, prompt, model);

    console.log(`[DashScopeService] Trying ASYNC call for ${model}...`);
    const resp = await this.fetchWithTimeout(submitUrl, {
      method: "POST",
      headers: this.buildHeaders(true),
      body: JSON.stringify(payload)
    }, 30000);

    const data = await resp.json();

    if (data.output?.choices) {
      const imageUrl = this.extractImageUrl(data);
      if (imageUrl) {
        console.log(`[DashScopeService] Async returned sync result, downloading...`);
        const resultBase64 = await this.downloadImageAsBase64(imageUrl);
        return { success: true, imageBase64: resultBase64, taskId: data.request_id || "sync", model };
      }
    }

    const taskId = data.output?.task_id;
    if (!taskId) {
      throw new Error(data.message || "No task_id returned from async submit.");
    }

    console.log(`[DashScopeService] Async task submitted. Task ID: ${taskId}. Polling...`);
    const pollUrl = `${this.apiBaseUrl}/api/v1/tasks/${taskId}`;
    const maxPollAttempts = 25;
    const pollIntervalMs = 1500;

    for (let attempt = 1; attempt <= maxPollAttempts; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      const pollResp = await this.fetchWithTimeout(pollUrl, {
        method: "GET",
        headers: this.buildHeaders(false)
      }, 8000);

      if (!pollResp.ok) {
        console.warn(`[DashScopeService] Poll warning attempt ${attempt}: HTTP ${pollResp.status}`);
        continue;
      }

      const pollData = await pollResp.json();
      const taskStatus = pollData.output?.task_status;
      console.log(`[DashScopeService] Poll ${taskId} - ${attempt}/${maxPollAttempts} - ${taskStatus}`);

      if (taskStatus === "SUCCEEDED") {
        const resultUrl = this.extractImageUrl(pollData);
        if (!resultUrl) throw new Error("Succeeded but no result URL.");
        console.log(`[DashScopeService] Task succeeded. Downloading...`);
        const resultBase64 = await this.downloadImageAsBase64(resultUrl);
        return { success: true, imageBase64: resultBase64, taskId, model };
      }

      if (taskStatus === "FAILED" || taskStatus === "CANCELED") {
        throw new Error(pollData.output?.message || "Task failed or canceled.");
      }
    }

    throw new Error(`Polling timed out after ${maxPollAttempts * pollIntervalMs / 1000}s.`);
  }

  async submitAndPollTask({ imageBase64, prompt, styleLabel }) {
    if (!this.isConfigured()) {
      throw new Error("DASHSCOPE_API_KEY is not configured.");
    }

    const models = [this.model, ...this.fallbackModels];
    let lastError = null;
    console.log(`[DashScopeService] Models: ${models.join(" -> ")}, prompt: "${prompt.slice(0, 80)}..."`);

    for (let index = 0; index < models.length; index += 1) {
      const model = models[index];
      try {
        const syncResult = await this.submitSync(imageBase64, prompt, model);
        if (syncResult) return { ...syncResult, fallbackUsed: index > 0 };
      } catch (error) {
        lastError = error;
        if (shouldTryNextModel(error)) {
          console.warn(`[DashScopeService] ${model} sync retryable failure: ${error.message}. Trying next model...`);
          continue;
        }
        console.warn(`[DashScopeService] ${model} sync call failed: ${error.message}. Trying async...`);
      }

      try {
        const asyncResult = await this.submitAsync(imageBase64, prompt, model);
        if (asyncResult) return { ...asyncResult, fallbackUsed: index > 0 };
      } catch (error) {
        lastError = error;
        if (shouldTryNextModel(error)) {
          console.warn(`[DashScopeService] ${model} async retryable failure: ${error.message}. Trying next model...`);
          continue;
        }
        throw error;
      }
    }

    throw lastError || new Error("All DashScope image models failed.");
  }
}

function parseFallbackModels(value, primaryModel) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, all) => item !== primaryModel && all.indexOf(item) === index);
}

function isQuotaLikeError(error) {
  const text = String(error?.message || error || "").toLowerCase();
  return /quota|limit|throttl|insufficient|exhaust|exceed|billing|balance|额度|限额|免费额度|余额|用完|超出/.test(text);
}

function isModelUnavailableError(error) {
  const text = String(error?.message || error || "").toLowerCase();
  return /model|not found|not exist|unsupported|unavailable|invalid model|deployment|timeout|timed out|network|abort|503|502|504|429|rate/.test(text);
}

function shouldTryNextModel(error) {
  return isQuotaLikeError(error) || isModelUnavailableError(error);
}

module.exports = {
  DashScopeService
};
