terraform {
  required_version = ">= 1.7.0, < 2.0.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74"
    }
  }

  # Remote encrypted state backend (configure bucket/table per account via -backend-config)
  # backend "s3" {
  #   bucket         = "nteis-terraform-state-<account-id>"
  #   key            = "nteis/terraform.tfstate"
  #   region         = "ap-south-1"
  #   dynamodb_table = "nteis-terraform-locks"
  #   encrypt        = true
  # }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.common_tags
  }
}
