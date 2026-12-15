/**
 * @cogni-test-org/extension-kit
 * Pure composition contract and add-only registration helpers for Cogni sovereign nodes.
 * @public
 */

export interface PlatformTool<Host = unknown> {
  readonly id: string;
  readonly description: string;
  readonly execute: (host: Host, input?: Record<string, unknown>) => Promise<unknown> | unknown;
}

export interface PlatformRoute<Host = unknown> {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly summary: string;
  readonly handler: (host: Host) => Promise<{ status: number; body: unknown }> | { status: number; body: unknown };
}

/** @beta Declarative status badge contributed by a sovereign node plugin. */
export interface StatusBadge {
  readonly id: string;
  readonly label: string;
  readonly tone?: "ok" | "warn";
}

export interface NodeExtensions<Host = unknown> {
  readonly tools?: (host: Host) => readonly PlatformTool<Host>[];
  readonly routes?: (host: Host) => readonly PlatformRoute<Host>[];
  readonly statusBadges?: (host: Host) => readonly StatusBadge[];
}

export function defineNodeExtensions<Host>(
  declaration: NodeExtensions<Host>
): Readonly<NodeExtensions<Host>> {
  return Object.freeze({ ...declaration });
}

export function assertValidNodeToolId(nodeSlug: string, id: string): void {
  if (id.startsWith("core__")) {
    throw new Error(`NODE_OWNS_ITS_PREFIX: tool id "${id}" cannot use reserved core__ prefix`);
  }
  const expectedPrefix = `${nodeSlug}__`;
  if (!id.startsWith(expectedPrefix) || id.length <= expectedPrefix.length) {
    throw new Error(`NODE_OWNS_ITS_PREFIX: tool id "${id}" must start with "${expectedPrefix}"`);
  }
}

export function addOnly<T extends { readonly id?: string; readonly path?: string; readonly method?: string }>(
  targetMap: Map<string, T>,
  items: readonly T[],
  keyFn: (item: T) => string,
  label: string
): void {
  for (const item of items) {
    const key = keyFn(item);
    if (targetMap.has(key)) {
      throw new Error(`NODE_ADDS_ONLY: duplicate ${label} key "${key}"`);
    }
    targetMap.set(key, item);
  }
}
