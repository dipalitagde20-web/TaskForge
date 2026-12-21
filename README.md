# TaskForge
Autonomous agents. Intelligent task management.**

A multi-agent platform for the Night Shift Hackathon that turns GitHub issues into prioritized tasks, coordinates agent workflows, and makes progress visible from a single dashboard.

## The problem

When a development team goes offline, automated work can stall. Issues still need to be classified and prioritized, agents need clear assignments, and interrupted workflows need a way to resume without losing progress.

## Our solution

TaskForge is designed to coordinate specialized agents that triage issues, prioritize tasks, and track workflow execution. Checkpoints record progress so an interrupted run can resume from its last completed stage. A central dashboard gives developers a place to review decisions and outcomes.

## Key features

| Feature | Purpose |
| --- | --- |
| GitHub integration | Import repository issues for triage |
| Smart triage | Classify issues and recommend priorities |
| Agent coordination | Assign tasks to specialized agents |
| Checkpoint recovery | Resume interrupted workflows from saved progress |
| Activity dashboard | View task status and agent activity |
| Execution history | Review previous runs and their outcomes |

## System architecture

```mermaid
flowchart TD
    A[GitHub issues] --> B[TaskForge backend]
    B --> C[Triage and prioritization]
    C --> D[Agent orchestrator]
    D --> E[Specialized agents]
    D --> F[Checkpoint store]
    F --> D
    E --> G[Execution history]
    G --> H[React dashboard]
    D --> H
```

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React |
| Backend | Node.js and Express |
| Integration | GitHub API |
| Code quality | SonarQube |
| CI/CD | GitHub Actions |
| Version control | Git and GitHub |

## Project structure

```text
taskforge/
├── frontend/             # Dashboard and user interface
├── backend/              # APIs and agent orchestration
├── docs/
│   ├── api-contract.md   # Shared API specifications
│   └── architecture.md   # System design
├── .github/
│   └── workflows/        # CI/CD workflows
├── .gitignore
└── README.md
```

## Demo plan

1. Import a sample set of GitHub issues.
2. Show issue classifications and recommended priorities.
3. Start a workflow and monitor agent activity.
4. Interrupt the workflow and resume it from a saved checkpoint.
5. Review the execution history and final task statuses.

## Getting started

### Prerequisites

- Node.js and npm
- Git
- A GitHub account

Setup instructions will be added as the frontend and backend are integrated and tested.

## Team workflow

| Branch | Purpose |
| --- | --- |
| `main` | Integrated, stable application |
| `feature/frontend` | Dashboard and user interface |
| `feature/backend` | APIs and agent workflows |

Both developers agree on the API contract before integrating their work. Changes are reviewed and tested through pull requests before merging into `main`.

## Project status

TaskForge is under development for the Night Shift Hackathon. The features, architecture, and demo plan describe the intended scope. This README will be updated with verified results, setup instructions, and known limitations as development progresses.
