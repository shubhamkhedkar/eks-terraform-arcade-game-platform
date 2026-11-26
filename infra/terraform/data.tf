data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  partition  = data.aws_partition.current.partition

  public_subnet_cidrs  = { for i, az in var.availability_zones : az => cidrsubnet(var.vpc_cidr, 8, i) }
  private_subnet_cidrs = { for i, az in var.availability_zones : az => cidrsubnet(var.vpc_cidr, 4, i + 1) }
  nat_azs              = var.single_nat_gateway ? [var.availability_zones[0]] : var.availability_zones
}
