# Cloudhopper on EKS: Terraform + Kubernetes platform for a browser arcade game

Cloudhopper is a small canvas platformer: a robot hops across floating platforms, collects
data packets, stomps bugs and reaches the deploy beacon at the end of three stages. This repo is
the full delivery platform around it:

- **Game**: original vanilla-JS ES modules (no frameworks, no sprite sheets; everything is drawn
  from primitives), 53 Vitest unit tests at 100% coverage, ESLint and HTMLHint.
- **Container**: multi-stage build that lints, tests and assembles the game, then serves it from
  **Alpine's nginx running as UID 10101** with a read-only root filesystem, strict CSP and security
  headers (0 HIGH/CRITICAL findings in a Trivy image scan at build time).
- **Infrastructure**: **Terraform** for a three-AZ VPC and a private, KMS-encrypted **Amazon EKS 1.37**
  cluster with IRSA, full control plane logging, hardened managed nodes and an ECR repository,
  covered by 15 `terraform test` runs against a mocked AWS provider.
- **Kubernetes**: **Kustomize** base + `kind` and `eks` overlays with restricted Pod Security,
  default-deny NetworkPolicies, PDB, HPA, probes, resource limits and topology spread.
- **Policy as code**: OPA/**conftest** rules (with their own unit tests) for the rendered manifests
  and the Dockerfile, plus Checkov, Trivy, kubeconform, tflint, hadolint, ShellCheck and gitleaks.
- **Local runtime**: docker compose and a scripted 3-node **kind** rehearsal that loads the locally
  built image (no registry) and deletes the cluster afterwards.

![Cloudhopper running in the browser](docs/cloudhopper.png)

> Nothing in this repo has been deployed. Every check runs offline with no cloud credentials.

## Architecture

```mermaid
flowchart LR
  player([Player browser]) -->|HTTP 80, allowed source ranges| nlb[Network Load Balancer<br/>public subnets]

  subgraph aws[AWS account - ap-south-1]
    subgraph vpc[VPC 10.42.0.0/16 - 3 AZs]
      nlb --> svc
      subgraph eks[EKS 1.37 - private API endpoint]
        subgraph ns[namespace cloudhopper - PSS restricted]
          svc[Service cloudhopper] --> pods[Deployment cloudhopper<br/>nginx on Alpine, UID 10101<br/>read-only rootfs]
          hpa[HPA 3-10 replicas] -.scales.-> pods
          pdb[PDB minAvailable 1] -.protects.-> pods
          netpol[NetworkPolicy<br/>default deny + VPC CIDR on 8080] -.guards.-> pods
        end
        addons[Managed add-ons<br/>vpc-cni with IRSA + network policy<br/>kube-proxy, coredns]
      end
      nodes[Managed node group AL2023<br/>private subnets, IMDSv2 hop 1<br/>KMS-encrypted gp3, SSM, no SSH]
      nat[NAT gateway per AZ]
      pods --- nodes
      nodes --> nat
    end
    kms[(KMS key<br/>secrets, logs, EBS, ECR)]
    cw[(CloudWatch Logs<br/>control plane + VPC flow logs)]
    ecr[(ECR cloudhopper/game<br/>immutable tags, scan on push)]
    oidc[IAM OIDC provider<br/>IRSA roles]
  end

  ecr -->|image pull| nodes
  eks --> cw
  eks --> kms
  oidc --> addons

  subgraph local[Your machine / CI box]
    tf[Terraform + terraform test<br/>mock_provider aws] -.plan/apply when you choose.-> aws
    kz[Kustomize overlays + conftest] -.kubectl apply -k.-> eks
    kind[kind 3-node smoke test<br/>docker compose demo]
  end
```

## Repository layout

```text
game/                    Cloudhopper source (src/), static shell (public/), Vitest suites (test/)
docker/nginx/            nginx main config (non-root, /tmp paths), server block, security headers
Dockerfile               build (lint + test + assemble) -> non-root Alpine nginx runtime
compose.yaml             local demo with the same hardening flags the cluster uses
infra/terraform/         VPC, KMS, EKS, node group, IRSA, add-ons, access entries, ECR
infra/terraform/tests/   terraform test files + shared mock values (no AWS calls)
deploy/k8s/base/         Namespace, ServiceAccount, Deployment, Service, NetworkPolicies, PDB, HPA
deploy/k8s/overlays/     kind (local image) and eks (ECR image, NLB Service, VPC ipBlock, HPA 3-10)
deploy/kind/             kind cluster definition (1 control plane + 2 workers)
policy/                  conftest/OPA policies for Kubernetes and Dockerfile, with unit tests
scripts/                 check-all.sh, compose-smoke.sh, kind-smoke.sh
```

## Prerequisites

| Tool | Version used here | Needed for |
| --- | --- | --- |
| Node.js | 24 | game tests, lint, local preview |
| Docker + Compose v2 | 26+ | image build, compose demo, kind |
| Terraform | 1.10+ (tested with 1.17) | infrastructure, `terraform test` |
| kind, kubectl, kustomize | kind 0.33, kubectl 1.37, kustomize 5.4 | local cluster rehearsal |
| tflint, Checkov, Trivy, conftest, kubeconform, hadolint, ShellCheck, gitleaks | latest | `make check` |
| AWS CLI v2 | latest | only when you deploy to your own account |

## Run it locally

### 1. Play in the browser (no Docker)

```bash
cd game
npm ci
npm start            # builds dist/ and serves http://127.0.0.1:5173
```

Controls: arrows or WASD to move, Space/Up to jump (hold for a higher jump), P to pause, R to restart.
Touch buttons appear on phones and tablets. The best score is kept in `localStorage`.

### 2. Run the hardened container with docker compose

```bash
make up              # http://127.0.0.1:8080, health check on /healthz
make down
make compose-smoke   # build, start, verify headers/user/read-only rootfs, tear down
make scan            # build the image and fail on fixable HIGH/CRITICAL CVEs (Trivy)
```

### 3. Rehearse the Kubernetes rollout on kind

```bash
make kind-smoke
```

The script builds `cloudhopper:local`, creates a throwaway 3-node kind cluster with its own
temporary kubeconfig, loads the image with `kind load` (nothing is pulled from or pushed to a
registry), applies the `kind` overlay and checks:

1. the HPA brings the Deployment to 2 ready pods, spread across both workers;
2. the container runs as UID 10101 with a read-only root filesystem;
3. restricted Pod Security admission rejects a privileged pod;
4. default-deny NetworkPolicies block egress from the game and ingress from unlabelled clients
   (these two checks are skipped, with a message, on kernels without `CONFIG_NETFILTER_NETLINK_QUEUE`,
   which kindnet needs to enforce policies);
5. a labelled client gets `/`, `/healthz`, the JS modules and `version.json` with the CSP header;
6. draining a worker keeps the game available under the PodDisruptionBudget.

The cluster is deleted on exit (set `KEEP=1` to keep it for poking around).

## Quality gates

`make check` (or `scripts/check-all.sh`) runs everything offline:

| Area | Checks |
| --- | --- |
| Game | `npm ci`, ESLint, HTMLHint (no inline scripts/styles so the CSP can stay strict), Vitest with a 95/90% coverage gate, build, `npm audit` |
| Terraform | `fmt -check`, `validate`, `terraform test` (15 runs, mocked AWS provider), tflint with the AWS ruleset, Checkov |
| Kubernetes | Kustomize render of both overlays, kubeconform `-strict` against 1.37 schemas, conftest policies, Checkov |
| Container | conftest Dockerfile policy (digest-pinned bases, numeric high UID, HEALTHCHECK, no ADD), hadolint, Checkov; `make scan` adds a Trivy image scan |
| Repo | Trivy config + filesystem vulnerability scan, ShellCheck, `docker compose config`, gitleaks |

Accepted scanner findings are skipped inline with a written reason, never globally:
the KMS key policy uses `"*"` (a key policy only ever applies to its own key), Checkov's EKS
version list stops at 1.35 while EKS 1.37 is in standard support, and the Deployment uses
`IfNotPresent` and tags because ECR tags are immutable (pin a digest when releasing, see below).

## Deploy it to your own AWS account later

These steps create billable resources (EKS control plane, NAT gateways, EC2 nodes, NLB).
Run them only when you want a live environment, and clean up afterwards.

1. **State backend.** Create an S3 bucket for Terraform state (versioning + encryption on), then:
   ```bash
   cd infra/terraform
   cp backend.hcl.example backend.hcl        # set bucket, key, region
   cp terraform.tfvars.example terraform.tfvars
   ```
   In `terraform.tfvars` set `public_access_cidrs` to your own IP `/32` (or keep the API private
   and use a bastion/VPN), and `admin_principal_arns` to the IAM role you administer the cluster with.
2. **Provision.**
   ```bash
   terraform init -backend-config=backend.hcl
   terraform plan -out=tfplan
   terraform apply tfplan
   $(terraform output -raw configure_kubectl)
   kubectl get nodes
   ```
3. **Build and push the image** (tags are immutable, so use a new tag per release):
   ```bash
   REPO=$(terraform output -raw ecr_repository_url)
   aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin "${REPO%%/*}"
   docker build -t "$REPO:1.0.0" --build-arg GIT_COMMIT=$(git rev-parse HEAD) ../..
   docker push "$REPO:1.0.0"
   ```
4. **Point the eks overlay at it.**
   ```bash
   cd ../../deploy/k8s/overlays/eks
   DIGEST=$(aws ecr describe-images --repository-name cloudhopper/game --image-ids imageTag=1.0.0 \
     --query 'imageDetails[0].imageDigest' --output text)
   kustomize edit set image cloudhopper="$REPO@$DIGEST"
   ```
   Then edit `service-nlb.yaml` so `loadBalancerSourceRanges` lists who may play (your IP, office
   range), and make sure the NetworkPolicy `ipBlock` in `kustomization.yaml` equals `vpc_cidr`.
5. **Validate and apply.**
   ```bash
   kustomize build . | conftest test --combine --parser yaml -p ../../../../policy --namespace kubernetes -
   kubectl apply -k .
   kubectl -n cloudhopper rollout status deploy/cloudhopper
   kubectl -n cloudhopper get svc cloudhopper -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'
   ```
   Open `http://<that hostname>/`. The HPA needs metrics-server for CPU scaling
   (`aws eks create-addon --cluster-name cloudhopper --addon-name metrics-server`).

For HTTPS, put the Service behind the AWS Load Balancer Controller with an ACM certificate
(an Ingress or an NLB TLS listener), and add the controller's IRSA role to `local.irsa_roles`.

## Security decisions

- **Network**: nodes and the control plane ENIs live in private subnets; public subnets only hold
  NAT gateways and the load balancer. The default security group has no rules, VPC flow logs capture
  all traffic, and the EKS API endpoint is private unless you opt in with an explicit CIDR list
  (`0.0.0.0/0` is rejected by variable validation).
- **Identity**: access entries (`authentication_mode = "API"`) instead of the aws-auth ConfigMap; the
  VPC CNI gets its policy through IRSA, not the node role; IMDSv2 with hop limit 1 stops pods from
  borrowing node credentials; nodes are reached with SSM, never SSH.
- **Encryption**: one rotating customer managed KMS key for Kubernetes secrets, CloudWatch log groups,
  node volumes and ECR.
- **Workload**: restricted Pod Security on the namespace, non-root UID 10101, read-only root filesystem,
  all capabilities dropped, RuntimeDefault seccomp, no service account token, no egress at all, and
  ingress only on 8080 from labelled pods (and the VPC CIDR on EKS, where the VPC CNI network
  policy agent enforces it).
- **Supply chain**: digest-pinned base images, a version-pinned nginx package from Alpine's
  security-maintained repository, immutable ECR tags with scan on push, `npm audit`
  and Trivy in the gate, and lint + tests running inside the image build so a failing commit cannot
  produce an image.

## Limitations

- Nothing was applied to AWS. The Terraform is checked with `validate`, tflint, Checkov, Trivy and
  `terraform test` with a mocked provider, which proves the wiring and guardrails but not live API
  behaviour (quotas, add-on version compatibility, NLB provisioning).
- On kind the NetworkPolicy deny checks need a kernel with NFQUEUE support; on hosts without it the
  smoke test reports them as skipped. Calico could not run on the build box either (no ipset support).
- The HPA scales on CPU and needs metrics-server, which the kind rehearsal does not install; the HPA
  still enforces `minReplicas` there.
- The game is served over plain HTTP by the NLB; TLS needs the ACM/controller setup described above.
- Level completability is checked by a conservative reachability lint in the tests, not by a bot
  playing every stage.

## Cleanup

Local:

```bash
make down                                     # compose stack
kind delete cluster --name cloudhopper-smoke  # only if you ran kind-smoke with KEEP=1
make clean
```

AWS (if you deployed):

```bash
kubectl delete -k deploy/k8s/overlays/eks      # removes the NLB before the VPC goes away
cd infra/terraform
terraform apply -var cluster_deletion_protection=false
aws ecr batch-delete-image --repository-name cloudhopper/game \
  --image-ids "$(aws ecr list-images --repository-name cloudhopper/game --query 'imageIds[*]' --output json)"
terraform destroy
```

The KMS key enters a 30-day pending-deletion window; CloudWatch log groups are deleted with the stack.

## Credits

Inspired by **DevOps-Project-12, "Deployment of Super Mario on Kubernetes using Terraform"**, in
[NotHarshhaa/DevOps-Projects](https://github.com/NotHarshhaa/DevOps-Projects/tree/master/DevOps-Project-12)
by [Harshhaa](https://github.com/NotHarshhaa), which runs a browser game on EKS provisioned with Terraform.
This repo is an independent implementation: the game, its levels and artwork, the Terraform,
manifests, policies and scripts were all written from scratch for this project. Cloudhopper is an
original game and uses no third-party game assets, characters or trademarks.

## License

[MIT](LICENSE)
