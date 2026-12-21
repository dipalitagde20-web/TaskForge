import { mkdir, open, readFile, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const RUNS_DIR =
  process.env.RUNS_DIR || path.resolve(currentDir, "../../../runs");

function getRunDir(runId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(runId)) {
    throw new Error("Invalid run ID");
  }
  return path.join(RUNS_DIR, runId);
}

// Write to a temporary file first, then rename it.
// A crash midway will not leave a half-written checkpoint.
async function writeJsonSafely(filePath, data) {
  const tempPath = `${filePath}.tmp`;
  const file = await open(tempPath, "w");
  try {
    await file.writeFile(JSON.stringify(data, null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(tempPath, filePath);
}

export async function saveCheckpoint(runId, checkpoint) {
  const runDir = getRunDir(runId);
  const historyDir = path.join(runDir, "checkpoints");
  await mkdir(historyDir, { recursive: true });

  const name = `${checkpoint.superstep}-${checkpoint.phase}.json`;
  await writeJsonSafely(path.join(historyDir, name), checkpoint);
  await writeJsonSafely(path.join(runDir, "latest.json"), checkpoint);
}

export async function loadLatestCheckpoint(runId) {
  try {
    const text = await readFile(
      path.join(getRunDir(runId), "latest.json"),
      "utf8"
    );
    return JSON.parse(text);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}