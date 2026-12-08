module "security" {
  source      = "./modules/security"
  name_prefix = local.name_prefix
  environment = var.environment
  aws_region  = var.aws_region
}

module "network" {
  source             = "./modules/network"
  name_prefix        = local.name_prefix
  environment        = var.environment
  aws_region         = var.aws_region
  vpc_cidr           = var.vpc_cidr
  az_count           = var.az_count
  single_nat_gateway = var.single_nat_gateway
  kms_key_arn        = module.security.kms_key_arn
}

module "data" {
  source                   = "./modules/data"
  name_prefix              = local.name_prefix
  environment              = var.environment
  private_db_subnet_ids    = module.network.private_db_subnet_ids
  db_security_group_id     = module.network.db_security_group_id
  kms_key_arn              = module.security.kms_key_arn
  db_instance_class        = var.db_instance_class
  db_allocated_storage     = var.db_allocated_storage
  db_max_allocated_storage = var.db_max_allocated_storage
  db_multi_az              = var.db_multi_az
  create_read_replica      = var.create_read_replica
  enable_redis_cache       = var.enable_redis_cache
  redis_node_type          = var.redis_node_type
  redis_num_cache_clusters = var.redis_num_cache_clusters
}

resource "aws_iam_role_policy" "ecs_task_s3" {
  name = "${local.name_prefix}-task-s3-telemetry"
  role = module.security.ecs_task_role_name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:ListBucket"]
        Resource = [module.data.artifacts_bucket_arn, "${module.data.artifacts_bucket_arn}/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["kms:GenerateDataKey", "kms:Decrypt"]
        Resource = [module.security.kms_key_arn]
      }
    ]
  })
}

module "compute" {
  source                     = "./modules/compute"
  name_prefix                = local.name_prefix
  environment                = var.environment
  aws_region                 = var.aws_region
  vpc_id                     = module.network.vpc_id
  public_subnet_ids          = module.network.public_subnet_ids
  private_app_subnet_ids     = module.network.private_app_subnet_ids
  alb_security_group_id      = module.network.alb_security_group_id
  app_security_group_id      = module.network.app_security_group_id
  kms_key_arn                = module.security.kms_key_arn
  app_secret_arn             = module.security.app_secret_arn
  ecs_execution_role_arn     = module.security.ecs_execution_role_arn
  ecs_task_role_arn          = module.security.ecs_task_role_arn
  ecs_frontend_task_role_arn = module.security.ecs_frontend_task_role_arn
  waf_acl_arn                = module.security.waf_acl_arn
  artifacts_bucket_id        = module.data.artifacts_bucket_id
  acm_certificate_arn        = var.acm_certificate_arn
  cors_origins               = var.cors_origins
  allowed_hosts              = var.allowed_hosts
  backend_image              = var.backend_image
  frontend_image             = var.frontend_image
  backend_cpu                = var.backend_cpu
  backend_memory             = var.backend_memory
  backend_min_capacity       = var.backend_min_capacity
  backend_max_capacity       = var.backend_max_capacity
  frontend_cpu               = var.frontend_cpu
  frontend_memory            = var.frontend_memory
  frontend_min_capacity      = var.frontend_min_capacity
  frontend_max_capacity      = var.frontend_max_capacity
}

module "finops" {
  source                   = "./modules/finops"
  name_prefix              = local.name_prefix
  kms_key_arn              = module.security.kms_key_arn
  alb_arn_suffix           = module.compute.alb_arn_suffix
  rds_identifier           = module.data.rds_identifier
  monthly_budget_limit_usd = var.monthly_budget_limit_usd
  budget_alert_emails      = var.budget_alert_emails
}
