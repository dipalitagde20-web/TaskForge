import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

test("TaskForge backend integration tests", async (t) => {
  const tempDir = await mkdtemp(path.join(tmpdir(), "taskforge-test-"));

  process.env.NODE_ENV = "test";
  process.env.TASKFORGE_DB_PATH = path.join(tempDir, "test.sqlite");
  process.env.RUNS_DIR = path.join(tempDir, "runs");

  const { default: app } = await import("../src/app.js");
  const { getDatabase, closeDatabase } =
    await import("../src/database/database.js");

  const server = createServer(app);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const BASE = `http://127.0.0.1:${address.port}`;

  async function request(route, options = {}) {
    const response = await fetch(`${BASE}${route}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });

    const data = await response.json();
    return { response, data };
  }

  async function waitForRun(id) {
    const deadline = Date.now() + 30000;

    while (Date.now() < deadline) {
      const { data } = await request(`/api/runs/${id}`);

      if (["succeeded", "failed", "waiting"].includes(data.data?.status)) {
        return data.data;
      }

      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    throw new Error(`Workflow ${id} did not finish within 30 seconds`);
  }

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase();
    await rm(tempDir, { recursive: true, force: true });
  });

  await t.test("Health and root endpoints", async () => {
    const health = await request("/api/health");
    assert.equal(health.response.status, 200);
    assert.equal(health.data.data.status, "healthy");

    const root = await request("/");
    assert.equal(root.response.status, 200);
    assert.equal(root.data.data.application, "TaskForge");
  });

  await t.test("Unknown routes and CORS protection", async () => {
    const missing = await request("/unknown-route");
    assert.equal(missing.response.status, 404);

    const blocked = await request("/api/health", {
      headers: { Origin: "https://unapproved.example" },
    });
    assert.equal(blocked.response.status, 403);
  });

  await t.test("Issue validation and creation", async () => {
    const invalid = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({ title: "   " }),
    });
    assert.equal(invalid.response.status, 400);

    const badPriority = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({ title: "Test", priority: "urgent" }),
    });
    assert.equal(badPriority.response.status, 400);

    const badLabels = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({ title: "Test", labels: "bug" }),
    });
    assert.equal(badLabels.response.status, 400);

    const created = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({
        repo: "test/repository",
        number: 7001,
        title: "Fix login authentication bug",
        body: "Users cannot log in",
        priority: "medium",
        labels: ["bug", "authentication"],
      }),
    });

    assert.equal(created.response.status, 201);
    assert.ok(created.data.data.id);
    assert.deepEqual(created.data.data.labels, ["bug", "authentication"]);

    const duplicate = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({
        repo: "test/repository",
        number: 7001,
        title: "Duplicate issue",
      }),
    });
    assert.equal(duplicate.response.status, 409);

    const filtered = await request("/api/issues?search=authentication");
    assert.ok(filtered.data.data.some(
      (issue) => issue.id === created.data.data.id
    ));

    const listed = await request("/api/issues");
    assert.ok(listed.data.data.length >= 1);

    const agents = await request("/api/agents");
    assert.equal(agents.response.status, 200);
    assert.equal(agents.data.data.length, 5);

    return created.data.data.id;
  });

  let successfulIssueId;

  await t.test("Demo issue import is repeatable", async () => {
    const first = await request("/api/issues/demo", { method: "POST" });
    const second = await request("/api/issues/demo", { method: "POST" });

    assert.equal(first.response.status, 200);
    assert.equal(first.data.data.imported, 5);
    assert.equal(second.data.data.imported, 0);
  });

  await t.test("Workflow validation and missing issue handling", async () => {
    const missingId = await request("/api/runs", {
      method: "POST",
      body: JSON.stringify({}),
    });
    assert.equal(missingId.response.status, 400);

    const unknownIssue = await request("/api/runs", {
      method: "POST",
      body: JSON.stringify({ issueId: "missing-issue" }),
    });
    assert.equal(unknownIssue.response.status, 404);

    const invalidRetries = await request("/api/runs", {
      method: "POST",
      body: JSON.stringify({
        issueId: "missing-issue",
        failuresBeforeSuccess: 4,
      }),
    });
    assert.equal(invalidRetries.response.status, 404);
  });

  await t.test("Workflow succeeds after checkpoint-based retry", async () => {
    const issue = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({
        title: "Fix authentication login failure",
        body: "Login crashes during authentication",
        priority: "high",
      }),
    });

    successfulIssueId = issue.data.data.id;

    const created = await request("/api/runs", {
      method: "POST",
      body: JSON.stringify({
        issueId: successfulIssueId,
        failuresBeforeSuccess: 1,
      }),
    });

    assert.equal(created.response.status, 202);

    const run = await waitForRun(created.data.data.id);

    assert.equal(run.status, "succeeded");
    assert.equal(run.retry_count, 1);
    assert.equal(run.error, null);

    const agentsAfterSuccess = await request("/api/agents");
    const assignmentAfterSuccess = agentsAfterSuccess.data.data.find(
      (agent) => agent.id === "assignment-agent"
    );
    assert.equal(assignmentAfterSuccess.status, "idle");
    assert.equal(assignmentAfterSuccess.current_issue_id, null);

    const checkpoints = await request(
      `/api/runs/${run.id}/checkpoints`
    );
    assert.equal(checkpoints.response.status, 200);
    assert.ok(checkpoints.data.data.length > 0);

    const events = await request(`/api/runs/${run.id}`);
    assert.ok(events.data.data.events.some(
      (event) => event.event_type === "workflow.retrying"
    ));

    const completedIssue = await request("/api/issues?status=completed");
    assert.ok(completedIssue.data.data.some(
      (item) => item.id === successfulIssueId
    ));

    const resume = await request(`/api/runs/${run.id}/resume`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    assert.equal(resume.response.status, 409);
  });

  await t.test("Retry exhaustion creates a dead-letter record", async () => {
    const issue = await request("/api/issues", {
      method: "POST",
      body: JSON.stringify({
        title: "Simulated permanent execution failure",
        body: "Testing retry exhaustion",
      }),
    });

    const created = await request("/api/runs", {
      method: "POST",
      body: JSON.stringify({
        issueId: issue.data.data.id,
        failuresBeforeSuccess: 3,
      }),
    });

    assert.equal(created.response.status, 202);

    const run = await waitForRun(created.data.data.id);

    assert.equal(run.status, "failed");
    assert.equal(run.retry_count, 2);

    const agentsAfterFailure = await request("/api/agents");
    const assignmentAfterFailure = agentsAfterFailure.data.data.find(
      (agent) => agent.id === "assignment-agent"
    );
    assert.equal(assignmentAfterFailure.status, "idle");
    assert.equal(assignmentAfterFailure.current_issue_id, null);

    const deadLetters = await request("/api/dead-letters");
    const record = deadLetters.data.data.find(
      (item) => item.run_id === run.id
    );

    assert.ok(record);
    assert.equal(record.status, "pending");
    assert.equal(record.attempt_count, 2);
  });

  await t.test("Approvals, overview and audit history", async () => {
    const db = getDatabase();
    const run = db.prepare(
      "SELECT id FROM workflow_runs WHERE issue_id = ? AND status = 'succeeded'"
    ).get(successfulIssueId);

    assert.ok(run);

    const approvalId = randomUUID();

    db.prepare(`
      INSERT INTO approvals (id, run_id, issue_id)
      VALUES (?, ?, ?)
    `).run(approvalId, run.id, successfulIssueId);

    const pending = await request("/api/approvals?status=pending");
    assert.ok(pending.data.data.some((item) => item.id === approvalId));

    const invalidDecision = await request(
      `/api/approvals/${approvalId}/decision`,
      {
        method: "POST",
        body: JSON.stringify({ status: "maybe" }),
      }
    );
    assert.equal(invalidDecision.response.status, 400);

    const approved = await request(
      `/api/approvals/${approvalId}/decision`,
      {
        method: "POST",
        body: JSON.stringify({ status: "approved" }),
      }
    );
    assert.equal(approved.response.status, 200);
    assert.equal(approved.data.data.status, "approved");

    const overview = await request("/api/overview");
    assert.equal(overview.response.status, 200);
    assert.ok(overview.data.data.totalAgents >= 5);
    assert.ok(overview.data.data.completedWorkflows >= 1);
    assert.ok(overview.data.data.failedWorkflows >= 1);

    const history = await request("/api/history");
    assert.equal(history.response.status, 200);
    assert.ok(history.data.data.length > 0);

    const runs = await request("/api/runs");
    assert.equal(runs.response.status, 200);
    assert.ok(runs.data.data.length >= 2);
  });
});
