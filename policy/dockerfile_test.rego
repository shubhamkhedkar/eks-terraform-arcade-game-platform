package dockerfile_test

import rego.v1

import data.dockerfile

good := [[
	{"Cmd": "from", "Value": ["node:24-alpine@sha256:abc", "AS", "build"]},
	{"Cmd": "from", "Value": ["nginx@sha256:def"]},
	{"Cmd": "user", "Value": ["10101:10101"]},
	{"Cmd": "healthcheck", "Value": ["CMD", "true"]},
]]

test_good_dockerfile_passes if {
	count(dockerfile.deny) == 0 with input as good
}

test_unpinned_base_denied if {
	bad := [[{"Cmd": "from", "Value": ["nginx:1.30"]}, {"Cmd": "user", "Value": ["10101"]}, {"Cmd": "healthcheck", "Value": ["CMD", "true"]}]]
	some msg in dockerfile.deny with input as bad
	contains(msg, "pinned by digest")
}

test_missing_user_denied if {
	bad := [[{"Cmd": "from", "Value": ["nginx@sha256:def"]}, {"Cmd": "healthcheck", "Value": ["CMD", "true"]}]]
	some msg in dockerfile.deny with input as bad
	contains(msg, "non-root USER")
}

test_root_final_user_denied if {
	bad := [[{"Cmd": "from", "Value": ["nginx@sha256:def"]}, {"Cmd": "user", "Value": ["10101"]}, {"Cmd": "user", "Value": ["root"]}, {"Cmd": "healthcheck", "Value": ["CMD", "true"]}]]
	some msg in dockerfile.deny with input as bad
	contains(msg, "must not be root")
}

test_low_uid_denied if {
	bad := [[{"Cmd": "from", "Value": ["nginx@sha256:def"]}, {"Cmd": "user", "Value": ["101"]}, {"Cmd": "healthcheck", "Value": ["CMD", "true"]}]]
	some msg in dockerfile.deny with input as bad
	contains(msg, "high UID")
}

test_missing_healthcheck_and_add_denied if {
	bad := [[{"Cmd": "from", "Value": ["nginx@sha256:def"]}, {"Cmd": "user", "Value": ["10101"]}, {"Cmd": "add", "Value": ["x", "/x"]}]]
	msgs := dockerfile.deny with input as bad
	some a in msgs
	contains(a, "HEALTHCHECK")
	some b in msgs
	contains(b, "COPY instead of ADD")
}

test_named_user_denied if {
	bad := [[{"Cmd": "from", "Value": ["nginx@sha256:def"]}, {"Cmd": "user", "Value": ["nginx"]}, {"Cmd": "healthcheck", "Value": ["CMD", "true"]}]]
	some msg in dockerfile.deny with input as bad
	contains(msg, "numeric UID")
}
