# Conftest policy for the Dockerfile (parsed by conftest's dockerfile parser).
package dockerfile

import rego.v1

# Works whether conftest hands us one stage list or a list of files.
instructions := [i | walk(input, [_, i]); is_object(i); is_string(i.Cmd)]

froms := [i | some i in instructions; i.Cmd == "from"]

users := [i | some i in instructions; i.Cmd == "user"]

deny contains msg if {
	some f in froms
	image := f.Value[0]
	not contains(image, "@sha256:")
	msg := sprintf("FROM %s must be pinned by digest", [image])
}

deny contains msg if {
	count(users) == 0
	msg := "Dockerfile must switch to a non-root USER"
}

deny contains msg if {
	count(users) > 0
	last := users[count(users) - 1]
	name := split(last.Value[0], ":")[0]
	name in {"root", "0"}
	msg := "The final USER must not be root"
}

deny contains msg if {
	count(users) > 0
	last := users[count(users) - 1]
	uid := to_number(split(last.Value[0], ":")[0])
	uid < 10000
	msg := sprintf("The final USER should be a high UID (>= 10000), got %v", [uid])
}

deny contains msg if {
	not any_healthcheck
	msg := "Dockerfile must define a HEALTHCHECK"
}

any_healthcheck if {
	some i in instructions
	i.Cmd == "healthcheck"
}

deny contains msg if {
	some i in instructions
	i.Cmd == "add"
	msg := "Use COPY instead of ADD"
}

# Kubernetes runAsNonRoot can only verify numeric UIDs.
deny contains msg if {
	count(users) > 0
	last := users[count(users) - 1]
	name := split(last.Value[0], ":")[0]
	not regex.match(`^[0-9]+$`, name)
	msg := sprintf("The final USER must be a numeric UID, got %q", [name])
}
