import { executeWorkflow } from "./workflowService.js";
import { getDatabase } from "../database/database.js";
import { loadLatestCheckpoint } from "../persistence/checkpointStore.js";

function addEvent(db, runId, type, message, data = {}) {
  db.prepare(`
    INSERT INTO workflow_events (run_id, event_type, message, data_json)
    VALUES (?, ?, ?, ?)
  `).run(runId, type, message, JSON.stringify(data));
}

export async function runWorkflowWithRetries(runId, options = {}) {
  const db = getDatabase();
  let resume = Boolean(options.resume);

  while (true) {
    let result;

    try {
      result = await executeWorkflow(runId, { resume });
    } catch (error) {
      result = { status: "failed", error: error.message };
    }

    const run = db.prepare(
      "SELECT * FROM workflow_runs WHERE id = ?"
    ).get(runId);

    if (!run) throw new Error("Workflow run not found: " + runId);

    if (result?.status === "succeeded" || run.status === "succeeded") {
      return result;
    }

    if (run.status === "waiting") return result;

    const attempts = Number(run.retry_count || 0);
    const maximum = Number(run.max_retries ?? 2);

    if (attempts < maximum) {
      const nextAttempt = attempts + 1;
      const checkpoint = await loadLatestCheckpoint(runId);

      db.prepare(`
        UPDATE workflow_runs
        SET status = 'queued',
            retry_count = ?,
            error = NULL,
            completed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(nextAttempt, runId);

      addEvent(
        db, runId, "workflow.retrying",
        `Retry ${nextAttempt} of ${maximum} scheduled`,
        { attempt: nextAttempt, checkpointAvailable: Boolean(checkpoint) }
      );

      resume = Boolean(checkpoint);
      continue;
    }

    const errorMessage =
      result?.error || run.error || "Retry limit exhausted";
    const deadLetterId = "dlq-" + runId;

    db.prepare(`
      INSERT INTO dead_letter_queue
        (id, run_id, issue_id, payload_json, error, attempt_count)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        error = excluded.error,
        attempt_count = excluded.attempt_count,
        status = 'pending'
    `).run(
      deadLetterId,
      runId,
      run.issue_id,
      JSON.stringify({ runId, issueId: run.issue_id }),
      errorMessage,
      attempts
    );

    db.prepare(`
      UPDATE workflow_runs
      SET status = 'failed',
          error = ?,
          completed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(errorMessage, runId);

    addEvent(
      db, runId, "workflow.dead_lettered",
      "Retry limit exhausted. Workflow moved to dead-letter queue.",
      { deadLetterId, attempts, error: errorMessage }
    );

    db.prepare(`
      INSERT INTO audit_logs
        (actor, action, entity_type, entity_id, details_json)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      "system", "workflow_dead_lettered", "workflow_run",
      runId, JSON.stringify({ deadLetterId, attempts, error: errorMessage })
    );

    console.error("[TaskForge] Developer notification required:", runId, errorMessage);

    return {
      status: "failed",
      error: errorMessage,
      deadLetterId,
      attempts
    };
  }
}
