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
variable "agent_runtime_principal" {
  type        = string
  description = "Full Agent Identity principal:// member for the deployed Reasoning Engine."
}
variable "agent_runtime_resource" {
  type        = string
  description = "Full projects/.../locations/.../reasoningEngines/... resource name."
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
