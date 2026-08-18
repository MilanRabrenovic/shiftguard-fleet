-- Live Evidence Lab: graph-backed aliases, temporal snapshots, observations,
-- judge-owned runs, and human-reviewed custom sandbox drafts.

CREATE TABLE AssetAliases (
  tenant_id STRING(128) NOT NULL,
  alias_normalized STRING(128) NOT NULL,
  asset_id STRING(64) NOT NULL,
  display_alias STRING(128) NOT NULL
) PRIMARY KEY (tenant_id, alias_normalized);

CREATE INDEX AssetAliasesByAsset ON AssetAliases(tenant_id, asset_id);

CREATE TABLE InformationalObservations (
  observation_id STRING(128) NOT NULL,
  tenant_id STRING(128) NOT NULL,
  run_id STRING(128) NOT NULL,
  event_id STRING(128) NOT NULL,
  observation_json STRING(MAX) NOT NULL
) PRIMARY KEY (observation_id);

CREATE INDEX InformationalObservationsByRun ON InformationalObservations(tenant_id, run_id, observation_id);

CREATE TABLE ConfigurationSnapshots (
  snapshot_id STRING(128) NOT NULL,
  tenant_id STRING(128) NOT NULL,
  run_id STRING(128) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  as_of_occurred_at TIMESTAMP,
  snapshot_json STRING(MAX) NOT NULL
) PRIMARY KEY (snapshot_id);

CREATE INDEX ConfigurationSnapshotsByRun ON ConfigurationSnapshots(tenant_id, run_id, created_at DESC);

CREATE TABLE JudgeRuns (
  run_id STRING(128) NOT NULL,
  tenant_id STRING(128) NOT NULL,
  session_id_hash STRING(128) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  expires_at TIMESTAMP NOT NULL
) PRIMARY KEY (run_id);

CREATE INDEX JudgeRunsBySession ON JudgeRuns(session_id_hash, expires_at DESC);

CREATE TABLE CustomSandboxes (
  sandbox_id STRING(128) NOT NULL,
  session_id_hash STRING(128) NOT NULL,
  status STRING(32) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  sandbox_json STRING(MAX) NOT NULL
) PRIMARY KEY (sandbox_id);

CREATE INDEX CustomSandboxesBySession ON CustomSandboxes(session_id_hash, expires_at DESC);
