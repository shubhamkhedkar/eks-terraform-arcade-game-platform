output "cluster_name" {
  description = "EKS cluster name."
  value       = aws_eks_cluster.this.name
}

output "cluster_endpoint" {
  description = "EKS API server endpoint."
  value       = aws_eks_cluster.this.endpoint
}

output "cluster_version" {
  description = "Kubernetes version of the control plane."
  value       = aws_eks_cluster.this.version
}

output "oidc_provider_arn" {
  description = "IAM OIDC provider ARN for additional IRSA roles."
  value       = aws_iam_openid_connect_provider.eks.arn
}

output "vpc_id" {
  description = "VPC ID."
  value       = aws_vpc.this.id
}

output "private_subnet_ids" {
  description = "Private subnet IDs (nodes and pods)."
  value       = [for s in aws_subnet.private : s.id]
}

output "public_subnet_ids" {
  description = "Public subnet IDs (NAT gateways and internet-facing load balancers)."
  value       = [for s in aws_subnet.public : s.id]
}

output "ecr_repository_url" {
  description = "Push the game image here, then pin it in deploy/k8s/overlays/eks."
  value       = aws_ecr_repository.game.repository_url
}

output "kms_key_arn" {
  description = "Customer managed key used for secrets, logs, EBS and ECR."
  value       = aws_kms_key.platform.arn
}

output "configure_kubectl" {
  description = "Command that writes a kubeconfig entry for this cluster."
  value       = "aws eks update-kubeconfig --region ${var.region} --name ${aws_eks_cluster.this.name}"
}
