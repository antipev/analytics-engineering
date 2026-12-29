# Analytics Engineering — XKCD, Jaffle Shop and Subscription B2B

Three domains, one warehouse: Dagster orchestrates XKCD ingestion and seeded CSV loads for Jaffle Shop and Subscription B2B into MotherDuck, dbt builds and tests the models, Malloy defines the semantic layer, and Credible and Publisher expose it to people and agents. Nothing runs while idle; Cloud Scheduler wakes a scale-to-zero Cloud Run service once a month.

[![Analytics engineering architecture, version 5](PICTURES/analytics-architecture-v5.svg)](https://antipev.github.io/analytics-engineering/)

*Architecture, version 5 — sources → ingest → land → transform → isolate domains → define semantics → explore. Three logical datamarts — Comics, Jaffle Shop USS and Subscription B2B dimensional — sit over shared MotherDuck marts. Click the diagram to open the interactive page and hover, tap or tab to any component for its description.*

Open the [interactive diagram](https://antipev.github.io/analytics-engineering/), then start at **[PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md)** for the architecture, orchestration, CI/CD and validation evidence, or **[REPOSITORY_MAP.md](REPOSITORY_MAP.md)** for the file-by-file inventory.
