/** What every Genie tool returns to the browser and to storage: a typed result or a typed refusal. */
export type ToolOutcome =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: { code: string; message: string } & Record<string, unknown> };

export function isToolOutcome(value: unknown): value is ToolOutcome {
  return typeof value === 'object' && value !== null && 'ok' in value;
}
