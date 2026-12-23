/**
 * Lightweight targeted persistence helpers so single characters, environments,
 * drafts, storyboards, covers, and panel updates persist immediately to
 * /api/projects/patch-entity (<64KB, safe even on pagehide/F5).
 */
export type EntityPatchKind = "character" | "environment" | "outfit" | "chapter" | "panel";

export interface PersistEntityPatchInput {
  projectId: string;
  kind: EntityPatchKind;
  entityId?: string;
  chapterId?: string;
  patch: Record<string, unknown>;
  keepalive?: boolean;
}

export async function patchProjectEntity(
  input: PersistEntityPatchInput,
): Promise<{ ok: boolean; revision?: number }> {
  try {
    const body = JSON.stringify({
      projectId: input.projectId,
      kind: input.kind,
      entityId: input.entityId,
      chapterId: input.chapterId,
      patch: input.patch,
    });
    const canKeepAlive = Boolean(input.keepalive) && body.length < 58_000;
    const res = await fetch("/api/projects/patch-entity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: canKeepAlive,
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as { ok?: boolean; revision?: number };
    return {
      ok: Boolean(json?.ok),
      revision: typeof json?.revision === "number" ? json.revision : undefined,
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Computes a fast fingerprint of high-value assets (images, drafts, storyboards,
 * angles, covers) so App.tsx flushes immediately (0ms debounce) whenever any of
 * them change instead of waiting for a typing debounce.
 */
export function computeCriticalAssetsSignature(
  projects: Array<{
    id: string;
    characters?: Array<{ id: string; portraitUrl?: string | null; referenceApproved?: boolean }>;
    environments?: Array<{
      id: string;
      referenceUrl?: string | null;
      referenceAngles?: { splitAt?: string };
      sheetMode?: string;
    }>;
    chapters?: Array<{
      id: string;
      coverImageUrl?: string | null;
      activeRevisionId?: string | null;
      revisions?: Array<{ id: string; text?: string }>;
      plan?: { approvalStatus?: string };
      panels?: Array<{ id: string; imageUrl?: string | null; approvalStatus?: string }>;
    }>;
  }>,
): string {
  const parts: string[] = [];
  for (const p of projects) {
    parts.push(`P:${p.id}`);
    for (const c of p.characters || []) {
      parts.push(`C:${c.id}:${c.portraitUrl || ""}:${c.referenceApproved ? 1 : 0}`);
    }
    for (const e of p.environments || []) {
      parts.push(
        `E:${e.id}:${e.referenceUrl || ""}:${e.referenceAngles?.splitAt || ""}:${e.sheetMode || ""}`,
      );
    }
    for (const ch of p.chapters || []) {
      const activeRev = ch.revisions?.find((r) => r.id === ch.activeRevisionId);
      const revLen = activeRev?.text?.length || 0;
      parts.push(
        `H:${ch.id}:${ch.coverImageUrl || ""}:${ch.activeRevisionId || ""}:${ch.revisions?.length || 0}:${revLen}:${ch.plan?.approvalStatus || ""}:${ch.panels?.length || 0}`,
      );
      for (const pan of ch.panels || []) {
        if (pan.imageUrl) {
          parts.push(`N:${pan.id}:${pan.imageUrl}:${pan.approvalStatus || ""}`);
        }
      }
    }
  }
  return parts.join("|");
}
