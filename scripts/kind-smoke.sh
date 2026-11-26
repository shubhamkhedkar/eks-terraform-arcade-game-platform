#!/usr/bin/env bash
# Local-only rehearsal of the Kubernetes rollout on a throwaway 3-node kind cluster:
# restricted Pod Security admission, HPA-owned replicas spread across nodes, default-deny
# NetworkPolicies (ingress and egress), read-only root filesystem, and a node drain under the PDB.
# Uses its own temporary kubeconfig and locally built images only, so it never touches a real
# cluster or a registry.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLUSTER="${KIND_CLUSTER:-cloudhopper-smoke}"
IMAGE="${IMAGE:-cloudhopper:local}"
CLIENT_IMAGE="${CLIENT_IMAGE:-curlimages/curl:8.23.0}"
KEEP="${KEEP:-0}"
WORK="$(mktemp -d)"
export KUBECONFIG="$WORK/kubeconfig"
NS=cloudhopper
CLIENT_NS=cloudhopper-smoke

cleanup() {
  if [[ "$KEEP" != "1" ]]; then kind delete cluster --name "$CLUSTER" >/dev/null 2>&1 || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT
fail() {
  echo "FAIL: $*" >&2
  kubectl -n "$NS" get pods,hpa,pdb,netpol -o wide >&2 || true
  exit 1
}
pass() { echo "ok  - $*"; }

# Restricted-PSS compliant curl Job; $2 = "true" adds the label the NetworkPolicy admits.
client_job() {
  local name="$1" allowed="$2" script="$3"
  kubectl apply -f - >/dev/null <<YAML
apiVersion: batch/v1
kind: Job
metadata:
  name: ${name}
  namespace: ${CLIENT_NS}
spec:
  backoffLimit: 0
  activeDeadlineSeconds: 60
  template:
    metadata:
      labels:
        cloudhopper.dev/client: "${allowed}"
    spec:
      restartPolicy: Never
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 10000
        seccompProfile: {type: RuntimeDefault}
      containers:
        - name: curl
          image: ${CLIENT_IMAGE}
          imagePullPolicy: Never
          command: ["sh", "-ec", "${script}"]
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: {drop: ["ALL"]}
YAML
}
wait_job() { # name -> 0 if Complete, 1 if Failed or timed out
  local name="$1"
  for _ in $(seq 1 90); do
    [[ "$(kubectl -n "$CLIENT_NS" get job "$name" -o jsonpath='{.status.succeeded}')" == "1" ]] && return 0
    [[ "$(kubectl -n "$CLIENT_NS" get job "$name" -o jsonpath='{.status.failed}')" == "1" ]] && return 1
    sleep 1
  done
  return 1
}
ready_pods() {
  kubectl -n "$NS" get pods -l app.kubernetes.io/name=cloudhopper \
    -o jsonpath='{range .items[*]}{.status.conditions[?(@.type=="Ready")].status}{"\n"}{end}' | grep -c True || true
}

docker image inspect "$IMAGE" >/dev/null 2>&1 || docker build -t "$IMAGE" --build-arg GIT_COMMIT=kind-smoke "$ROOT"
docker image inspect "$CLIENT_IMAGE" >/dev/null 2>&1 || docker pull -q "$CLIENT_IMAGE"

echo "==> creating kind cluster $CLUSTER"
kind create cluster --name "$CLUSTER" --config "$ROOT/deploy/kind/cluster.yaml" --kubeconfig "$KUBECONFIG" --wait 120s
[[ "$(kubectl config current-context)" == "kind-$CLUSTER" ]] || fail "unexpected kube context"
kind load docker-image --name "$CLUSTER" "$IMAGE" "$CLIENT_IMAGE" >/dev/null
kubectl -n kube-system rollout status deploy/coredns --timeout=120s >/dev/null

echo "==> applying the kind overlay"
kustomize build "$ROOT/deploy/k8s/overlays/kind" | kubectl apply --server-side -f - >/dev/null
kubectl -n "$NS" rollout status deploy/cloudhopper --timeout=120s >/dev/null
for _ in $(seq 1 60); do [[ "$(ready_pods)" -ge 2 ]] && break; sleep 2; done
[[ "$(ready_pods)" -ge 2 ]] || fail "HPA did not bring the deployment to minReplicas=2"
pass "HPA scaled the deployment to $(ready_pods) ready pods"

nodes="$(kubectl -n "$NS" get pods -l app.kubernetes.io/name=cloudhopper -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort -u | wc -l)"
[[ "$nodes" -ge 2 ]] || fail "pods are not spread across nodes"
pass "pods spread across $nodes nodes"

uid="$(kubectl -n "$NS" exec deploy/cloudhopper -- id -u)"
[[ "$uid" == "10101" ]] || fail "container runs as uid $uid"
pass "container runs as uid 10101"

if kubectl -n "$NS" exec deploy/cloudhopper -- touch /usr/share/nginx/html/pwned 2>/dev/null; then
  fail "root filesystem is writable"
fi
pass "root filesystem is read-only"

if kubectl -n "$NS" run privileged-probe --image="$IMAGE" --restart=Never \
  --overrides='{"spec":{"containers":[{"name":"p","image":"'"$IMAGE"'","securityContext":{"privileged":true}}]}}' \
  >/dev/null 2>&1; then
  fail "restricted Pod Security admission accepted a privileged pod"
fi
pass "restricted Pod Security admission rejects privileged pods"

# kindnet enforces NetworkPolicy through NFQUEUE; on kernels built without it the policies are
# accepted but not enforced, so the deny checks are reported as skipped instead of lying.
NETPOL_ENFORCED=1
if [[ -r /proc/config.gz ]] && ! zcat /proc/config.gz | grep -qE '^CONFIG_NETFILTER_NETLINK_QUEUE=(y|m)'; then
  NETPOL_ENFORCED=0
fi

# Without the egress deny this would succeed (DNS + the game's own Service on port 80).
if [[ "$NETPOL_ENFORCED" == "1" ]]; then
  if kubectl -n "$NS" exec deploy/cloudhopper -- wget -q -T 3 -O /dev/null "http://cloudhopper.${NS}.svc.cluster.local/healthz" 2>/dev/null; then
    fail "egress from the game pod is not blocked"
  fi
  pass "default-deny blocks egress (DNS and in-cluster HTTP) from the game pod"
else
  echo "skip - egress deny check: host kernel lacks CONFIG_NETFILTER_NETLINK_QUEUE (kindnet cannot enforce NetworkPolicy)"
fi

kubectl create namespace "$CLIENT_NS" >/dev/null
kubectl label namespace "$CLIENT_NS" pod-security.kubernetes.io/enforce=restricted >/dev/null
URL="http://cloudhopper.${NS}.svc.cluster.local"
client_job allowed true "curl -fsS --retry 10 --retry-all-errors --retry-delay 2 ${URL}/healthz | grep -qx ok; curl -fsS ${URL}/ | grep -q '<title>Cloudhopper</title>'; curl -fsS ${URL}/src/game.js >/dev/null; curl -fsSI ${URL}/ | grep -qi '^content-security-policy:'; curl -fsS ${URL}/version.json | grep -q cloudhopper"
wait_job allowed || { kubectl -n "$CLIENT_NS" logs job/allowed >&2 || true; fail "labelled client could not reach the game"; }
pass "labelled client reaches /, /healthz, assets and version.json with CSP headers"

if [[ "$NETPOL_ENFORCED" == "1" ]]; then
  client_job denied false "curl -fsS --max-time 5 ${URL}/healthz"
  if wait_job denied; then fail "unlabelled client reached the game: NetworkPolicy not enforced"; fi
  pass "unlabelled client is blocked by NetworkPolicy"
else
  echo "skip - ingress deny check: host kernel lacks CONFIG_NETFILTER_NETLINK_QUEUE (kindnet cannot enforce NetworkPolicy)"
fi

echo "==> draining a worker under the PodDisruptionBudget"
victim="$(kubectl -n "$NS" get pods -l app.kubernetes.io/name=cloudhopper -o jsonpath='{.items[0].spec.nodeName}')"
kubectl drain "$victim" --ignore-daemonsets --delete-emptydir-data --timeout=120s >/dev/null
[[ "$(ready_pods)" -ge 1 ]] || fail "no ready pods during drain"
kubectl -n "$NS" rollout status deploy/cloudhopper --timeout=120s >/dev/null
kubectl uncordon "$victim" >/dev/null
pass "drained $victim with the PDB keeping the game available"

client_job after-drain true "curl -fsS ${URL}/healthz | grep -qx ok"
wait_job after-drain || fail "game unreachable after drain"
pass "game serves traffic after the drain"

echo "kind smoke test passed"
