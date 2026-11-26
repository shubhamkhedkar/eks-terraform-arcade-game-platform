mock_provider "aws" {
  source = "./tests/mocks"
}

run "three_az_layout_with_nat_per_az" {
  command = apply

  assert {
    condition     = length(aws_subnet.private) == 3 && length(aws_subnet.public) == 3
    error_message = "Expected one public and one private subnet per AZ."
  }

  assert {
    condition     = sort([for s in aws_subnet.private : s.cidr_block]) == tolist(["10.42.16.0/20", "10.42.32.0/20", "10.42.48.0/20"])
    error_message = "Private subnets must be /20s so the VPC CNI has room for pod IPs."
  }

  assert {
    condition     = sort([for s in aws_subnet.public : s.cidr_block]) == tolist(["10.42.0.0/24", "10.42.1.0/24", "10.42.2.0/24"])
    error_message = "Public subnets changed unexpectedly."
  }

  assert {
    condition     = alltrue([for s in aws_subnet.public : s.map_public_ip_on_launch == false])
    error_message = "Public subnets must not auto-assign public IPs."
  }

  assert {
    condition     = alltrue([for s in aws_subnet.public : s.tags["kubernetes.io/role/elb"] == "1"]) && alltrue([for s in aws_subnet.private : s.tags["kubernetes.io/role/internal-elb"] == "1"])
    error_message = "Subnets need the load balancer discovery tags."
  }

  assert {
    condition     = length(aws_nat_gateway.this) == 3
    error_message = "Default layout is one NAT gateway per AZ."
  }

  assert {
    condition     = aws_flow_log.vpc.traffic_type == "ALL" && aws_cloudwatch_log_group.flow_logs.retention_in_days == 365
    error_message = "VPC flow logs must capture all traffic with one-year retention."
  }

  assert {
    condition     = length(aws_default_security_group.this.ingress) == 0 && length(aws_default_security_group.this.egress) == 0
    error_message = "The default security group must have no rules."
  }
}

run "single_nat_gateway_for_cost_savings" {
  command = apply

  variables {
    single_nat_gateway = true
  }

  assert {
    condition     = length(aws_nat_gateway.this) == 1 && contains(keys(aws_nat_gateway.this), "ap-south-1a")
    error_message = "single_nat_gateway should create exactly one NAT gateway in the first AZ."
  }

  assert {
    condition     = length(aws_route.private_nat) == 3 && length(distinct([for r in aws_route.private_nat : r.nat_gateway_id])) == 1
    error_message = "Every private route table should use the single NAT gateway."
  }
}

run "two_az_custom_cidr" {
  command = plan

  variables {
    vpc_cidr           = "10.60.0.0/16"
    availability_zones = ["eu-west-1a", "eu-west-1b"]
  }

  assert {
    condition     = length(aws_subnet.private) == 2 && aws_subnet.private["eu-west-1b"].cidr_block == "10.60.32.0/20"
    error_message = "Subnet plan should follow the VPC CIDR and AZ list."
  }
}
