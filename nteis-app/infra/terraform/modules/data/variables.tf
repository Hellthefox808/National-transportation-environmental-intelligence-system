variable "name_prefix" { type = string }
variable "environment" { type = string }
variable "private_db_subnet_ids" { type = list(string) }
variable "db_security_group_id" { type = string }
variable "kms_key_arn" { type = string }
variable "db_instance_class" { type = string }
variable "db_allocated_storage" { type = number }
variable "db_max_allocated_storage" { type = number }
variable "db_multi_az" { type = bool }
variable "create_read_replica" { type = bool }
variable "enable_redis_cache" {
  type    = bool
  default = false
}
variable "redis_node_type" { type = string }
variable "redis_num_cache_clusters" { type = number }
