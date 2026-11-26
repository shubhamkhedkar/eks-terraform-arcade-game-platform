#!/usr/bin/env bash
# Every offline quality gate. Needs no cloud credentials and creates no cloud resources.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$PWD"
TF_DIR=infra/terraform
RENDER="$(mktemp -d)"
trap 'rm -rf "$RENDER"' EXIT

step() { printf '\n==> %s\n' "$*"; }

step "game: install, lint (ESLint + HTMLHint), unit tests with coverage gate, build"
(cd game && npm ci --no-audit --no-fund --silent && npm run lint --silent && npm test --silent && npm run build --silent)

step "game: dependency audit"
(cd game && npm audit --audit-level=low)

step "terraform fmt / init / validate / test (mocked AWS provider)"
terraform fmt -check -recursive infra
terraform -chdir="$TF_DIR" init -backend=false -input=false >/dev/null
terraform -chdir="$TF_DIR" validate
terraform -chdir="$TF_DIR" test

step "tflint"
tflint --chdir="$TF_DIR" --config="$ROOT/.tflint.hcl" --init >/dev/null
tflint --chdir="$TF_DIR" --config="$ROOT/.tflint.hcl"

step "kustomize render + kubeconform (Kubernetes 1.37 schemas)"
for overlay in kind eks; do
  kustomize build "deploy/k8s/overlays/$overlay" >"$RENDER/$overlay.yaml"
  kubeconform -strict -summary -kubernetes-version 1.37.0 "$RENDER/$overlay.yaml"
done

step "conftest: policy unit tests, rendered manifests, Dockerfile"
conftest verify -p policy
for overlay in kind eks; do
  conftest test --combine -p policy --namespace kubernetes "$RENDER/$overlay.yaml"
done
conftest test -p policy --namespace dockerfile Dockerfile

step "checkov: terraform, kubernetes, dockerfile"
checkov --config-file .checkov.yaml -d "$TF_DIR" --framework terraform --skip-path tests
checkov --config-file .checkov.yaml -d "$RENDER" --framework kubernetes
checkov --config-file .checkov.yaml -f Dockerfile --framework dockerfile

step "trivy: misconfiguration and filesystem vulnerability scan"
trivy config --quiet --exit-code 1 --severity HIGH,CRITICAL --skip-dirs "$TF_DIR/tests" .
trivy fs --quiet --exit-code 1 --scanners vuln --include-dev-deps --severity HIGH,CRITICAL --skip-dirs game/node_modules .

step "hadolint + shellcheck"
hadolint Dockerfile
shellcheck scripts/*.sh

step "compose config"
docker compose config --quiet

step "gitleaks"
gitleaks dir --no-banner --redact --config .gitleaks.toml .

printf '\nALL CHECKS PASSED\n'
