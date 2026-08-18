-- Durable runtime records. JSON payloads preserve the immutable domain contracts;
-- selected relational columns support idempotency and indexed operational reads.

CREATE TABLE OperationalEvents (
  tenant_id STRING(128) NOT NULL,
  run_id STRING(128) NOT NULL,
  idempotency_key STRING(256) NOT NULL,
  event_id STRING(128) NOT NULL,
  occurred_at TIMESTAMP NOT NULL,
  publish_state STRING(16) NOT NULL,
  envelope_json STRING(MAX) NOT NULL,
  created_at TIMESTAMP NOT NULL
) PRIMARY KEY (tenant_id, run_id, idempotency_key);

CREATE UNIQUE INDEX OperationalEventsByEventId ON OperationalEvents(event_id);

CREATE TABLE Investigations (
  investigation_id STRING(128) NOT NULL,
  event_id STRING(128) NOT NULL,
  tenant_id STRING(128) NOT NULL,
  run_id STRING(128) NOT NULL,
  status STRING(32) NOT NULL,
  finding_id STRING(128),
  case_id STRING(128),
  created_at TIMESTAMP NOT NULL,
  completed_at TIMESTAMP,
  investigation_json STRING(MAX) NOT NULL
) PRIMARY KEY (investigation_id);

CREATE UNIQUE INDEX InvestigationsByEventId ON Investigations(event_id);
CREATE INDEX InvestigationsByRun ON Investigations(tenant_id, run_id, created_at DESC);

CREATE TABLE InvestigationSteps (
  investigation_id STRING(128) NOT NULL,
  step_id STRING(128) NOT NULL,
  occurred_at TIMESTAMP NOT NULL,
  step_json STRING(MAX) NOT NULL
) PRIMARY KEY (investigation_id, step_id);

CREATE TABLE OperationalChanges (
  change_id STRING(128) NOT NULL,
  tenant_id STRING(128) NOT NULL,
  run_id STRING(128) NOT NULL,
  event_id STRING(128) NOT NULL,
  occurred_at TIMESTAMP NOT NULL,
  change_json STRING(MAX) NOT NULL
) PRIMARY KEY (change_id);

CREATE INDEX OperationalChangesByRun ON OperationalChanges(tenant_id, run_id, occurred_at DESC);

CREATE TABLE FindingRevisions (
  finding_id STRING(128) NOT NULL,
  investigation_id STRING(128) NOT NULL,
  case_id STRING(128),
  state STRING(32) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  finding_json STRING(MAX) NOT NULL
) PRIMARY KEY (finding_id);

CREATE INDEX FindingRevisionsByInvestigation ON FindingRevisions(investigation_id, created_at DESC);

CREATE TABLE ReviewCases (
  case_id STRING(128) NOT NULL,
  tenant_id STRING(128) NOT NULL,
  run_id STRING(128) NOT NULL,
  status STRING(32) NOT NULL,
  current_finding_id STRING(128) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL,
  case_json STRING(MAX) NOT NULL
) PRIMARY KEY (case_id);

CREATE INDEX ReviewCasesByRun ON ReviewCases(tenant_id, run_id, status, updated_at DESC);
