import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const policy = JSON.parse(
  readFileSync(new URL("../config/development-agents.json", import.meta.url), "utf8")
);

test("development agents are Pages-first and deny production writes by default", () => {
  assert.equal(policy.platform, "cloudflare-pages");
  assert.equal(policy.principles?.leastPrivilege, true);
  assert.equal(policy.principles?.productionWrites, false);
  assert.equal(policy.principles?.directMainWrites, false);
  for (const action of ["merge_to_main", "production_deploy", "production_database_migration", "secrets_or_permissions_change", "billing_or_payment_change", "private_user_data_access"]) {
    assert.ok(policy.principles.humanApprovalRequiredFor.includes(action), `missing human gate: ${action}`);
  }
});

test("development agent role registry contains unique, well-formed roles", () => {
  assert.ok(Array.isArray(policy.roles));
  assert.ok(policy.roles.length > 0);
  const ids = policy.roles.map(role => role.id);
  assert.equal(new Set(ids).size, ids.length, "role IDs must be unique");
  for (const role of policy.roles) {
    assert.match(role.id, /^[a-z][a-z0-9_]*$/);
    assert.equal(typeof role.purpose, "string");
    assert.ok(role.purpose.trim().length > 0);
    assert.equal(typeof role.mode, "string");
  }
});

test("online agent cannot push, merge, deploy, migrate, or apply patches automatically", () => {
  assert.equal(policy.online?.enabled, true);
  for (const action of ["push_branch", "merge_pull_request", "deploy_production", "run_production_migration", "read_secrets", "apply_patch_automatically", "authorize_production_release", "create_production_release"]) {
    assert.ok(policy.online.forbidden.includes(action), `online forbidden action missing: ${action}`);
  }
  assert.ok(policy.online.capabilities.includes("validate_patch_without_applying"));
});

test("offline agent remains network-isolated and cannot deploy or change application code", () => {
  assert.equal(policy.offline?.enabled, true);
  assert.equal(policy.offline.networkRequired, false);
  for (const action of ["network_requests", "write_application_code", "modify_credentials", "deploy", "production_database_access"]) {
    assert.ok(policy.offline.forbidden.includes(action), `offline forbidden action missing: ${action}`);
  }
  assert.ok(Array.isArray(policy.offline.capabilities));
  assert.ok(policy.offline.capabilities.includes("run_tests"));
});

test("model-assisted development is disabled by default and has no write or execution permissions", () => {
  assert.equal(policy.modelProvider?.defaultMode, "disabled");
  const permissions = policy.modelProvider?.permissions || {};
  for (const permission of ["readRepository", "writeRepository", "executeCommands", "mergePullRequests", "deploy", "applyPatch"]) {
    assert.equal(permissions[permission], false, `model permission must remain disabled: ${permission}`);
  }
  assert.equal(permissions.proposePatch, true);
});
