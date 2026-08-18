CREATE TABLE Assets (
  asset_id STRING(64) NOT NULL,
  display_name STRING(256) NOT NULL,
  asset_type STRING(64) NOT NULL
) PRIMARY KEY (asset_id);

CREATE TABLE Assumptions (
  assumption_id STRING(64) NOT NULL,
  title STRING(512) NOT NULL,
  required_pump_id STRING(64) NOT NULL,
  required_setpoint STRING(64) NOT NULL
) PRIMARY KEY (assumption_id);

CREATE TABLE Dependencies (
  source_entity STRING(64) NOT NULL,
  destination_entity STRING(64) NOT NULL,
  relation STRING(64) NOT NULL
) PRIMARY KEY (source_entity, destination_entity, relation);

CREATE TABLE EvidenceArtifacts (
  artifact_id STRING(64) NOT NULL,
  assumption_id STRING(64) NOT NULL,
  location STRING(256) NOT NULL,
  excerpt STRING(MAX) NOT NULL,
  checksum STRING(128) NOT NULL,
  version STRING(64),
  effective_date DATE
) PRIMARY KEY (artifact_id);

CREATE PROPERTY GRAPH ShadowMocGraph
  NODE TABLES (
    Assets KEY (asset_id) LABEL Asset PROPERTIES (asset_id, display_name, asset_type),
    Assumptions KEY (assumption_id) LABEL Assumption PROPERTIES (assumption_id, title, required_pump_id, required_setpoint)
  )
  EDGE TABLES (
    Dependencies KEY (source_entity, destination_entity, relation)
      SOURCE KEY (source_entity) REFERENCES Assets (asset_id)
      DESTINATION KEY (destination_entity) REFERENCES Assumptions (assumption_id)
      LABEL DEPENDS_ON PROPERTIES (relation)
  );
