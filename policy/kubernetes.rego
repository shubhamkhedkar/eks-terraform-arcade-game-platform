# Conftest policy for rendered Kustomize output (run with --combine so cross-object rules work).
package kubernetes

import rego.v1

workloads := {"Deployment", "StatefulSet", "DaemonSet"}

docs := [d | some i; d := input[i].contents]

workload_docs := [d | some d in docs; workloads[d.kind]]

containers(d) := array.concat(object.get(d.spec.template.spec, "containers", []), object.get(d.spec.template.spec, "initContainers", []))

deny contains msg if {
	some d in workload_docs
	not d.spec.template.spec.securityContext.runAsNonRoot
	msg := sprintf("%s/%s: pod securityContext.runAsNonRoot must be true", [d.kind, d.metadata.name])
}

deny contains msg if {
	some d in workload_docs
	d.spec.template.spec.securityContext.seccompProfile.type != "RuntimeDefault"
	msg := sprintf("%s/%s: seccompProfile must be RuntimeDefault", [d.kind, d.metadata.name])
}

deny contains msg if {
	some d in workload_docs
	object.get(d.spec.template.spec, "automountServiceAccountToken", true) != false
	msg := sprintf("%s/%s: automountServiceAccountToken must be false", [d.kind, d.metadata.name])
}

deny contains msg if {
	some d in workload_docs
	some c in containers(d)
	not c.securityContext.readOnlyRootFilesystem
	msg := sprintf("%s/%s: container %s needs readOnlyRootFilesystem", [d.kind, d.metadata.name, c.name])
}

deny contains msg if {
	some d in workload_docs
	some c in containers(d)
	object.get(c, ["securityContext", "allowPrivilegeEscalation"], true) != false
	msg := sprintf("%s/%s: container %s must set allowPrivilegeEscalation=false", [d.kind, d.metadata.name, c.name])
}

deny contains msg if {
	some d in workload_docs
	some c in containers(d)
	not "ALL" in object.get(c, ["securityContext", "capabilities", "drop"], [])
	msg := sprintf("%s/%s: container %s must drop ALL capabilities", [d.kind, d.metadata.name, c.name])
}

deny contains msg if {
	some d in workload_docs
	some c in containers(d)
	some field in ["requests", "limits"]
	some res in ["cpu", "memory"]
	not c.resources[field][res]
	msg := sprintf("%s/%s: container %s is missing resources.%s.%s", [d.kind, d.metadata.name, c.name, field, res])
}

deny contains msg if {
	some d in workload_docs
	some c in d.spec.template.spec.containers
	some probe in ["readinessProbe", "livenessProbe"]
	not c[probe]
	msg := sprintf("%s/%s: container %s is missing %s", [d.kind, d.metadata.name, c.name, probe])
}

deny contains msg if {
	some d in workload_docs
	some c in containers(d)
	image_untagged_or_latest(c.image)
	msg := sprintf("%s/%s: container %s image %q must be pinned to a tag other than latest", [d.kind, d.metadata.name, c.name, c.image])
}

image_untagged_or_latest(image) if endswith(image, ":latest")

image_untagged_or_latest(image) if {
	not contains(image, "@")
	parts := split(image, "/")
	not contains(parts[count(parts) - 1], ":")
}

deny contains msg if {
	some d in docs
	d.kind == "Namespace"
	object.get(d.metadata, ["labels", "pod-security.kubernetes.io/enforce"], "") != "restricted"
	msg := sprintf("Namespace/%s must enforce the restricted Pod Security Standard", [d.metadata.name])
}

deny contains msg if {
	some d in docs
	d.kind == "Service"
	d.spec.type == "LoadBalancer"
	count(object.get(d.spec, "loadBalancerSourceRanges", [])) == 0
	msg := sprintf("Service/%s: LoadBalancer services must set loadBalancerSourceRanges", [d.metadata.name])
}

deny contains msg if {
	some d in docs
	d.kind == "Service"
	some r in object.get(d.spec, "loadBalancerSourceRanges", [])
	r == "0.0.0.0/0"
	msg := sprintf("Service/%s: loadBalancerSourceRanges must not include 0.0.0.0/0", [d.metadata.name])
}

deny contains msg if {
	some d in docs
	d.kind == "Service"
	d.spec.type == "NodePort"
	msg := sprintf("Service/%s: NodePort services are not allowed", [d.metadata.name])
}

# Every namespace with workloads needs a default-deny NetworkPolicy.
deny contains msg if {
	some d in workload_docs
	ns := d.metadata.namespace
	not default_deny_in(ns)
	msg := sprintf("namespace %s has no default-deny NetworkPolicy", [ns])
}

default_deny_in(ns) if {
	some p in docs
	p.kind == "NetworkPolicy"
	p.metadata.namespace == ns
	p.spec.podSelector == {}
	"Ingress" in p.spec.policyTypes
	"Egress" in p.spec.policyTypes
}

# Every Deployment needs a PDB and an HPA targeting it, and must leave replicas to the HPA.
deny contains msg if {
	some d in workload_docs
	d.kind == "Deployment"
	not has_pdb(d)
	msg := sprintf("Deployment/%s has no PodDisruptionBudget", [d.metadata.name])
}

deny contains msg if {
	some d in workload_docs
	d.kind == "Deployment"
	not has_hpa(d)
	msg := sprintf("Deployment/%s has no HorizontalPodAutoscaler", [d.metadata.name])
}

deny contains msg if {
	some d in workload_docs
	d.kind == "Deployment"
	has_hpa(d)
	d.spec.replicas
	msg := sprintf("Deployment/%s sets spec.replicas but is HPA-managed", [d.metadata.name])
}

has_pdb(d) if {
	some p in docs
	p.kind == "PodDisruptionBudget"
	p.metadata.namespace == d.metadata.namespace
	every k, v in p.spec.selector.matchLabels {
		d.spec.template.metadata.labels[k] == v
	}
}

has_hpa(d) if {
	some h in docs
	h.kind == "HorizontalPodAutoscaler"
	h.metadata.namespace == d.metadata.namespace
	h.spec.scaleTargetRef.kind == "Deployment"
	h.spec.scaleTargetRef.name == d.metadata.name
	h.spec.minReplicas >= 2
}
