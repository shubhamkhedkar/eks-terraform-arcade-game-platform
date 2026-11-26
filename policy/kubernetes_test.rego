package kubernetes_test

import rego.v1

import data.kubernetes

good_deployment := {
	"apiVersion": "apps/v1",
	"kind": "Deployment",
	"metadata": {"name": "web", "namespace": "app"},
	"spec": {"template": {
		"metadata": {"labels": {"app": "web"}},
		"spec": {
			"automountServiceAccountToken": false,
			"securityContext": {"runAsNonRoot": true, "seccompProfile": {"type": "RuntimeDefault"}},
			"containers": [{
				"name": "web",
				"image": "registry.example.com/web:1.2.3",
				"readinessProbe": {"httpGet": {"path": "/", "port": 8080}},
				"livenessProbe": {"httpGet": {"path": "/", "port": 8080}},
				"resources": {"requests": {"cpu": "10m", "memory": "16Mi"}, "limits": {"cpu": "100m", "memory": "32Mi"}},
				"securityContext": {"readOnlyRootFilesystem": true, "allowPrivilegeEscalation": false, "capabilities": {"drop": ["ALL"]}},
			}],
		},
	}},
}

supporting := [
	{"kind": "Namespace", "metadata": {"name": "app", "labels": {"pod-security.kubernetes.io/enforce": "restricted"}}},
	{"kind": "NetworkPolicy", "metadata": {"name": "deny", "namespace": "app"}, "spec": {"podSelector": {}, "policyTypes": ["Ingress", "Egress"]}},
	{"kind": "PodDisruptionBudget", "metadata": {"name": "web", "namespace": "app"}, "spec": {"selector": {"matchLabels": {"app": "web"}}}},
	{"kind": "HorizontalPodAutoscaler", "metadata": {"name": "web", "namespace": "app"}, "spec": {"minReplicas": 2, "scaleTargetRef": {"kind": "Deployment", "name": "web"}}},
]

bundle(objs) := [{"path": "rendered.yaml", "contents": o} | some o in objs]

test_compliant_bundle_passes if {
	count(kubernetes.deny) == 0 with input as bundle(array.concat([good_deployment], supporting))
}

test_root_container_denied if {
	d := json.patch(good_deployment, [{"op": "remove", "path": "/spec/template/spec/securityContext/runAsNonRoot"}])
	some msg in kubernetes.deny with input as bundle(array.concat([d], supporting))
	contains(msg, "runAsNonRoot")
}

test_writable_rootfs_and_caps_denied if {
	d := json.patch(good_deployment, [{"op": "replace", "path": "/spec/template/spec/containers/0/securityContext", "value": {}}])
	msgs := kubernetes.deny with input as bundle(array.concat([d], supporting))
	some a in msgs
	contains(a, "readOnlyRootFilesystem")
	some b in msgs
	contains(b, "allowPrivilegeEscalation")
	some c in msgs
	contains(c, "drop ALL")
}

test_missing_limits_and_probes_denied if {
	d := json.patch(good_deployment, [
		{"op": "remove", "path": "/spec/template/spec/containers/0/resources/limits"},
		{"op": "remove", "path": "/spec/template/spec/containers/0/livenessProbe"},
	])
	msgs := kubernetes.deny with input as bundle(array.concat([d], supporting))
	some a in msgs
	contains(a, "resources.limits.cpu")
	some b in msgs
	contains(b, "livenessProbe")
}

test_latest_and_untagged_images_denied if {
	latest := json.patch(good_deployment, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "web:latest"}])
	some a in kubernetes.deny with input as bundle(array.concat([latest], supporting))
	contains(a, "pinned")
	untagged := json.patch(good_deployment, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "registry.example.com:5000/web"}])
	some b in kubernetes.deny with input as bundle(array.concat([untagged], supporting))
	contains(b, "pinned")
}

test_digest_pinned_image_allowed if {
	d := json.patch(good_deployment, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "web@sha256:abc"}])
	count(kubernetes.deny) == 0 with input as bundle(array.concat([d], supporting))
}

test_missing_pdb_hpa_and_netpol_denied if {
	msgs := kubernetes.deny with input as bundle([good_deployment, supporting[0]])
	some a in msgs
	contains(a, "PodDisruptionBudget")
	some b in msgs
	contains(b, "HorizontalPodAutoscaler")
	some c in msgs
	contains(c, "default-deny")
}

test_fixed_replicas_with_hpa_denied if {
	d := json.patch(good_deployment, [{"op": "add", "path": "/spec/replicas", "value": 3}])
	some msg in kubernetes.deny with input as bundle(array.concat([d], supporting))
	contains(msg, "HPA-managed")
}

test_namespace_without_restricted_pss_denied if {
	some msg in kubernetes.deny with input as bundle([{"kind": "Namespace", "metadata": {"name": "x", "labels": {}}}])
	contains(msg, "restricted")
}

test_open_load_balancer_denied if {
	open := {"kind": "Service", "metadata": {"name": "lb"}, "spec": {"type": "LoadBalancer", "loadBalancerSourceRanges": ["0.0.0.0/0"]}}
	some a in kubernetes.deny with input as bundle([open])
	contains(a, "0.0.0.0/0")
	bare := {"kind": "Service", "metadata": {"name": "lb"}, "spec": {"type": "LoadBalancer"}}
	some b in kubernetes.deny with input as bundle([bare])
	contains(b, "must set loadBalancerSourceRanges")
}

test_nodeport_denied if {
	some msg in kubernetes.deny with input as bundle([{"kind": "Service", "metadata": {"name": "np"}, "spec": {"type": "NodePort"}}])
	contains(msg, "NodePort")
}
