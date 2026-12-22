import assert from "node:assert/strict";
import test from "node:test";
import { createSeedProject } from "../data/seedProject";
import {
  buildFailoverQueue,
  buildIdentityLockSummary,
  buildQuotaEntries,
  createEmptyQuotaLedger,
  isQuotaOrRateLimitError,
  summarizeQuotaTotals,
} from "./quotaFailover";
import { analyzeProjectLinks, autoRepairProjectLinks } from "./projectLinker";

test("isQuotaOrRateLimitError recognizes 429, RESOURCE_EXHAUSTED, and quota messages", () => {
  assert.equal(isQuotaOrRateLimitError(new Error("HTTP 429 Too Many Requests")), true);
  assert.equal(isQuotaOrRateLimitError(new Error("RESOURCE_EXHAUSTED: quota exceeded")), true);
  assert.equal(isQuotaOrRateLimitError(new Error("UPSTREAM_429")), true);
  assert.equal(isQuotaOrRateLimitError(new Error("Invalid JSON syntax")), false);
});

test("buildFailoverQueue skips exhausted and unconfigured providers automatically", () => {
  const ledger = createEmptyQuotaLedger("2026-12-22");
  ledger.providers["gemini-image"].usedToday = 40;
  ledger.providers["gemini-image"].dailyLimit = 40; // exhausted!
  ledger.providers["cloudflare-ai"].usedToday = 10;
  ledger.providers["cloudflare-ai"].dailyLimit = 80;

  const configured = {
    "gemini-image": true,
    "cloudflare-ai": true,
    "pollinations-free": true,
    comfyui: false,
  };

  const { queue, skippedExhausted } = buildFailoverQueue(
    "gemini-image",
    "image",
    configured,
    ledger,
  );

  assert.deepEqual(skippedExhausted, ["gemini-image"]);
  assert.deepEqual(queue, ["cloudflare-ai", "pollinations-free"]);

  const entries = buildQuotaEntries(ledger, configured);
  const totals = summarizeQuotaTotals(entries);
  assert.equal(totals.exhaustedCount, 1);
  assert.equal(totals.readyImageProviders, 2);
  assert.equal(totals.imageRemaining, 70 + 60);
});

test("buildIdentityLockSummary produces concise preserved character/style summary", () => {
  const summary = buildIdentityLockSummary({
    styleName: "مانهوا كورية",
    characterNames: ["طارق المنير", "ليلى الحداد"],
    environmentName: "مرصد الرماد",
    seed: 77421,
    hasCharacterRefs: true,
  });
  assert.ok(summary.includes("طارق المنير"));
  assert.ok(summary.includes("seed:77421"));
  assert.ok(summary.includes("مراجع بصرية"));
});

test("analyzeProjectLinks and autoRepairProjectLinks fix missing panel links and continuity", () => {
  const project = createSeedProject();
  const broken = {
    ...project,
    chapters: project.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            panels: ch.panels.map((p, pIdx) =>
              pIdx === 1
                ? {
                    ...p,
                    characterIds: [],
                    outfitId: undefined,
                    environmentId: "",
                    priorState: "",
                    resultingState: "",
                  }
                : p,
            ),
          }
        : ch,
    ),
  };

  const before = analyzeProjectLinks(broken);
  assert.ok(before.unlinkedPanels >= 1);
  assert.ok(before.missingContinuityCount >= 1);

  const repaired = autoRepairProjectLinks(broken);
  assert.ok(repaired.totalFixes >= 3);

  const after = analyzeProjectLinks(repaired.updatedProject);
  assert.equal(after.unlinkedPanels, 0);
  assert.equal(after.missingContinuityCount, 0);
});
