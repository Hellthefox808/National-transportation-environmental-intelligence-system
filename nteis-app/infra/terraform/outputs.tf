output "alb_dns_name" { value = module.compute.alb_dns_name }
output "ecs_cluster_name" { value = module.compute.ecs_cluster_name }
output "backend_ecr_url" { value = module.compute.backend_ecr_url }
output "frontend_ecr_url" { value = module.compute.frontend_ecr_url }
output "rds_endpoint" { value = module.data.rds_endpoint }
output "redis_endpoint" { value = module.data.redis_endpoint }
output "artifacts_bucket_id" { value = module.data.artifacts_bucket_id }
output "ops_alerts_topic_arn" { value = module.finops.ops_alerts_topic_arn }
