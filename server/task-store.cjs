const fs = require("node:fs/promises");
const path = require("node:path");

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

class TaskStore {
  constructor({ storageRoot }) {
    this.storageRoot = storageRoot;
    this.filePath = path.join(storageRoot, "tasks.json");
    this.cache = null;
  }

  async ready() {
    if (this.cache) {
      return;
    }
    await ensureDir(this.storageRoot);
    const initial = await readJson(this.filePath, { tasks: {} });
    this.cache = initial.tasks || {};
  }

  async flush() {
    await ensureDir(this.storageRoot);
    await fs.writeFile(
      this.filePath,
      JSON.stringify({ tasks: this.cache }, null, 2),
      "utf8",
    );
  }

  async get(taskId) {
    await this.ready();
    return this.cache[taskId] ? structuredClone(this.cache[taskId]) : null;
  }

  async set(task) {
    await this.ready();
    this.cache[task.id] = structuredClone(task);
    await this.flush();
    return structuredClone(task);
  }

  async patch(taskId, partial) {
    await this.ready();
    const current = this.cache[taskId];
    if (!current) {
      return null;
    }
    this.cache[taskId] = {
      ...current,
      ...partial,
      updatedAt: new Date().toISOString(),
    };
    await this.flush();
    return structuredClone(this.cache[taskId]);
  }

  async replace(taskId, updater) {
    await this.ready();
    const current = this.cache[taskId];
    if (!current) {
      return null;
    }
    const next = updater(structuredClone(current));
    this.cache[taskId] = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    await this.flush();
    return structuredClone(this.cache[taskId]);
  }

  async listRecent(limit = 10) {
    await this.ready();
    return Object.values(this.cache)
      .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
      .slice(0, limit)
      .map((task) => structuredClone(task));
  }
}

module.exports = {
  TaskStore,
  ensureDir,
};
