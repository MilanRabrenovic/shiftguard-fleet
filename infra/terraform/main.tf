locals {
  name = "shadow-moc"
}

resource "google_storage_bucket" "artifacts" {
  name                        = "${var.project_id}-shadow-moc-artifacts"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = false
  lifecycle_rule {
    condition { age = 1 }
    action { type = "Delete" }
  }
}

resource "google_pubsub_topic" "investigations" { name = "${local.name}-investigations" }
resource "google_pubsub_topic" "dead_letter" { name = "${local.name}-dead-letter" }

resource "google_service_account" "api" {
  account_id   = "shadow-moc-api"
  display_name = "Shadow MOC web/API"
}

resource "google_service_account" "worker" {
  account_id   = "shadow-moc-worker"
  display_name = "Shadow MOC investigation worker"
}

resource "google_service_account" "pubsub_push" {
  account_id   = "shadow-moc-pubsub-push"
  display_name = "Shadow MOC Pub/Sub push invoker"
}

resource "google_spanner_database" "application" {
  instance            = var.spanner_instance
  name                = var.spanner_database
  database_dialect    = "GOOGLE_STANDARD_SQL"
  ddl = concat(
    [for statement in split(";\n", file("${path.module}/../migrations/001_initial.sql")) : trimspace(statement) if trimspace(statement) != ""],
    [for statement in split(";\n", file("${path.module}/../migrations/002_durable_runtime.sql")) : trimspace(statement) if trimspace(statement) != ""],
    [for statement in split(";\n", file("${path.module}/../migrations/003_live_evidence_lab.sql")) : trimspace(statement) if trimspace(statement) != ""]
  )
  deletion_protection = true
  lifecycle { prevent_destroy = true }
}

resource "google_cloud_run_v2_service" "api" {
  name     = "${local.name}-api"
  location = var.region
  template {
    service_account = google_service_account.api.email
    scaling { max_instance_count = 3 }
    containers {
      image = var.container_image
      env { name = "SHADOW_MOC_MODE" value = "live" }
      env { name = "GOOGLE_CLOUD_PROJECT" value = var.project_id }
      env { name = "GOOGLE_CLOUD_LOCATION" value = var.vertex_location }
      env { name = "GOOGLE_GENAI_USE_VERTEXAI" value = "TRUE" }
      env { name = "SHADOW_MOC_SPANNER_INSTANCE" value = var.spanner_instance }
      env { name = "SHADOW_MOC_SPANNER_DATABASE" value = var.spanner_database }
      env { name = "SHADOW_MOC_ARTIFACT_BUCKET" value = google_storage_bucket.artifacts.name }
      env { name = "SHADOW_MOC_PUBSUB_TOPIC" value = google_pubsub_topic.investigations.name }
      env {
        name = "SHADOW_MOC_JUDGE_ACCESS_CODE"
        value_source { secret_key_ref { secret = var.judge_access_code_secret_id version = "latest" } }
      }
      env {
        name = "SHADOW_MOC_SESSION_SECRET"
        value_source { secret_key_ref { secret = var.session_secret_id version = "latest" } }
      }
      env { name = "SHADOW_MOC_CUSTOM_SANDBOX_ENABLED" value = "false" }
      env { name = "SHADOW_MOC_MODEL_ARMOR_TEMPLATE" value = var.model_armor_template }
      env { name = "SHADOW_MOC_MODEL_ARMOR_LOCATION" value = var.model_armor_location }
      startup_probe {
        http_get { path = "/readyz" }
        initial_delay_seconds = 3
      }
    }
  }
}

resource "google_cloud_run_v2_service" "worker" {
  name     = "${local.name}-worker"
  location = var.region
  template {
    service_account = google_service_account.worker.email
    scaling { max_instance_count = 3 }
    containers {
      image = var.worker_image
      env { name = "GOOGLE_CLOUD_PROJECT" value = var.project_id }
      env { name = "GOOGLE_CLOUD_LOCATION" value = var.vertex_location }
      env { name = "GOOGLE_GENAI_USE_VERTEXAI" value = "TRUE" }
      env { name = "SHADOW_MOC_SPANNER_INSTANCE" value = var.spanner_instance }
      env { name = "SHADOW_MOC_SPANNER_DATABASE" value = var.spanner_database }
      env { name = "SHADOW_MOC_ARTIFACT_BUCKET" value = google_storage_bucket.artifacts.name }
      env { name = "SHADOW_MOC_MODEL_ARMOR_TEMPLATE" value = var.model_armor_template }
      env { name = "SHADOW_MOC_MODEL_ARMOR_LOCATION" value = var.model_armor_location }
      dynamic "env" {
        for_each = var.google_chat_webhook_secret_id == "" ? [] : [var.google_chat_webhook_secret_id]
        content {
          name = "SHADOW_MOC_GOOGLE_CHAT_WEBHOOK"
          value_source {
            secret_key_ref {
              secret  = env.value
              version = "latest"
            }
          }
        }
      }
      startup_probe {
        http_get { path = "/readyz" }
        initial_delay_seconds = 3
      }
    }
  }
}

resource "google_pubsub_subscription" "worker_push" {
  name                    = "${local.name}-worker-push"
  topic                   = google_pubsub_topic.investigations.name
  enable_message_ordering = true
  push_config {
    push_endpoint = "${google_cloud_run_v2_service.worker.uri}/internal/pubsub/investigations"
    oidc_token { service_account_email = google_service_account.pubsub_push.email }
  }
  dead_letter_policy {
    dead_letter_topic     = google_pubsub_topic.dead_letter.id
    max_delivery_attempts = 5
  }
}

resource "google_cloud_run_v2_service_iam_member" "public_api" {
  name     = google_cloud_run_v2_service.api.name
  location = google_cloud_run_v2_service.api.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "pubsub_can_invoke_worker" {
  name     = google_cloud_run_v2_service.worker.name
  location = google_cloud_run_v2_service.worker.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.pubsub_push.email}"
}

resource "google_storage_bucket_iam_member" "api_storage" {
  bucket = google_storage_bucket.artifacts.name
  role   = "roles/storage.objectUser"
  member  = "serviceAccount:${google_service_account.api.email}"
}

resource "google_project_iam_member" "api_pubsub" {
  project = var.project_id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${google_service_account.api.email}"
}

resource "google_project_iam_member" "api_spanner" {
  project = var.project_id
  role    = "roles/spanner.databaseUser"
  member  = "serviceAccount:${google_service_account.api.email}"
}

resource "google_secret_manager_secret_iam_member" "api_judge_access_code" {
  project   = var.project_id
  secret_id = var.judge_access_code_secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

resource "google_secret_manager_secret_iam_member" "api_session_secret" {
  project   = var.project_id
  secret_id = var.session_secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

resource "google_storage_bucket_iam_member" "worker_storage" {
  bucket = google_storage_bucket.artifacts.name
  role   = "roles/storage.objectViewer"
  member  = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_project_iam_member" "worker_spanner" {
  project = var.project_id
  role    = "roles/spanner.databaseUser"
  member  = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_project_iam_member" "worker_vertex" {
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_project_iam_member" "worker_model_armor" {
  count   = var.model_armor_template == "" ? 0 : 1
  project = var.project_id
  role    = "roles/modelarmor.user"
  member  = "serviceAccount:${google_service_account.worker.email}"
}

resource "google_secret_manager_secret_iam_member" "worker_google_chat_webhook" {
  count     = var.google_chat_webhook_secret_id == "" ? 0 : 1
  project   = var.project_id
  secret_id = var.google_chat_webhook_secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.worker.email}"
}

# Pub/Sub must mint the OIDC token carried by the push subscription. New projects
# normally grant this through the Pub/Sub service agent role; this explicit binding
# keeps the integration reproducible for older project configurations.
data "google_project" "current" { project_id = var.project_id }

resource "google_project_iam_member" "pubsub_token_creator" {
  project = var.project_id
  role    = "roles/iam.serviceAccountTokenCreator"
  member  = "serviceAccount:service-${data.google_project.current.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
}

resource "google_pubsub_topic_iam_member" "pubsub_can_publish_dead_letters" {
  topic  = google_pubsub_topic.dead_letter.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:service-${data.google_project.current.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
}

resource "google_pubsub_subscription_iam_member" "pubsub_can_forward_messages" {
  subscription = google_pubsub_subscription.worker_push.name
  role         = "roles/pubsub.subscriber"
  member       = "serviceAccount:service-${data.google_project.current.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
}

output "public_url" { value = google_cloud_run_v2_service.api.uri }
output "artifact_registry" { value = "${var.region}-docker.pkg.dev/${var.project_id}/shadow-moc" }
