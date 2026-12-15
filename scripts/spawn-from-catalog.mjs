import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

function ghApi(endpoint, { method = "GET", body = null, allowFailure = false } = {}) {
  const args = ["api", endpoint, "-X", method];
  if (body) {
    args.push("--input", "-");
  }
  try {
    const out = execFileSync("gh", args, {
      input: body ? JSON.stringify(body) : undefined,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    return { status: 200, data: out.trim() ? JSON.parse(out) : null };
  } catch (err) {
    const stderr = err.stderr?.toString() ?? err.message;
    if (allowFailure) {
      return { status: err.status || 1, error: stderr };
    }
    throw new Error(`gh api ${method} ${endpoint} failed: ${stderr}`);
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 2) {
    out[argv[i].replace(/^--/, "")] = argv[i + 1];
  }
  return out;
}

const RESERVED_SLUGS = new Set([
  "cogni",
  "cogni-platform",
  "node-template",
  "starter-dao-webapp",
  "starter-agent-service",
  "operator",
]);

async function main() {
  const args = parseArgs(process.argv);
  const templateId = args["template-id"];
  const targetOwner = args.owner || "cogni-test-org";
  const slug = args.slug;
  const isPrivate = args.private === "true";

  assert.ok(templateId, "--template-id is required");
  assert.ok(slug && /^[a-z0-9][a-z0-9-]*$/.test(slug), "valid kebab --slug is required");
  if (RESERVED_SLUGS.has(slug)) {
    throw new Error(`RESERVED_SLUGS: "${slug}" cannot be minted as a sovereign node`);
  }

  const catalog = JSON.parse(fs.readFileSync(path.resolve("templates/catalog.json"), "utf8"));
  const tpl = catalog.templates.find((t) => t.id === templateId && t.status === "active");
  if (!tpl) {
    throw new Error(`Template "${templateId}" not found or not active in templates/catalog.json`);
  }

  // Record exact template commit SHA prior to generation
  const { data: tplRef } = ghApi(`repos/${tpl.owner}/${tpl.repo}/git/ref/heads/main`);
  const templateCommitSha = tplRef.object.sha;

  // Generate clean-history repo via GitHub Template API (works cleanly for private: true!)
  let repoData;
  const existingCheck = ghApi(`repos/${targetOwner}/${slug}`, { allowFailure: true });
  if (existingCheck.status === 200 && existingCheck.data) {
    const existing = existingCheck.data;
    if (existing.template_repository?.full_name !== `${tpl.owner}/${tpl.repo}`) {
      throw new Error(`422/conflict: existing repo ${targetOwner}/${slug} is not generated from ${tpl.owner}/${tpl.repo}`);
    }
    repoData = existing;
  } else {
    const gen = ghApi(`repos/${tpl.owner}/${tpl.repo}/generate`, {
      method: "POST",
      body: {
        owner: targetOwner,
        name: slug,
        description: `Sovereign Cogni node spawned from template ${tpl.id}`,
        private: isPrivate,
        include_all_branches: false,
      },
    });
    repoData = gen.data;
  }

  // Wait for async main branch population
  let mainRef = null;
  for (let i = 0; i < 15; i++) {
    const r = ghApi(`repos/${targetOwner}/${slug}/git/ref/heads/main`, { allowFailure: true });
    if (r.status === 200 && r.data?.object?.sha) {
      mainRef = r.data;
      break;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  assert.ok(mainRef, `${targetOwner}/${slug} main branch did not become ready`);
  const baseCommitSha = mainRef.object.sha;

  // Check native Actions permissions right after Template API generation!
  const nativeActions = ghApi(`repos/${targetOwner}/${slug}/actions/permissions`);

  // Re-read .cogni/repo-policy.json at exact baseCommitSha (POLICY_IS_BOUND_TO_THE_INHERITED_TREE)
  const { data: policyFile } = ghApi(
    `repos/${targetOwner}/${slug}/contents/.cogni/repo-policy.json?ref=${baseCommitSha}`
  );
  const policy = JSON.parse(Buffer.from(policyFile.content, "base64").toString("utf8"));

  // Resolve commit tree & remove any template-only canary manifests while stamping identity
  const { data: baseCommit } = ghApi(`repos/${targetOwner}/${slug}/git/commits/${baseCommitSha}`);
  const { data: treeData } = ghApi(
    `repos/${targetOwner}/${slug}/git/trees/${baseCommit.tree.sha}?recursive=1`
  );

  // Verify ZERO platform packages/ dir in generated repo!
  const platformPkgFiles = treeData.tree.filter((e) => e.path.startsWith("packages/"));
  assert.equal(platformPkgFiles.length, 0, `Template ${tpl.owner}/${tpl.repo} must contain 0 packages/ files`);

  const nodeId = crypto.randomUUID();
  const repoSpecYaml = [
    `schema_version: "0.2.0"`,
    `node_id: "${nodeId}"`,
    `template_id: "${tpl.id}"`,
    `template_repo: "${tpl.owner}/${tpl.repo}"`,
    `template_commit_sha: "${templateCommitSha}"`,
    `intent:`,
    `  name: ${slug}`,
    `  hook: "Sovereign node spawned from ${tpl.id}"`,
    ``,
  ].join("\n");

  const workloadYaml = [
    `apiVersion: score.dev/v1b1`,
    `metadata:`,
    `  name: app`,
    `containers:`,
    `  app:`,
    `    image: .`,
    `    readinessProbe:`,
    `      httpGet:`,
    `        path: /readyz`,
    `        port: 3200`,
    `resources:`,
    `  web:`,
    `    type: route`,
    `    params:`,
    `      host: ${slug}.cogni-testing.org`,
    `      path: /`,
    `      port: 80`,
    ``,
  ].join("\n");

  const { data: specBlob } = ghApi(`repos/${targetOwner}/${slug}/git/blobs`, {
    method: "POST",
    body: { content: repoSpecYaml, encoding: "utf-8" },
  });
  const { data: workloadBlob } = ghApi(`repos/${targetOwner}/${slug}/git/blobs`, {
    method: "POST",
    body: { content: workloadYaml, encoding: "utf-8" },
  });

  const treeEntries = [
    { path: ".cogni/repo-spec.yaml", mode: "100644", type: "blob", sha: specBlob.sha },
    { path: ".cogni/workloads/app.yaml", mode: "100644", type: "blob", sha: workloadBlob.sha },
  ];
  for (const item of treeData.tree) {
    if (
      item.type === "blob" &&
      item.path.startsWith(".cogni/workloads/") &&
      item.path !== ".cogni/workloads/app.yaml"
    ) {
      treeEntries.push({ path: item.path, mode: "100644", type: "blob", sha: null });
    }
  }

  const { data: newTree } = ghApi(`repos/${targetOwner}/${slug}/git/trees`, {
    method: "POST",
    body: { base_tree: baseCommit.tree.sha, tree: treeEntries },
  });
  const { data: identityCommit } = ghApi(`repos/${targetOwner}/${slug}/git/commits`, {
    method: "POST",
    body: {
      message: `chore(node): set ${slug} identity (${tpl.id})`,
      tree: newTree.sha,
      parents: [baseCommitSha],
    },
  });
  ghApi(`repos/${targetOwner}/${slug}/git/refs/heads/main`, {
    method: "PATCH",
    body: { sha: identityCommit.sha },
  });

  // Ensure canonical repo settings (is_template: false, squash-only, delete-on-merge)
  ghApi(`repos/${targetOwner}/${slug}`, {
    method: "PATCH",
    body: {
      is_template: false,
      allow_squash_merge: true,
      allow_merge_commit: false,
      allow_rebase_merge: false,
      delete_branch_on_merge: true,
    },
  });

  // Install branch protection ruleset derived from policy read at exact baseCommitSha
  const contexts = policy.ruleset.requiredStatusChecks.contexts.map((context) => ({ context }));
  ghApi(`repos/${targetOwner}/${slug}/rulesets`, {
    method: "POST",
    body: {
      name: policy.ruleset.name,
      target: "branch",
      enforcement: "active",
      conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
      rules: [
        { type: "deletion" },
        { type: "non_fast_forward" },
        {
          type: "pull_request",
          parameters: {
            required_approving_review_count: 0,
            dismiss_stale_reviews_on_push: false,
            require_code_owner_review: false,
            require_last_push_approval: false,
            required_review_thread_resolution: false,
            allowed_merge_methods: ["squash"],
          },
        },
        {
          type: "required_status_checks",
          parameters: {
            strict_required_status_checks_policy: false,
            do_not_enforce_on_create: false,
            required_status_checks: contexts,
          },
        },
      ],
    },
  });

  const receipt = {
    repo: `${targetOwner}/${slug}`,
    htmlUrl: repoData.html_url,
    private: isPrivate,
    fork: repoData.fork,
    templateId: tpl.id,
    templateRepo: `${tpl.owner}/${tpl.repo}`,
    templateCommitSha,
    templateRepositoryField: repoData.template_repository?.full_name ?? `${tpl.owner}/${tpl.repo}`,
    nodeId,
    baseCommitSha,
    identityCommitSha: identityCommit.sha,
    blobCountAtBirth: treeData.tree.filter((e) => e.type === "blob").length,
    platformPackagesCount: platformPkgFiles.length,
    nativeActionsEnabledAtBirth: nativeActions.data,
    enforcedRequiredChecks: policy.ruleset.requiredStatusChecks.contexts,
  };
  console.log(JSON.stringify(receipt, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
