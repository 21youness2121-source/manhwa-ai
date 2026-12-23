import assert from "node:assert/strict";
import test from "node:test";
import { createSeedProject } from "../data/seedProject";
import { computeCriticalAssetsSignature } from "./storeSync";

test("computeCriticalAssetsSignature reacts immediately to character, environment, angle, cover, draft, and panel changes", () => {
  const base = createSeedProject();
  const s0 = computeCriticalAssetsSignature([base]);

  // Character portrait change
  const withChar = {
    ...base,
    characters: base.characters.map((c, idx) =>
      idx === 0 ? { ...c, portraitUrl: "/api/media/new-char.jpg" } : c,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withChar]), s0);

  // Environment sheet & split angles change
  const withEnv = {
    ...base,
    environments: base.environments.map((e, idx) =>
      idx === 0 ? { ...e, referenceUrl: "/api/media/new-env.jpg" } : e,
    ),
  };
  const sEnv = computeCriticalAssetsSignature([withEnv]);
  assert.notEqual(sEnv, s0);

  const withAngles = {
    ...withEnv,
    environments: withEnv.environments.map((e, idx) =>
      idx === 0
        ? {
            ...e,
            referenceAngles: {
              establishing: "/api/media/a.jpg",
              reverse: "/api/media/b.jpg",
              depth: "/api/media/c.jpg",
              splitAt: "2026-12-23T12:55:00.000Z",
            },
          }
        : e,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withAngles]), sEnv);

  // Chapter cover change
  const withCover = {
    ...base,
    chapters: base.chapters.map((ch, idx) =>
      idx === 0 ? { ...ch, coverImageUrl: "/api/media/cover.jpg" } : ch,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withCover]), s0);

  // Chapter draft revision change
  const withDraft = {
    ...base,
    chapters: base.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            activeRevisionId: "rev-new",
            revisions: [...ch.revisions, { ...ch.revisions[0], id: "rev-new", text: "نص مسودة جديدة" }],
          }
        : ch,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withDraft]), s0);

  // Panel image change
  const withPanelImg = {
    ...base,
    chapters: base.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            panels: ch.panels.map((p, pi) =>
              pi === 0 ? { ...p, imageUrl: "/api/media/panel-1.jpg" } : p,
            ),
          }
        : ch,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withPanelImg]), s0);

  // Identical state keeps identical signature
  assert.equal(computeCriticalAssetsSignature([base]), s0);
});
