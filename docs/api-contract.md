# TaskForge API Contract

## Base URL

`/api`

## Proposed endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | /api/health | Check whether the backend is running |
| GET | /api/issues | List imported issues |
| GET | /api/agents | List agents and their status |
| GET | /api/runs | List workflow runs |
| GET | /api/runs/:id | View a workflow run |
| POST | /api/runs | Start a workflow run |
| GET | /api/runs/:id/checkpoints | List saved checkpoints |
| POST | /api/runs/:id/resume | Resume an interrupted run |

## Response format

Successful responses:

```json
{
  "success": true,
  "data": []
}
```

Error responses:

```json
{
  "success": false,
  "error": {
    "message": "Description of the error"
  }
}
```

## Team agreement

- The frontend developer builds the dashboard using this contract.
- The backend developer implements the endpoints.
- Both developers review changes to this contract before integration.
- These endpoints are proposed and may change during development.
-
