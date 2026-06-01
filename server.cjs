const fs = require("node:fs");
const path = require("node:path");

function loadLocalEnvFile(filePath, { override = false } = {}) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, "utf8");
  raw.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const index = trimmed.indexOf("=");
    if (index <= 0) return;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (override || !process.env[key]) {
      process.env[key] = value;
    }
  });
}

loadLocalEnvFile(path.join(__dirname, ".env"));
loadLocalEnvFile(path.join(__dirname, ".env.local"));

const { startServer } = require("./server/app.cjs");

startServer().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
