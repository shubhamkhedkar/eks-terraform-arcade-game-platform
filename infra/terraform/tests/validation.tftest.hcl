mock_provider "aws" {
  source = "./tests/mocks"
}

run "rejects_world_open_api_endpoint" {
  command = plan
  variables {
    endpoint_public_access = true
    public_access_cidrs    = ["0.0.0.0/0"]
  }
  expect_failures = [var.public_access_cidrs]
}

run "rejects_public_endpoint_without_cidrs" {
  command = plan
  variables {
    endpoint_public_access = true
  }
  expect_failures = [var.public_access_cidrs]
}

run "rejects_single_az" {
  command = plan
  variables {
    availability_zones = ["ap-south-1a"]
  }
  expect_failures = [var.availability_zones]
}

run "rejects_bad_kubernetes_version" {
  command = plan
  variables {
    kubernetes_version = "latest"
  }
  expect_failures = [var.kubernetes_version]
}

run "rejects_inverted_node_scaling" {
  command = plan
  variables {
    node_scaling = { min = 3, desired = 2, max = 4 }
  }
  expect_failures = [var.node_scaling]
}

run "rejects_short_log_retention" {
  command = plan
  variables {
    log_retention_days = 30
  }
  expect_failures = [var.log_retention_days]
}

run "rejects_non_iam_admin_arn" {
  command = plan
  variables {
    admin_principal_arns = ["arn:aws:s3:::not-a-role"]
  }
  expect_failures = [var.admin_principal_arns]
}
