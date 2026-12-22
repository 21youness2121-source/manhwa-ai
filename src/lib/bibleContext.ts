import type {
  CharacterEntry,
  EnvironmentEntry,
  OutfitVersion,
  StudioProject,
} from "../types/studio";
import { inferEntityType } from "./bibleExtractor";

export interface SameFaceWarning {
  charAId: string;
  charAName: string;
  charBId: string;
  charBName: string;
  sharedTraits: string[];
  suggestionAr: string;
}

export function resolveActiveOutfitForChapter(
  outfits: OutfitVersion[],
  characterId: string,
  chapterNumber: number,
): OutfitVersion | undefined {
  const charOutfits = outfits.filter((o) => o.characterId === characterId);
  if (charOutfits.length === 0) return undefined;
  const valid = charOutfits
    .filter(
      (o) =>
        o.validFromChapter <= chapterNumber &&
        (o.validToChapter === null || chapterNumber <= o.validToChapter),
    )
    .sort((a, b) => b.validFromChapter - a.validFromChapter);
  return valid[0] || charOutfits[0];
}

export function buildCharactersLlmContext(
  project: StudioProject,
  chapterNumber: number,
  mode: "plan" | "draft" | "storyboard" | "audit" = "storyboard",
) {
  return project.characters.map((c) => {
    const entityType = inferEntityType(
      c.canonicalName,
      c.role,
      c.entityType,
      `${c.visualFixed?.ageLook || ""} ${c.visualFixed?.build || ""}`,
    );
    const activeOutfit =
      entityType === "human"
        ? resolveActiveOutfitForChapter(project.outfits, c.id, chapterNumber)
        : undefined;

    const base = {
      id: c.id,
      name: c.canonicalName,
      aliases: c.aliases,
      entityType,
      role: c.role,
      injuries: c.currentInjuries || "",
      items: c.currentItems || "",
      visualFixed: {
        ageLook: c.visualFixed?.ageLook || "",
        build: c.visualFixed?.build || "",
        faceAndEyes: c.visualFixed?.faceAndEyes || "",
        hair: c.visualFixed?.hair || "",
        marks: c.visualFixed?.marks || "",
        palette: c.visualFixed?.palette || "",
      },
      exclusions: c.exclusions || [],
      activeOutfit: activeOutfit
        ? {
            id: activeOutfit.id,
            label: activeOutfit.label,
            versionTag: activeOutfit.versionTag,
            frontDesc: activeOutfit.frontDesc,
            backDesc: activeOutfit.backDesc,
            materialsAndColors: activeOutfit.materialsAndColors,
            conditionState: activeOutfit.conditionState,
          }
        : null,
    };

    if (mode === "storyboard") {
      return base;
    }

    return {
      ...base,
      voiceNotes: c.voiceNotes || "",
      externalGoal: c.externalGoal || "",
      flaw: c.flaw || "",
      knowledge: c.knowledgeMatrix || [],
    };
  });
}

export function buildOutfitsLlmContext(
  project: StudioProject,
  chapterNumber: number,
) {
  return project.outfits.map((o) => {
    const owner = project.characters.find((c) => c.id === o.characterId);
    const activeForChapter =
      o.validFromChapter <= chapterNumber &&
      (o.validToChapter === null || chapterNumber <= o.validToChapter);
    return {
      id: o.id,
      characterId: o.characterId,
      characterName: owner?.canonicalName || "",
      label: o.label,
      versionTag: o.versionTag,
      validFromChapter: o.validFromChapter,
      validToChapter: o.validToChapter,
      activeForChapter,
      frontDesc: o.frontDesc,
      backDesc: o.backDesc,
      materialsAndColors: o.materialsAndColors,
      conditionState: o.conditionState,
    };
  });
}

export function buildEnvironmentsLlmContext(project: StudioProject) {
  return project.environments.map((e: EnvironmentEntry) => ({
    id: e.id,
    name: e.name,
    versionTag: e.versionTag,
    compassLayout: e.compassLayout,
    landmarks: e.landmarks,
    lightingDefault: e.lightingDefault,
    weatherAndTime: e.weatherAndTime,
    materialsAndPalette: e.materialsAndPalette,
    stateChanges: e.stateChanges,
    englishDesc: e.englishDesc || "",
    defaultExtras: e.defaultExtras || "none",
  }));
}

function extractTraitBucket(raw: string): string[] {
  const s = (raw || "").toLowerCase();
  const traits: string[] = [];
  if (/jet[-_\s]?black|raven|obsidian[-_\s]?hair|dark[-_\s]?black|black hair|شعر أسود/.test(s)) {
    traits.push("hair:black");
  } else if (/silver|white[-_\s]?hair|ash[-_\s]?hair|platinum/.test(s)) {
    traits.push("hair:silver");
  } else if (/brown|chestnut|auburn|espresso/.test(s)) {
    traits.push("hair:brown");
  } else if (/crimson|red[-_\s]?hair|burgundy/.test(s)) {
    traits.push("hair:red");
  } else if (/blonde|golden[-_\s]?hair|amber[-_\s]?hair/.test(s)) {
    traits.push("hair:blonde");
  } else if (/indigo|navy[-_\s]?hair|blue[-_\s]?hair/.test(s)) {
    traits.push("hair:indigo");
  }

  if (/amber|gold(?:en)?\s*(?:eye|iris)|amber-gold|amber-brown/.test(s)) {
    traits.push("eyes:amber");
  } else if (/emerald|green\s*(?:eye|iris)|jade/.test(s)) {
    traits.push("eyes:green");
  } else if (/steel[-_\s]?blue|ice[-_\s]?blue|cobalt|blue\s*(?:eye|iris)|cyan/.test(s)) {
    traits.push("eyes:blue");
  } else if (/crimson|red\s*(?:eye|iris)|ruby/.test(s)) {
    traits.push("eyes:red");
  } else if (/violet|purple|amethyst/.test(s)) {
    traits.push("eyes:violet");
  } else if (/grey|gray|slate\s*(?:eye|iris)|silver\s*(?:eye|iris)/.test(s)) {
    traits.push("eyes:gray");
  }

  if (/sharp angular(?: anime)? jawline|angular jawline/.test(s)) {
    traits.push("jaw:sharp-angular");
  }
  return traits;
}

const TRAIT_LABEL_AR: Record<string, string> = {
  "hair:black": "شعر أسود",
  "hair:silver": "شعر فضي/رمادي",
  "hair:brown": "شعر بني",
  "hair:red": "شعر أحمر",
  "hair:blonde": "شعر أشقر",
  "hair:indigo": "شعر أزرق داكن",
  "eyes:amber": "عيون عنبرية/ذهبية",
  "eyes:green": "عيون خضراء",
  "eyes:blue": "عيون زرقاء",
  "eyes:red": "عيون حمراء",
  "eyes:violet": "عيون بنفسجية",
  "eyes:gray": "عيون رمادية",
  "jaw:sharp-angular": "فك حاد متطابق",
};

export function detectSimilarCharacters(
  characters: CharacterEntry[],
): SameFaceWarning[] {
  const humans = characters.filter(
    (c) =>
      inferEntityType(
        c.canonicalName,
        c.role,
        c.entityType,
        `${c.visualFixed?.ageLook || ""} ${c.visualFixed?.build || ""}`,
      ) === "human",
  );
  const warnings: SameFaceWarning[] = [];
  for (let i = 0; i < humans.length; i += 1) {
    for (let j = i + 1; j < humans.length; j += 1) {
      const a = humans[i];
      const b = humans[j];
      const tA = new Set(
        extractTraitBucket(`${a.visualFixed?.faceAndEyes || ""} ${a.visualFixed?.hair || ""}`),
      );
      const tB = new Set(
        extractTraitBucket(`${b.visualFixed?.faceAndEyes || ""} ${b.visualFixed?.hair || ""}`),
      );
      const shared = [...tA].filter((t) => tB.has(t));
      if (shared.length >= 2) {
        const labels = shared.map((t) => TRAIT_LABEL_AR[t] || t);
        warnings.push({
          charAId: a.id,
          charAName: a.canonicalName,
          charBId: b.id,
          charBName: b.canonicalName,
          sharedTraits: labels,
          suggestionAr: `ميّز «${b.canonicalName}» بتغيير لون العيون أو تسريحة/لون الشعر أو إضافة سمة فريدة (نظارات، ندبة، بنية وجه أوسع/أنحف، أو خصلات مختلفة) لمنع تشابه الوجوه (Same-Face).`,
        });
      }
    }
  }
  return warnings;
}

/**
 * Checks whether a bundled seed image path belongs to the missing `/src/assets/images/` directory.
 */
export function isMissingSeedAssetUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  return /^\/?src\/assets\/images\/sifr_/i.test(url.trim());
}

/**
 * Strips dead local asset links from a loaded project so UI shows clean
 * ready-to-generate cards instead of broken images or dead reference URLs.
 */
export function sanitizeMissingAssetLinks(
  project: StudioProject,
  availableAssetPaths?: Set<string>,
): { project: StudioProject; clearedCount: number } {
  let clearedCount = 0;
  const shouldClear = (url: string | null | undefined): boolean => {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    if (!trimmed) return false;
    if (availableAssetPaths) {
      if (trimmed.startsWith("/src/assets/")) {
        return !availableAssetPaths.has(trimmed);
      }
      return false;
    }
    return isMissingSeedAssetUrl(trimmed);
  };

  const characters = project.characters.map((c) => {
    if (shouldClear(c.portraitUrl)) {
      clearedCount += 1;
      return { ...c, portraitUrl: null, referenceApproved: false };
    }
    return c;
  });

  const environments = project.environments.map((e) => {
    if (shouldClear(e.referenceUrl)) {
      clearedCount += 1;
      return { ...e, referenceUrl: null };
    }
    return e;
  });

  const chapters = project.chapters.map((ch) => {
    let chCover = ch.coverImageUrl;
    if (shouldClear(chCover)) {
      clearedCount += 1;
      chCover = null;
    }
    const panels = ch.panels.map((p) => {
      if (shouldClear(p.imageUrl)) {
        clearedCount += 1;
        return {
          ...p,
          imageUrl: null,
          referenceModeUsed: undefined,
          referenceCountUsed: undefined,
          identityLockKept: undefined,
        };
      }
      return p;
    });
    return { ...ch, coverImageUrl: chCover, panels };
  });

  let seriesCoverUrl = project.seriesCoverUrl;
  if (shouldClear(seriesCoverUrl)) {
    clearedCount += 1;
    seriesCoverUrl = null;
  }

  if (clearedCount === 0) return { project, clearedCount: 0 };
  return {
    project: {
      ...project,
      seriesCoverUrl,
      characters,
      environments,
      chapters,
    },
    clearedCount,
  };
}
