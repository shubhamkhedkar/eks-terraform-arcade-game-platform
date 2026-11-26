.PHONY: help check test lint start image scan up down compose-smoke kind-smoke render tf-test clean

IMAGE ?= cloudhopper:local
TF_DIR := infra/terraform

help: ## List targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

check: ## Every offline gate: game, Terraform, Kubernetes, policy, security scans, secrets
	scripts/check-all.sh

test: ## Game unit tests with the coverage gate
	cd game && npm test

lint: ## ESLint + HTMLHint
	cd game && npm run lint

start: ## Build the game and preview it on http://127.0.0.1:5173 (no Docker)
	cd game && npm start

image: ## Build the hardened nginx image (lint + tests run inside the build)
	docker build --build-arg GIT_COMMIT=$$(git rev-parse HEAD 2>/dev/null || echo local) -t $(IMAGE) .

scan: image ## Trivy image scan: fail on fixable HIGH/CRITICAL vulnerabilities
	trivy image --exit-code 1 --ignore-unfixed --severity HIGH,CRITICAL --scanners vuln $(IMAGE)

up: ## Run the game with docker compose on http://127.0.0.1:8080
	GIT_COMMIT=$$(git rev-parse HEAD 2>/dev/null || echo local) docker compose up -d --build --wait

down: ## Stop the compose stack
	docker compose down -v --remove-orphans

compose-smoke: ## Build, start, verify and tear down the compose stack
	scripts/compose-smoke.sh

kind-smoke: image ## Rehearse the rollout on a throwaway 3-node kind cluster (deleted afterwards)
	IMAGE=$(IMAGE) scripts/kind-smoke.sh

render: ## Print the rendered eks overlay
	kustomize build deploy/k8s/overlays/eks

tf-test: ## Terraform fmt/validate/test with the mocked AWS provider (no AWS calls)
	terraform fmt -check -recursive infra
	terraform -chdir=$(TF_DIR) init -backend=false -input=false
	terraform -chdir=$(TF_DIR) validate
	terraform -chdir=$(TF_DIR) test

clean: ## Remove build output and caches
	rm -rf game/dist game/coverage game/node_modules $(TF_DIR)/.terraform
