/**
 * @cogni-test-org/node-app
 * Compiled shared UI app shell (replaces private source-only transpilePackages shell).
 * @public
 */

import type { NodeHost } from "@cogni-test-org/node-host";

export interface NavItem {
  readonly href: string;
  readonly label: string;
}

export interface NodeAppConfig {
  readonly name: string;
  readonly tagline: string;
  readonly accentClass?: string;
  readonly navItems: readonly NavItem[];
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderAppShellHtml(config: NodeAppConfig, host: NodeHost): string {
  const navLinks = config.navItems
    .map((item) => `<a class="px-3 py-1 rounded text-sm" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`)
    .join(" ");
  const badges = host.statusBadges
    .map((b) => `<span class="inline-flex px-2 py-0.5 rounded text-xs" data-badge-id="${escapeHtml(b.id)}">${escapeHtml(b.label)}</span>`)
    .join(" ");
  const toolList = [...host.tools.keys()]
    .map((id) => `<li class="font-mono text-xs">${escapeHtml(id)}</li>`)
    .join("");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(config.name)}</title></head>
<body class="min-h-screen p-6">
  <header class="flex items-center justify-between border-b pb-4">
    <div>
      <h1 class="text-xl font-bold">${escapeHtml(config.name)}</h1>
      <p class="text-sm">${escapeHtml(config.tagline)}</p>
    </div>
    <nav class="flex gap-2">${navLinks}</nav>
  </header>
  <main class="mt-6 space-y-4">
    <div class="flex gap-2" data-badges>${badges}</div>
    <p data-template-id="${escapeHtml(host.config.templateId)}">Node: ${escapeHtml(host.config.slug)} (${escapeHtml(host.config.version ?? "unknown")})</p>
    <ul data-tools>${toolList}</ul>
  </main>
</body>
</html>`;
}
