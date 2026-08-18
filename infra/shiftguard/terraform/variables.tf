variable "project_id" {
  type = string
}
variable "region" {
  type = string
}
variable "firestore_location" {
  type = string
}
variable "api_image" {
  type = string
}
variable "operations_image" {
  type = string
}
variable "judge_access_code_secret_id" {
  type = string
}
variable "session_secret_id" {
  type = string
}
variable "agent_runtime_service_account" {
  type = string
}

variable "allow_apply" {
  type        = bool
  default     = false
  description = "Explicit user-approved guard. A plan is reviewable with false; apply requires true."
  validation {
    condition     = var.allow_apply
    error_message = "ShiftGuard infrastructure apply requires allow_apply=true after explicit project approval."
  }
}
