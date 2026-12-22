import {
  AgentWorkflowRunner,
  OmegaRuntime,
  SqliteWorkflowRunStore,
  ToolRegistry,
  defineWorkflow,
  tool,
  toolStep,
  workflowRunStoreToolJournal,
} from "@future-agi/omega-core";

import path from "node:path";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  saveCheckpoint,
  loadLatestCheckpoint,
} from "../src/persistence/checkpointStore.js";

const mode = process.argv[2];

if (!["fail", "resume"].includes(mode)) {
  console.error("Usage: node scripts/resumeTest.js <fail|resume>");
  process.exit(1);
}

const RUN_ID = "resume-test-sqlite";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(currentDir, "..");

const DB_PATH =
  process.env.TASKFORGE_DB_PATH ||
  path.resolve(projectDir, "../runs/taskforge.sqlite");

await mkdir(path.dirname(DB_PATH), { recursive: true });

const runStore = await SqliteWorkflowRunStore.open(DB_PATH);

try {
  const journal = workflowRunStoreToolJournal(runStore, RUN_ID);

  if (!journal) {
    throw new Error("Omega SQLite tool journal could not be initialized");
  }

  const stepOne = tool({
    name: "step_one",
    description: "First test step",
    annotations: { idempotent: true },
    execute: () => {
      console.log(">>> STEP ONE RAN");
      return { done: "one" };
    },
  });

  const stepTwo = tool({
    name: "step_two",
    description: "Second test step",
    annotations: { idempotent: true },
    execute: () => {
      console.log(">>> STEP TWO RAN");

      if (mode === "fail") {
        throw new Error("Simulated failure");
      }

      return { done: "two" };
    },
  });

  const app = defineWorkflow({
    name: "Resume Test",
    steps: [
      toolStep("one", stepOne),
      toolStep("two", stepTwo),
    ],
  });

  const registry = new ToolRegistry();
  app.tools.forEach((registeredTool) => registry.register(registeredTool));

  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools: registry }),
    journal,
    durability: "sync",
    onCheckpoint: (checkpoint) =>
      saveCheckpoint(RUN_ID, checkpoint),
  });

  const input = { input: "test" };

  let result;

  if (mode === "resume") {
    const checkpoint = await loadLatestCheckpoint(RUN_ID);

    if (!checkpoint) {
      throw new Error("No saved checkpoint found");
    }

    console.log(
      "Resuming from:",
      checkpoint.phase,
      checkpoint.nextNodeIds
    );

    result = await runner.resume(app.workflow, input, { checkpoint });
  } else {
    result = await runner.run(app.workflow, input);
  }

  console.log("Finished with status:", result.status);

} catch (error) {
  console.error("Run stopped:", error.message);
  process.exitCode = 1;

} finally {
  runStore.close?.();
}
