locals {
  name_prefix = "${var.project_name}-${var.environment}"

  common_tags = {
    environment           = var.environment
    application           = "nteis"
    service               = "platform"
    owner                 = var.owner
    team                  = "platform-engineering"
    "cost-center"         = var.cost_center
    project               = var.project_name
    "data-classification" = "synthetic-prototype"
    "managed-by"          = "terraform"
  }
}
