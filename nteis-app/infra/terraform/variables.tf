variable "aws_region" {
  description = "Primary AWS deployment region."
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Deployment environment identifier."
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be one of: dev, staging, prod."
  }
}

variable "project_name" {
  description = "Project slug used for resource naming and FinOps allocation."
  type        = string
  default     = "nteis"
}

variable "owner" {
  description = "Accountable engineering owner or team."
  type        = string
  default     = "platform-engineering"
}

variable "cost_center" {
  description = "FinOps cost center code."
  type        = string
  default     = "cc-nteis-infra"
}

variable "vpc_cidr" {
  description = "CIDR block for the environment VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "az_count" {
  description = "Number of Availability Zones to span."
  type        = number
  default     = 2
}

variable "single_nat_gateway" {
  description = "Use single NAT gateway in non-prod to optimize cost; false for HA in prod."
  type        = bool
  default     = true
}

variable "backend_image" {
  description = "Immutable backend container image URI (pinned by tag or digest)."
  type        = string
}

variable "frontend_image" {
  description = "Immutable frontend container image URI (pinned by tag or digest)."
  type        = string
}

variable "backend_cpu" {
  description = "Fargate CPU units for backend tasks."
  type        = number
  default     = 512
}

variable "backend_memory" {
  description = "Fargate memory (MiB) for backend tasks."
  type        = number
  default     = 1024
}

variable "backend_min_capacity" {
  description = "Minimum backend ECS task count."
  type        = number
  default     = 2
}

variable "backend_max_capacity" {
  description = "Maximum backend ECS task count."
  type        = number
  default     = 20
}

variable "frontend_cpu" {
  description = "Fargate CPU units for frontend tasks."
  type        = number
  default     = 256
}

variable "frontend_memory" {
  description = "Fargate memory (MiB) for frontend tasks."
  type        = number
  default     = 512
}

variable "frontend_min_capacity" {
  description = "Minimum frontend ECS task count."
  type        = number
  default     = 2
}

variable "frontend_max_capacity" {
  description = "Maximum frontend ECS task count."
  type        = number
  default     = 16
}

variable "db_instance_class" {
  description = "RDS PostgreSQL instance class."
  type        = string
  default     = "db.t4g.medium"
}

variable "db_allocated_storage" {
  description = "Initial RDS allocated storage (GiB)."
  type        = number
  default     = 50
}

variable "db_max_allocated_storage" {
  description = "Maximum RDS storage autoscaling limit (GiB)."
  type        = number
  default     = 500
}

variable "db_multi_az" {
  description = "Enable Multi-AZ standby for RDS PostgreSQL."
  type        = bool
  default     = false
}

variable "create_read_replica" {
  description = "Provision read replica for read-heavy analytical/telemetry scaling."
  type        = bool
  default     = false
}

variable "enable_redis_cache" {
  description = "Provision ElastiCache Redis cluster (disabled by default for prototype workloads)."
  type        = bool
  default     = false
}

variable "redis_node_type" {
  description = "ElastiCache Redis node type."
  type        = string
  default     = "cache.t4g.micro"
}

variable "redis_num_cache_clusters" {
  description = "Number of Redis nodes (1 for dev, 2+ with automatic failover in prod)."
  type        = number
  default     = 1
}

variable "acm_certificate_arn" {
  description = "Optional ACM certificate ARN for HTTPS termination on ALB."
  type        = string
  default     = ""
}

variable "monthly_budget_limit_usd" {
  description = "Monthly AWS FinOps budget threshold in USD."
  type        = number
  default     = 250
}

variable "budget_alert_emails" {
  description = "Email addresses notified when FinOps budget and operational alarm thresholds are crossed."
  type        = list(string)
  default     = []
}

variable "cors_origins" {
  description = "Allowed CORS origins for backend API (include Vercel production/preview URLs)."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "allowed_hosts" {
  description = "Allowed HTTP Host header values for FastAPI TrustedHostMiddleware (ALB DNS is appended automatically)."
  type        = list(string)
  default     = ["localhost", "127.0.0.1"]
}
