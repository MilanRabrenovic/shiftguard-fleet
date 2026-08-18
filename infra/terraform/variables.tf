variable "project_id" { type = string }
variable "region" { type = string, default = "us-central1" }
variable "vertex_location" { type = string, default = "global" }
variable "model_armor_template" {
  type        = string
  default     = ""
  description = "Optional full regional Model Armor template name for live prompt screening."
}
variable "model_armor_location" { type = string, default = "us-central1" }
variable "google_chat_webhook_secret_id" {
  type        = string
  default     = ""
  description = "Optional existing Secret Manager secret ID containing a fixed Google Chat incoming-webhook URL."
}
variable "judge_access_code_secret_id" {
  type        = string
  description = "Existing Secret Manager secret ID containing the shared judge access code."
  validation {
    condition     = length(trimspace(var.judge_access_code_secret_id)) > 0
    error_message = "judge_access_code_secret_id is required for the live Evidence Lab."
  }
}
variable "session_secret_id" {
  type        = string
  description = "Existing Secret Manager secret ID containing a high-entropy cookie signing secret."
  validation {
    condition     = length(trimspace(var.session_secret_id)) > 0
    error_message = "session_secret_id is required for the live Evidence Lab."
  }
}
variable "spanner_instance" { type = string, default = "shadow-moc-free" }
variable "spanner_database" { type = string, default = "shadow_moc" }
variable "container_image" { type = string, description = "Built web/API image in Artifact Registry." }
variable "worker_image" { type = string, description = "Built worker image in Artifact Registry." }
