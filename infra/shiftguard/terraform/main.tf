locals {
  name = "shiftguard"
}

resource "google_firestore_database" "operations" {
  project         = var.project_id
  name            = "shiftguard"
  location_id     = var.firestore_location
  type            = "FIRESTORE_NATIVE"
  deletion_policy = "ABANDON"
  lifecycle { prevent_destroy = true }
}

resource "google_pubsub_topic" "telemetry" {
  name = "${local.name}-telemetry"
}
resource "google_pubsub_topic" "incidents" {
  name = "${local.name}-incidents"
}
resource "google_pubsub_topic" "agent_events" {
  name = "${local.name}-agent-events"
}
resource "google_pubsub_topic" "dead_letter" {
  name = "${local.name}-dead-letter"
}

resource "google_cloud_tasks_queue" "simulation" {
  name     = "${local.name}-simulation"
  location = var.region
  rate_limits {
    max_concurrent_dispatches = 10
    max_dispatches_per_second = 10
  }
  retry_config {
    max_attempts  = 5
    max_backoff   = "30s"
    max_doublings = 3
    min_backoff   = "1s"
  }
}

resource "google_service_account" "api" {
  account_id   = "shiftguard-api"
  display_name = "ShiftGuard public API"
}
resource "google_service_account" "operations" {
  account_id   = "shiftguard-operations"
  display_name = "ShiftGuard private Operations service"
}
resource "google_service_account" "tasks" {
  account_id   = "shiftguard-tasks"
  display_name = "ShiftGuard Cloud Tasks invoker"
}

resource "google_cloud_run_v2_service" "api" {
  name     = "${local.name}-api"
  location = var.region
  template {
    service_account = google_service_account.api.email
    scaling { max_instance_count = 3 }
    containers {
      image = var.api_image
      env {
        name  = "SHIFTGUARD_MODE"
        value = "live"
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name = "SHIFTGUARD_JUDGE_ACCESS_CODE"
        value_source {
          secret_key_ref {
            secret  = var.judge_access_code_secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "SHIFTGUARD_SESSION_SECRET"
        value_source {
          secret_key_ref {
            secret  = var.session_secret_id
            version = "latest"
          }
        }
      }
      startup_probe {
        http_get {
          path = "/readyz"
        }
      }
    }
  }
}

resource "google_cloud_run_v2_service" "operations" {
  name     = "${local.name}-operations"
  location = var.region
  template {
    service_account = google_service_account.operations.email
    scaling { max_instance_count = 5 }
    containers {
      image = var.operations_image
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      startup_probe {
        http_get {
          path = "/readyz"
        }
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "public_api" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "agent_operations" {
  name     = google_cloud_run_v2_service.operations.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.agent_runtime_service_account}"
}

resource "google_cloud_run_v2_service_iam_member" "tasks_operations" {
  name     = google_cloud_run_v2_service.operations.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.tasks.email}"
}

resource "google_project_iam_member" "api_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.api.email}"
}
resource "google_project_iam_member" "operations_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.operations.email}"
}
resource "google_project_iam_member" "operations_pubsub" {
  project = var.project_id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${google_service_account.operations.email}"
}
resource "google_project_iam_member" "operations_tasks" {
  project = var.project_id
  role    = "roles/cloudtasks.enqueuer"
  member  = "serviceAccount:${google_service_account.operations.email}"
}

output "public_url" {
  value = google_cloud_run_v2_service.api.uri
}
output "operations_url" {
  value = google_cloud_run_v2_service.operations.uri
}
output "simulation_queue" {
  value = google_cloud_tasks_queue.simulation.id
}
