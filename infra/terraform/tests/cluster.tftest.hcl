mock_provider "aws" {
  source = "./tests/mocks"
}

run "private_encrypted_logged_cluster" {
  command = apply

  assert {
    condition     = aws_eks_cluster.this.version == "1.37" && aws_eks_cluster.this.upgrade_policy[0].support_type == "STANDARD"
    error_message = "Cluster should run 1.37 on standard support."
  }

  assert {
    condition     = aws_eks_cluster.this.vpc_config[0].endpoint_private_access == true && aws_eks_cluster.this.vpc_config[0].endpoint_public_access == false
    error_message = "API endpoint must be private-only by default."
  }

  assert {
    condition     = length(aws_eks_cluster.this.vpc_config[0].subnet_ids) == 3 && alltrue([for id in aws_eks_cluster.this.vpc_config[0].subnet_ids : contains([for s in aws_subnet.private : s.id], id)])
    error_message = "Control plane ENIs must live in the private subnets."
  }

  assert {
    condition     = aws_eks_cluster.this.encryption_config[0].resources == toset(["secrets"]) && aws_eks_cluster.this.encryption_config[0].provider[0].key_arn == aws_kms_key.platform.arn
    error_message = "Kubernetes secrets must be envelope-encrypted with the platform KMS key."
  }

  assert {
    condition     = length(aws_eks_cluster.this.enabled_cluster_log_types) == 5
    error_message = "All five control plane log types must be enabled."
  }

  assert {
    condition     = aws_cloudwatch_log_group.cluster.name == "/aws/eks/cloudhopper/cluster" && aws_cloudwatch_log_group.cluster.kms_key_id == aws_kms_key.platform.arn
    error_message = "Control plane logs need the EKS-named, KMS-encrypted log group."
  }

  assert {
    condition     = aws_eks_cluster.this.access_config[0].authentication_mode == "API" && aws_eks_cluster.this.deletion_protection == true
    error_message = "Use access entries (API mode) and deletion protection."
  }

  assert {
    condition     = aws_eks_cluster.this.bootstrap_self_managed_addons == false
    error_message = "Core add-ons must be managed add-ons."
  }

  assert {
    condition     = aws_kms_key.platform.enable_key_rotation == true && aws_kms_key.platform.deletion_window_in_days == 30
    error_message = "The KMS key must rotate and have a 30-day deletion window."
  }

  assert {
    condition     = output.configure_kubectl == "aws eks update-kubeconfig --region ap-south-1 --name cloudhopper"
    error_message = "configure_kubectl output is wrong."
  }
}

run "hardened_private_nodes" {
  command = apply

  assert {
    condition     = aws_eks_node_group.default.ami_type == "AL2023_x86_64_STANDARD" && toset(aws_eks_node_group.default.subnet_ids) == toset([for s in aws_subnet.private : s.id])
    error_message = "Nodes must run AL2023 in private subnets only."
  }

  assert {
    condition     = aws_launch_template.nodes.metadata_options[0].http_tokens == "required" && aws_launch_template.nodes.metadata_options[0].http_put_response_hop_limit == 1
    error_message = "Nodes must enforce IMDSv2 with hop limit 1."
  }

  assert {
    condition     = aws_launch_template.nodes.block_device_mappings[0].ebs[0].encrypted == "true" && aws_launch_template.nodes.block_device_mappings[0].ebs[0].kms_key_id == aws_kms_key.platform.arn
    error_message = "Node root volumes must be KMS-encrypted."
  }

  assert {
    condition     = !contains([for a in aws_iam_role_policy_attachment.node : a.policy_arn], "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy")
    error_message = "The CNI policy belongs on the IRSA role, not the node role."
  }

  assert {
    condition     = contains([for a in aws_iam_role_policy_attachment.node : a.policy_arn], "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore")
    error_message = "Nodes should be reachable through SSM instead of SSH."
  }

  assert {
    condition     = aws_eks_node_group.default.scaling_config[0].min_size == 2 && aws_eks_node_group.default.scaling_config[0].max_size == 5
    error_message = "Default node group scaling changed."
  }
}

run "irsa_for_vpc_cni_with_network_policy" {
  command = apply

  assert {
    condition     = aws_iam_openid_connect_provider.eks.url == "https://oidc.eks.ap-south-1.amazonaws.com/id/MOCK0123456789" && aws_iam_openid_connect_provider.eks.client_id_list == toset(["sts.amazonaws.com"])
    error_message = "OIDC provider must point at the cluster issuer with the STS audience."
  }

  assert {
    condition = anytrue([
      for c in data.aws_iam_policy_document.irsa_assume["vpc-cni"].statement[0].condition :
      c.variable == "oidc.eks.ap-south-1.amazonaws.com/id/MOCK0123456789:sub" && c.values == tolist(["system:serviceaccount:kube-system:aws-node"])
    ])
    error_message = "The vpc-cni IRSA role must trust only kube-system/aws-node."
  }

  assert {
    condition     = aws_eks_addon.vpc_cni.service_account_role_arn == aws_iam_role.irsa["vpc-cni"].arn
    error_message = "vpc-cni must use its IRSA role."
  }

  assert {
    condition     = jsondecode(aws_eks_addon.vpc_cni.configuration_values).enableNetworkPolicy == "true"
    error_message = "VPC CNI network policy enforcement must be enabled."
  }

  assert {
    condition     = contains([for a in aws_iam_role_policy_attachment.irsa : a.policy_arn], "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy")
    error_message = "IRSA role is missing the CNI policy."
  }
}

run "public_endpoint_restricted_to_given_cidrs" {
  command = plan

  variables {
    endpoint_public_access = true
    public_access_cidrs    = ["198.51.100.7/32"]
  }

  assert {
    condition     = aws_eks_cluster.this.vpc_config[0].endpoint_public_access == true && aws_eks_cluster.this.vpc_config[0].public_access_cidrs == toset(["198.51.100.7/32"])
    error_message = "Public endpoint must be limited to the configured CIDRs."
  }
}

run "registry_and_admin_access" {
  command = apply

  variables {
    admin_principal_arns = ["arn:aws:iam::111122223333:role/platform-admin"]
  }

  assert {
    condition     = aws_ecr_repository.game.image_tag_mutability == "IMMUTABLE" && aws_ecr_repository.game.image_scanning_configuration[0].scan_on_push == true
    error_message = "ECR must use immutable tags and scan on push."
  }

  assert {
    condition     = aws_ecr_repository.game.encryption_configuration[0].encryption_type == "KMS"
    error_message = "ECR must be KMS-encrypted."
  }

  assert {
    condition     = length(jsondecode(aws_ecr_lifecycle_policy.game.policy).rules) == 2
    error_message = "ECR lifecycle policy should expire untagged and old images."
  }

  assert {
    condition     = aws_eks_access_policy_association.admin["arn:aws:iam::111122223333:role/platform-admin"].policy_arn == "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
    error_message = "Admin principals need the cluster admin access policy."
  }
}
