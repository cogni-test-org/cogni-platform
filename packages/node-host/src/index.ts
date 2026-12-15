/**
 * @cogni-test-org/node-host
 * Composable node runtime host, shared HTTP route cores, and conformance runner.
 * @public
 */

import http from "node:http";
import assert from "node:assert/strict";
import {
  addOnly,
  assertValidNodeToolId,
  type NodeExtensions,
  type PlatformRoute,
  type PlatformTool,
  type StatusBadge,
} from "@cogni-test-org/extension-kit";

export const PLATFORM_TRAIN_VERSION = "0.2.0";

export interface NodeHostConfig {
  readonly slug: string;
  readonly nodeId: string;
  readonly templateId: string;
  readonly name: string;
  readonly hook: string;
  readonly version?: string;
  readonly buildSha?: string;
}

export interface NodeHost {
  readonly config: NodeHostConfig;
  readonly tools: ReadonlyMap<string, PlatformTool<NodeHost>>;
  readonly routes: ReadonlyMap<string, PlatformRoute<NodeHost>>;
  readonly statusBadges: readonly StatusBadge[];
}

export function createNodeHost(input: {
  readonly config: NodeHostConfig;
  readonly extensions?: Readonly<NodeExtensions<NodeHost>>;
  readonly renderHomeHtml?: (host: NodeHost) => string;
}): NodeHost {
  const tools = new Map<string, PlatformTool<NodeHost>>();
  const routes = new Map<string, PlatformRoute<NodeHost>>();
  const statusBadges: StatusBadge[] = [
    { id: "core.platform", label: `Platform ${PLATFORM_TRAIN_VERSION}`, tone: "ok" },
  ];

  const host: NodeHost = {
    config: {
      ...input.config,
      version: input.config.version ?? PLATFORM_TRAIN_VERSION,
      buildSha: input.config.buildSha ?? process.env.BUILD_SHA ?? "local",
    },
    tools,
    routes,
    statusBadges,
  };

  const coreTools: PlatformTool<NodeHost>[] = [
    {
      id: "core__health",
      description: "Returns platform readiness",
      execute: (h) => ({ ok: true, slug: h.config.slug, platformTrain: PLATFORM_TRAIN_VERSION }),
    },
    {
      id: "core__version",
      description: "Returns version and buildSha",
      execute: (h) => ({
        version: h.config.version,
        buildSha: h.config.buildSha,
        platformTrain: PLATFORM_TRAIN_VERSION,
      }),
    },
  ];
  addOnly(tools, coreTools, (t) => t.id, "core tool");

  const coreRoutes: PlatformRoute<NodeHost>[] = [
    {
      method: "GET",
      path: "/readyz",
      summary: "Readiness probe",
      handler: (h) => ({ status: 200, body: { ready: true, node: h.config.slug } }),
    },
    {
      method: "GET",
      path: "/version",
      summary: "Version and buildSha",
      handler: (h) => ({
        status: 200,
        body: {
          version: h.config.version,
          buildSha: h.config.buildSha,
          platformTrain: PLATFORM_TRAIN_VERSION,
          templateId: h.config.templateId,
        },
      }),
    },
    {
      method: "GET",
      path: "/.well-known/agent.json",
      summary: "Agent and node identity discovery",
      handler: (h) => ({
        status: 200,
        body: {
          name: "Cogni Node API",
          version: "v1",
          buildSha: h.config.buildSha,
          platformTrain: PLATFORM_TRAIN_VERSION,
          templateId: h.config.templateId,
          identity: {
            nodeId: h.config.nodeId,
            name: h.config.slug,
            displayName: h.config.name,
            hook: h.config.hook,
          },
          tools: [...h.tools.keys()],
        },
      }),
    },
    {
      method: "GET",
      path: "/api/v1/info",
      summary: "Composed node runtime summary",
      handler: (h) => ({
        status: 200,
        body: {
          slug: h.config.slug,
          nodeId: h.config.nodeId,
          templateId: h.config.templateId,
          platformTrain: PLATFORM_TRAIN_VERSION,
          tools: [...h.tools.keys()],
          routes: [...h.routes.keys()],
        },
      }),
    },
    {
      method: "GET",
      path: "/api/v1/capabilities",
      summary: "Platform capability manifest including tools, routes, and badges",
      handler: (h) => ({
        status: 200,
        body: {
          platformTrain: PLATFORM_TRAIN_VERSION,
          templateId: h.config.templateId,
          tools: [...h.tools.keys()],
          routes: [...h.routes.keys()],
          statusBadges: h.statusBadges,
        },
      }),
    },
  ];
  addOnly(routes, coreRoutes, (r) => `${r.method} ${r.path}`, "core route");

  if (input.extensions?.tools) {
    const extTools = input.extensions.tools(host);
    for (const tool of extTools) {
      assertValidNodeToolId(host.config.slug, tool.id);
    }
    addOnly(tools, extTools, (t) => t.id, "node tool");
  }
  if (input.extensions?.routes) {
    const extRoutes = input.extensions.routes(host);
    for (const route of extRoutes) {
      if (!route.path.startsWith(`/api/v1/${host.config.slug}/`)) {
        throw new Error(
          `NODE_OWNS_ITS_PREFIX: route "${route.path}" must live under /api/v1/${host.config.slug}/`
        );
      }
    }
    addOnly(routes, extRoutes, (r) => `${r.method} ${r.path}`, "node route");
  }
  if (input.extensions?.statusBadges) {
    const seen = new Set(statusBadges.map((b) => b.id));
    for (const badge of input.extensions.statusBadges(host)) {
      if (seen.has(badge.id)) {
        throw new Error(`NODE_ADDS_ONLY: duplicate statusBadge id "${badge.id}"`);
      }
      seen.add(badge.id);
      statusBadges.push(badge);
    }
  }

  return host;
}

export function createNodeHttpServer(
  host: NodeHost,
  options?: { readonly renderHomeHtml?: (host: NodeHost) => string }
): http.Server {
  return http.createServer(async (req, res) => {
    const method = (req.method ?? "GET").toUpperCase();
    const urlPath = (req.url ?? "/").split("?")[0] ?? "/";

    if (method === "GET" && urlPath === "/" && options?.renderHomeHtml) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(options.renderHomeHtml(host));
      return;
    }

    if (method === "GET" && urlPath.startsWith("/api/v1/tools/")) {
      const toolId = decodeURIComponent(urlPath.slice("/api/v1/tools/".length));
      const tool = host.tools.get(toolId);
      if (!tool) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "tool_not_found", toolId }));
        return;
      }
      const result = await tool.execute(host, {});
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ toolId, result }));
      return;
    }

    const route = host.routes.get(`${method} ${urlPath}`);
    if (!route) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found", path: urlPath }));
      return;
    }

    const out = await route.handler(host);
    res.writeHead(out.status, { "content-type": "application/json" });
    res.end(JSON.stringify(out.body));
  });
}

export async function runPlatformConformance(host: NodeHost): Promise<{
  readonly ok: true;
  readonly toolCount: number;
  readonly routeCount: number;
  readonly platformTrain: string;
}> {
  assert.ok(host.tools.has("core__health"), "missing core__health");
  assert.ok(host.tools.has("core__version"), "missing core__version");

  for (const requiredRoute of [
    "GET /readyz",
    "GET /version",
    "GET /.well-known/agent.json",
    "GET /api/v1/info",
    "GET /api/v1/capabilities",
  ]) {
    const route = host.routes.get(requiredRoute);
    if (!route) {
      throw new Error(`missing required platform route ${requiredRoute}`);
    }
    const out = await route.handler(host);
    assert.equal(out.status, 200, `expected 200 from ${requiredRoute}`);
  }

  for (const id of host.tools.keys()) {
    if (!id.startsWith("core__")) {
      assertValidNodeToolId(host.config.slug, id);
    }
  }

  return {
    ok: true,
    toolCount: host.tools.size,
    routeCount: host.routes.size,
    platformTrain: PLATFORM_TRAIN_VERSION,
  };
}
