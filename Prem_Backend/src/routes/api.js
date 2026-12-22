import { Router } from "express";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { getDatabase } from "../database/database.js";
import { runWorkflowWithRetries } from "../services/retryManager.js";
import { listGitHubRepos, listGitHubIssues } from "../services/githubService.js";

const router = Router();
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const RUNS_DIR = process.env.RUNS_DIR || path.resolve(currentDir, "../../../runs");

function json(value, fallback = {}) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function issueView(row) {
  return { ...row, labels: json(row.labels_json, []) };
}

function runView(row) {
  return {
    ...row,
    input: json(row.input_json),
    output: json(row.output_json, null),
    checkpoint: json(row.checkpoint_json, null),
  };
}

function audit(db, action, entityType, entityId, details = {}) {
  db.prepare(`
    INSERT INTO audit_logs
      (actor, action, entity_type, entity_id, details_json)
    VALUES (?, ?, ?, ?, ?)
  `).run("system", action, entityType, entityId, JSON.stringify(details));
}

// HEALTH
router.get("/health", (req, res) => {
  try {
    const db = getDatabase();
    db.prepare("SELECT 1").get();

    res.json({
      success: true,
      data: {
        status: "healthy",
        application: "TaskForge",
        service: "Backend",
        database: "connected",
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      error: { message: error.message },
    });
  }
});

// DASHBOARD OVERVIEW
router.get("/overview", (req, res) => {
  const db = getDatabase();

  const count = (table, condition = "") =>
    db.prepare(`SELECT COUNT(*) AS total FROM ${table} ${condition}`).get().total;

  res.json({
    success: true,
    data: {
      issues: count("issues"),
      openIssues: count("issues", "WHERE state = 'open'"),
      completedIssues: count("issues", "WHERE task_status = 'completed'"),
      activeAgents: count("agents", "WHERE status = 'running'"),
      totalAgents: count("agents"),
      runningWorkflows: count("workflow_runs", "WHERE status = 'running'"),
      completedWorkflows: count("workflow_runs", "WHERE status = 'succeeded'"),
      failedWorkflows: count("workflow_runs", "WHERE status = 'failed'"),
      pendingApprovals: count("approvals", "WHERE status = 'pending'"),
      deadLetters: count("dead_letter_queue", "WHERE status = 'pending'"),
    },
  });
});

// ISSUES
router.get("/issues", (req, res) => {
  const db = getDatabase();
  const { status, priority, search } = req.query;

  let sql = "SELECT * FROM issues WHERE 1=1";
  const params = [];

  if (status) {
    sql += " AND task_status = ?";
    params.push(status);
  }

  if (priority) {
    sql += " AND priority = ?";
    params.push(priority);
  }

  if (search) {
    sql += " AND (title LIKE ? OR body LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }

  sql += " ORDER BY updated_at DESC LIMIT 200";

  const issues = db.prepare(sql).all(...params);

  res.json({
    success: true,
    data: issues.map(issueView),
  });
});

// IMPORT DEMO ISSUES
router.post("/issues/demo", (req, res) => {
  const db = getDatabase();

  const samples = [
    {
      number: 101,
      title: "Fix login authentication failure",
      body: "Users are unable to log in after refreshing their session.",
      priority: "high",
      labels: ["bug", "authentication"],
    },
    {
      number: 102,
      title: "Improve dashboard loading speed",
      body: "The dashboard takes too long to render on large repositories.",
      priority: "medium",
      labels: ["performance", "frontend"],
    },
    {
      number: 103,
      title: "Add password reset functionality",
      body: "Users need a secure password recovery flow.",
      priority: "medium",
      labels: ["feature", "authentication"],
    },
    {
      number: 104,
      title: "Prevent SQL injection in search",
      body: "Review search queries for unsafe database input handling.",
      priority: "critical",
      labels: ["security", "bug"],
    },
    {
      number: 105,
      title: "Update documentation",
      body: "Improve the project setup and API documentation.",
      priority: "low",
      labels: ["documentation"],
    },
  ];

  const insert = db.prepare(`
    INSERT INTO issues
      (id, repo, number, title, body, priority, labels_json, author)
    VALUES (?, 'demo/taskforge', ?, ?, ?, ?, ?, 'demo-user')
    ON CONFLICT(repo, number) DO NOTHING
  `);

  let imported = 0;

  for (const issue of samples) {
    const result = insert.run(
      randomUUID(),
      issue.number,
      issue.title,
      issue.body,
      issue.priority,
      JSON.stringify(issue.labels)
    );
    imported += result.changes;
  }

  audit(db, "demo_issues_imported", "issues", null, { imported });

  res.json({
    success: true,
    data: {
      imported,
      totalSamples: samples.length,
      message: "Demo issues imported successfully",
    },
  });
});

// CREATE ISSUE
router.post("/issues", (req, res) => {
  const db = getDatabase();
  const { repo, number, title, body = "", priority = "medium", labels = [] } = req.body;

  if (!title || typeof title !== "string" || !title.trim()) {
    return res.status(400).json({
      success: false,
      error: { message: "A valid issue title is required" },
    });
  }

  if (!["low", "medium", "high", "critical"].includes(priority)) {
    return res.status(400).json({
      success: false,
      error: { message: "Invalid priority" },
    });
  }

  if (!Array.isArray(labels)) {
    return res.status(400).json({
      success: false,
      error: { message: "Labels must be an array" },
    });
  }

  const id = randomUUID();

  try {
    db.prepare(`
      INSERT INTO issues
        (id, repo, number, title, body, priority, labels_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      repo || "local",
      number ?? null,
      title.trim(),
      body,
      priority,
      JSON.stringify(labels)
    );

    audit(db, "issue_created", "issue", id);

    const issue = db.prepare("SELECT * FROM issues WHERE id = ?").get(id);

    res.status(201).json({ success: true, data: issueView(issue) });
  } catch (error) {
    res.status(409).json({
      success: false,
      error: { message: error.message },
    });
  }
});

// AGENTS
router.get("/agents", (req, res) => {
  const agents = getDatabase()
    .prepare("SELECT * FROM agents ORDER BY role")
    .all();

  res.json({ success: true, data: agents });
});

// WORKFLOW RUNS
router.get("/runs", (req, res) => {
  const runs = getDatabase()
    .prepare("SELECT * FROM workflow_runs ORDER BY created_at DESC LIMIT 200")
    .all();

  res.json({
    success: true,
    data: runs.map(runView),
  });
});


// CREATE AND START WORKFLOW
router.post("/runs", (req, res) => {
  const db = getDatabase();
  const issueId = req.body?.issueId;

  if (!issueId) {
    return res.status(400).json({
      success: false,
      error: { message: "issueId is required" }
    });
  }

  const issue = db.prepare(
    "SELECT * FROM issues WHERE id = ?"
  ).get(issueId);

  if (!issue) {
    return res.status(404).json({
      success: false,
      error: { message: "Issue not found" }
    });
  }

  const failuresBeforeSuccess = req.body?.failuresBeforeSuccess ?? 0;

  if (!Number.isInteger(failuresBeforeSuccess) ||
      failuresBeforeSuccess < 0 || failuresBeforeSuccess > 3) {
    return res.status(400).json({
      success: false,
      error: { message: "failuresBeforeSuccess must be an integer from 0 to 3" }
    });
  }

  const id = randomUUID();

  db.prepare(`
    INSERT INTO workflow_runs (id, issue_id, input_json)
    VALUES (?, ?, ?)
  `).run(id, issueId, JSON.stringify({ issueId, failuresBeforeSuccess }));

  audit(db, "workflow_created", "workflow_run", id, { issueId });

  // Execute asynchronously while the API returns the run ID.
  void runWorkflowWithRetries(id).catch((error) => {
    console.error("Workflow execution error:", error.message);
  });

  const created = db.prepare(
    "SELECT * FROM workflow_runs WHERE id = ?"
  ).get(id);

  return res.status(202).json({
    success: true,
    message: "Workflow execution started",
    data: runView(created)
  });
});

// RESUME FAILED OR WAITING WORKFLOW
router.post("/runs/:id/resume", (req, res) => {
  const db = getDatabase();

  const run = db.prepare(
    "SELECT * FROM workflow_runs WHERE id = ?"
  ).get(req.params.id);

  if (!run) {
    return res.status(404).json({
      success: false,
      error: { message: "Workflow run not found" }
    });
  }

  if (!["failed", "waiting"].includes(run.status)) {
    return res.status(409).json({
      success: false,
      error: { message: `Cannot resume workflow in ${run.status} state` }
    });
  }

  db.prepare(`
    UPDATE workflow_runs
    SET status = 'queued',

        error = NULL,
        completed_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(req.params.id);

  audit(db, "workflow_resume_requested", "workflow_run", req.params.id);

  void runWorkflowWithRetries(req.params.id, { resume: true }).catch((error) => {
    console.error("Workflow resume error:", error.message);
  });

  const updated = db.prepare(
    "SELECT * FROM workflow_runs WHERE id = ?"
  ).get(req.params.id);

  return res.status(202).json({
    success: true,
    message: "Workflow resume requested",
    data: runView(updated)
  });
});

router.get("/runs/:id/checkpoints", async (req, res, next) => {
  try {
    if (!/^[a-zA-Z0-9_-]+$/.test(req.params.id)) {
      return res.status(400).json({
        success: false,
        error: { message: "Invalid run ID" },
      });
    }

    const dir = path.join(RUNS_DIR, req.params.id, "checkpoints");

    let files;

    try {
      files = await readdir(dir);
    } catch (error) {
      if (error.code === "ENOENT") {
        return res.json({ success: true, data: [] });
      }
      throw error;
    }

    const checkpoints = await Promise.all(
      files.filter((name) => name.endsWith(".json")).map(async (name) => {
        const content = await readFile(path.join(dir, name), "utf8");
        return JSON.parse(content);
      })
    );

    res.json({ success: true, data: checkpoints });
  } catch (error) {
    next(error);
  }
});

router.get("/runs/:id", (req, res) => {
  const db = getDatabase();
  const run = db.prepare("SELECT * FROM workflow_runs WHERE id = ?").get(req.params.id);

  if (!run) {
    return res.status(404).json({
      success: false,
      error: { message: "Workflow run not found" },
    });
  }

  const events = db.prepare(`
    SELECT * FROM workflow_events
    WHERE run_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `).all(req.params.id);

  res.json({
    success: true,
    data: {
      ...runView(run),
      events: events.map((event) => ({
        ...event,
        details: json(event.data_json),
      })),
    },
  });
});

// APPROVALS
router.get("/approvals", (req, res) => {
  const status = req.query.status;
  const valid = ["pending", "approved", "rejected"];

  const approvals = status && valid.includes(status)
    ? getDatabase().prepare(
        "SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC"
      ).all(status)
    : getDatabase().prepare(
        "SELECT * FROM approvals ORDER BY created_at DESC"
      ).all();

  res.json({ success: true, data: approvals });
});

router.post("/approvals/:id/decision", (req, res) => {
  const db = getDatabase();
  const { status, decidedBy = "developer" } = req.body;

  if (!["approved", "rejected"].includes(status)) {
    return res.status(400).json({
      success: false,
      error: { message: "Decision must be approved or rejected" },
    });
  }

  const result = db.prepare(`
    UPDATE approvals
    SET status = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP
    WHERE id = ? AND status = 'pending'
  `).run(status, decidedBy, req.params.id);

  if (!result.changes) {
    return res.status(404).json({
      success: false,
      error: { message: "Pending approval not found" },
    });
  }

  audit(db, `approval_${status}`, "approval", req.params.id, { decidedBy });

  res.json({
    success: true,
    data: db.prepare("SELECT * FROM approvals WHERE id = ?").get(req.params.id),
  });
});

// DEAD LETTER QUEUE
router.get("/dead-letters", (req, res) => {
  const items = getDatabase()
    .prepare("SELECT * FROM dead_letter_queue ORDER BY created_at DESC LIMIT 200")
    .all();

  res.json({ success: true, data: items });
});

// AUDIT HISTORY
router.get("/history", (req, res) => {
  const items = getDatabase()
    .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200")
    .all();

  res.json({ success: true, data: items });
});



router.get("/github/repos", async (req, res, next) => {
  try {
    const repos = await listGitHubRepos();
    res.json({
      success: true,
      repositories: repos.map(repo => ({
        id: repo.id,
        name: repo.name,
        full_name: repo.full_name,
        private: repo.private,
        html_url: repo.html_url,
        default_branch: repo.default_branch
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.get("/github/repos/:owner/:repo/issues", async (req, res, next) => {
  try {
    const issues = await listGitHubIssues(req.params.owner, req.params.repo);
    res.json({
      success: true,
      issues: issues.filter(issue => !issue.pull_request).map(issue => ({
        number: issue.number,
        title: issue.title,
        body: issue.body || "",
        state: issue.state,
        html_url: issue.html_url,
        author: issue.user?.login || "unknown",
        labels: (issue.labels || []).map(label => label.name)
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.post("/github/sync", async (req, res, next) => {
  try {
    const { owner, repo } = req.body || {};

    if (!owner || !repo) {
      return res.status(400).json({
        success: false,
        error: "owner and repo are required"
      });
    }

    const issues = await listGitHubIssues(owner, repo);
    const db = getDatabase();
    let imported = 0;

    const insert = db.prepare(`
      INSERT OR IGNORE INTO issues
        (id, repo, number, title, body, state, priority,
         task_status, html_url, author, labels_json)
      VALUES (?, ?, ?, ?, ?, ?, 'medium', 'pending', ?, ?, ?)
    `);

    const transaction = db.transaction(() => {
      for (const issue of issues) {
        if (issue.pull_request) continue;

        const result = insert.run(
          randomUUID(),
          owner + "/" + repo,
          issue.number,
          issue.title,
          issue.body || "",
          issue.state === "closed" ? "closed" : "open",
          issue.html_url,
          issue.user?.login || "unknown",
          JSON.stringify((issue.labels || []).map(label => label.name))
        );

        imported += Number(result.changes || 0);
      }
    });

    transaction();

    res.json({
      success: true,
      repository: owner + "/" + repo,
      fetched: issues.length,
      imported
    });
  } catch (error) {
    next(error);
  }
});

export default router;
