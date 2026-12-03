variable "name_prefix" { type = string }
variable "kms_key_arn" { type = string }
variable "alb_arn_suffix" { type = string }
variable "rds_identifier" { type = string }
variable "monthly_budget_limit_usd" { type = number }
variable "budget_alert_emails" { type = list(string) }
