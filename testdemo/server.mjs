import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 5173);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};

const server = http.createServer((request, response) => {
  if (request.method === "POST" && request.url === "/save-image") {
    handleImageSave(request, response);
    return;
  }

  const url = new URL(request.url || "/", `http://${request.headers.host}`);
  const cleanPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(__dirname, cleanPath));

  if (!filePath.startsWith(__dirname)) {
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
      "Content-Type": types[path.extname(filePath)] || "application/octet-stream"
    });
    response.end(data);
  });
});

function handleImageSave(request, response) {
  let body = "";

  request.on("data", (chunk) => {
    body += chunk;
    if (body.length > 50 * 1024 * 1024) {
      request.destroy();
    }
  });

  request.on("end", () => {
    try {
      const payload = JSON.parse(body);
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(payload.imageData || "");

      if (!match) {
        sendJson(response, 400, { error: "Invalid image data" });
        return;
      }

      const safeName = String(payload.fileName || "stampvlog-image.png")
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
        .replace(/\s+/g, "-")
        .slice(0, 120);
      const outputDir = path.join(__dirname, "outputs");
      const fileName = replaceImageExtension(safeName, mimeTypeToExtension(match[1]));
      const filePath = path.join(outputDir, fileName);

      fs.mkdirSync(outputDir, { recursive: true });
      fs.writeFileSync(filePath, Buffer.from(match[2], "base64"));
      sendJson(response, 200, {
        path: path.relative(__dirname, filePath).replace(/\\/g, "/"),
        absolutePath: filePath
      });
    } catch (error) {
      sendJson(response, 500, { error: error.message });
    }
  });
}

function mimeTypeToExtension(mimeType = "") {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function replaceImageExtension(fileName, extension) {
  const cleanName = String(fileName || "stampvlog-image").replace(/\.(png|jpe?g|webp)$/i, "");
  return `${cleanName}.${extension}`;
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload));
}

server.listen(port, "127.0.0.1", () => {
  console.log(`StampVlog testdemo is running at http://127.0.0.1:${port}/`);
});
