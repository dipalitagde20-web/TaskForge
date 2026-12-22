import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(currentDir, "../..");

export const databasePath = process.env.TASKFORGE_DB_PATH
  ? path.resolve(process.env.TASKFORGE_DB_PATH)
  : path.resolve(projectDir, "../runs/taskforge.sqlite");

let database;

export function getDatabase() {
  if (database) return database;

  mkdirSync(path.dirname(databasePath), { recursive: true });

  database = new DatabaseSync(databasePath);

  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS issues (
      id TEXT PRIMARY KEY,
      repo TEXT NOT NULL DEFAULT 'local',
      number INTEGER,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'open'
        CHECK (state IN ('open', 'closed')),
      category TEXT,
      priority TEXT NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high', 'critical')),
      task_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (task_status IN (
          'pending', 'triaged', 'assigned',
          'in_progress', 'blocked', 'completed', 'failed'
        )),
      assignee_agent_id TEXT,
      html_url TEXT,
      author TEXT,
      labels_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (repo, number)
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'idle'
        CHECK (status IN ('idle', 'running', 'blocked', 'error', 'offline')),
      current_issue_id TEXT,
      last_active_at TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id TEXT PRIMARY KEY,
      issue_id TEXT,
      workflow_name TEXT NOT NULL DEFAULT 'TaskForge Workflow',
      status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN (
          'queued', 'running', 'waiting',
          'succeeded', 'failed', 'cancelled'
        )),
      current_step TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 2,
      input_json TEXT NOT NULL DEFAULT '{}',
      output_json TEXT,
      checkpoint_json TEXT,
      error TEXT,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS workflow_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      agent_id TEXT,
      message TEXT NOT NULL,
      data_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      issue_id TEXT,
      requested_by TEXT NOT NULL DEFAULT 'system',
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
      reason TEXT,
      decided_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      decided_at TEXT,
      FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dead_letter_queue (
      id TEXT PRIMARY KEY,
      run_id TEXT,
      issue_id TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      error TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'retried', 'resolved', 'discarded')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_issues_task_status
      ON issues(task_status);

    CREATE INDEX IF NOT EXISTS idx_issues_priority
      ON issues(priority);

    CREATE INDEX IF NOT EXISTS idx_workflow_runs_status
      ON workflow_runs(status);

    CREATE INDEX IF NOT EXISTS idx_workflow_events_run
      ON workflow_events(run_id, created_at);

    CREATE INDEX IF NOT EXISTS idx_approvals_status
      ON approvals(status);

    CREATE INDEX IF NOT EXISTS idx_dlq_status
      ON dead_letter_queue(status);

    CREATE INDEX IF NOT EXISTS idx_audit_created
      ON audit_logs(created_at);
  `);

  const seedAgent = database.prepare(`
    INSERT OR IGNORE INTO agents (id, name, role)
    VALUES (?, ?, ?)
  `);

  const defaultAgents = [
    ["triage-agent", "Triage Agent", "triage"],
    ["priority-agent", "Priority Agent", "priority"],
    ["assignment-agent", "Assignment Agent", "assignment"],
    ["execution-agent", "Execution Agent", "execution"],
    ["validation-agent", "Validation Agent", "validation"],
  ];

  for (const agent of defaultAgents) {
    seedAgent.run(...agent);
  }

  return database;
}

export function closeDatabase() {
  if (database) {
    database.close();
    database = undefined;
  }
}
