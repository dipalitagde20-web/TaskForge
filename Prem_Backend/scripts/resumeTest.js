import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ToolRegistry,
  defineWorkflow,
  tool,
  toolStep,
} from "@future-agi/omega-core";
import {
  saveCheckpoint,
  loadLatestCheckpoint,
} from "../src/persistence/checkpointStore.js";

const mode = process.argv[2]; // "fail" or "resume"
const RUN_ID = "resume-test";

const stepOne = tool({
  name: "step_one",
  description: "First test step",
  execute: () => {
    console.log(">>> STEP ONE RAN");
    return { done: "one" };
  },
});

const stepTwo = tool({
  name: "step_two",
  description: "Second test step",
  execute: () => {
    console.log(">>> STEP TWO RAN");
    if (mode === "fail") throw new Error("Simulated failure");
    return { done: "two" };
  },
});

const app = defineWorkflow({
  name: "Resume Test",
  steps: [toolStep("one", stepOne), toolStep("two", stepTwo)],
});

const registry = new ToolRegistry();
app.tools.forEach((t) => registry.register(t));

const runner = new AgentWorkflowRunner({
  runtime: new OmegaRuntime({ tools: registry }),
  durability: "sync",
  onCheckpoint: (checkpoint) => saveCheckpoint(RUN_ID, checkpoint),
});

const input = { input: "test" };

try {
  let result;
  if (mode === "resume") {
    const checkpoint = await loadLatestCheckpoint(RUN_ID);
    if (!checkpoint) throw new Error("No saved checkpoint found");
    console.log("Resuming from:", checkpoint.phase, checkpoint.nextNodeIds);
    result = await runner.resume(app.workflow, input, { checkpoint });
  } else {
    result = await runner.run(app.workflow, input);
  }
  console.log("Finished with status:", result.status);
} catch (error) {
  console.log("Run stopped:", error.message);
}