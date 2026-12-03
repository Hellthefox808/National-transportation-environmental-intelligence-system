output "kms_key_arn" { value = aws_kms_key.this.arn }
output "app_secret_arn" { value = aws_secretsmanager_secret.app_runtime.arn }
output "ecs_execution_role_arn" { value = aws_iam_role.ecs_execution.arn }
output "ecs_task_role_arn" { value = aws_iam_role.ecs_task.arn }
output "ecs_task_role_name" { value = aws_iam_role.ecs_task.name }
output "ecs_frontend_task_role_arn" { value = aws_iam_role.ecs_frontend_task.arn }
output "waf_acl_arn" { value = aws_wafv2_web_acl.alb.arn }
