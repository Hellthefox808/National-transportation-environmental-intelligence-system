output "rds_endpoint" { value = aws_db_instance.primary.endpoint }
output "rds_identifier" { value = aws_db_instance.primary.identifier }
output "redis_endpoint" { value = aws_elasticache_replication_group.this.primary_endpoint_address }
output "artifacts_bucket_id" { value = aws_s3_bucket.artifacts.id }
output "artifacts_bucket_arn" { value = aws_s3_bucket.artifacts.arn }
