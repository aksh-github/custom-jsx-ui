import type { Child } from "./jsx";

export interface RenderResult {
  html: string;
  head: string;
  redirect: string | null;
  status: number;
}
export function renderToString(render: () => Child, options?: { url?: string; data?: unknown }): RenderResult;
export function serializeSSRData(data: unknown): string;

export interface HeadEntry {
  title?: string | null;
  titleTemplate?: string | null;
  tags: { key: string; tag: string; attrs: Record<string, string>; text?: string }[];
}
export function renderHead(entries?: HeadEntry[]): string;
