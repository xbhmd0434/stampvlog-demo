const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const port = Number(process.env.PORT || 5174);
const root = __dirname;

const DASH_SCOPE_ENDPOINT =
  process.env.DASHSCOPE_ENDPOINT || "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
const DASH_SCOPE_MODEL = process.env.DASHSCOPE_MODEL || "qwen-vl-max-latest";
const WAN_IMAGE_ENDPOINT =
  process.env.WAN_IMAGE_ENDPOINT ||
  "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
const WAN_IMAGE_MODEL = process.env.WAN_IMAGE_MODEL || "wan2.7-image";
const LIVE_SEQUENCE_MAX_FRAMES = Number(process.env.LIVE_SEQUENCE_MAX_FRAMES || 12);
const LIVE_SEQUENCE_MAX_BYTES = Number(process.env.LIVE_SEQUENCE_MAX_BYTES || 80 * 1024 * 1024);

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
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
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
    "Restyle the input photo crop as a hand-painted modern Matisse inspired illustration while preserving the original framing, subject placement, and composition.",
    style ||
      "Use a modern Matisse postage illustration language: flat gouache texture, paper-cut collage feeling, simplified organic shapes, confident contour lines, decorative negative space, bold but refined color blocks, poetic editorial poster mood.",
    "Keep the crop aspect ratio and camera framing consistent with the input.",
    "Do not zoom in, zoom out, recrop, shift the subject, or redesign the layout.",
    "Make it clearly stylized and hand-drawn rather than realistic photography.",
    "Do not add text, numbers, logo, watermark, border, frame, perforation, or stamp elements, because the client will add the stamp border afterwards.",
    "Return only the stylized image content for the selected crop area.",
  ].join(" ");
}

async function requestWanStylizedImage({ imageBase64, style, requestId, outputSize = "1024*1024" }) {
  ensureDashScopeKey(requestId, "local");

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
        parameters: {
          size: outputSize,
          n: 1,
        },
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

async function generateLiveStampSequence(request, response) {
  const requestId = `seq_${Date.now().toString(36)}`;
  const startedAt = Date.now();

  let body;
  try {
    body = await readJsonBody(request, LIVE_SEQUENCE_MAX_BYTES);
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

  if (request.method === "POST" && url.pathname === "/api/analyze-stamp") {
    analyzeStamp(request, response);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/generate-stamp-image") {
    generateStampImage(request, response);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/generate-live-stamp-sequence") {
    generateLiveStampSequence(request, response);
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
