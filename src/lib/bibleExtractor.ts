import { parseComicScript } from "./comicScriptEngine";
import type {
  ChapterEntry,
  CharacterEntityType,
  CharacterEntry,
  EnvironmentEntry,
  ModelRun,
  OutfitVersion,
  ShotMotionRule,
  StudioProject,
  WorldFact,
} from "../types/studio";

export interface ExtractedKnowledgeRuleInput {
  secretOrFact: string;
  knownFromChapter?: number | null;
  forbiddenPhraseHint?: string;
}

export interface ExtractedCharacterInput {
  canonicalName: string;
  aliases?: string[];
  entityType?: CharacterEntityType;
  role?: string;
  externalGoal?: string;
  internalNeed?: string;
  flaw?: string;
  voiceNotes?: string;
  visualFixed?: Partial<CharacterEntry["visualFixed"]>;
  exclusions?: string[];
  currentItems?: string;
  knowledgeRules?: ExtractedKnowledgeRuleInput[];
}

export interface ExtractedOutfitInput {
  characterName: string;
  label: string;
  validFromChapter?: number;
  frontDesc?: string;
  backDesc?: string;
  materialsAndColors?: string;
  conditionState?: string;
}

export interface ExtractedEnvironmentInput {
  name: string;
  compassLayout?: string;
  landmarks?: string;
  lightingDefault?: string;
  weatherAndTime?: string;
  materialsAndPalette?: string;
  stateChanges?: string;
  englishDesc?: string;
}

export interface ExtractedMotionRuleInput {
  shotName: string;
  framingCode?: string;
  cameraAngle?: string;
  narrativeUse?: string;
  axisRule?: string;
  bodyMechanics?: string;
  lensAndDepth?: string;
  continuityRule?: string;
}

export interface ExtractedFactInput {
  category: string;
  fact: string;
  validFromChapter?: number;
  sourceNote?: string;
}

export interface ExtractedBiblePayload {
  characters: ExtractedCharacterInput[];
  outfits: ExtractedOutfitInput[];
  environments: ExtractedEnvironmentInput[];
  motionRules?: ExtractedMotionRuleInput[];
  worldFacts: ExtractedFactInput[];
}

export interface BibleMergeStats {
  addedCharacters: number;
  updatedCharacters: number;
  addedOutfits: number;
  addedEnvironments: number;
  addedMotionRules: number;
  addedFacts: number;
}

const NON_CHARACTER_SPEAKERS = new Set([
  "الراوي",
  "راوي",
  "راو",
  "سرد",
  "صوت",
  "مؤثر",
  "المشهد",
  "الشخصية",
  "النظام",
  "ملاحظة",
  "narrator",
  "sfx",
  "system",
  "scene",
]);

const PLACEHOLDER_VISUAL_TOKENS = new Set([
  "",
  "unspecified age",
  "average build",
  "distinctive eyes",
  "dark hair",
  "none yet",
  "neutral earth and slate",
]);

export function normalizeArabicEntityKey(raw: string): string {
  return (raw || "")
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isUsefulVisualValue(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  return trimmed.length > 0 && !PLACEHOLDER_VISUAL_TOKENS.has(trimmed.toLowerCase());
}

function findMatchingCharacter(
  characters: CharacterEntry[],
  candidateName: string,
): CharacterEntry | undefined {
  const key = normalizeArabicEntityKey(candidateName);
  if (!key) return undefined;

  const exact = characters.find(
    (c) =>
      normalizeArabicEntityKey(c.canonicalName) === key ||
      c.aliases.some((a) => normalizeArabicEntityKey(a) === key),
  );
  if (exact) return exact;

  // Allow safe first-token matching when unique (e.g., "طارق" vs "طارق المنصور")
  const firstToken = key.split(" ")[0];
  if (firstToken.length >= 2) {
    const partialMatches = characters.filter((c) => {
      const cFirst = normalizeArabicEntityKey(c.canonicalName).split(" ")[0];
      return cFirst === firstToken;
    });
    if (partialMatches.length === 1) return partialMatches[0];
  }
  return undefined;
}

export function inferEntityType(
  name: string,
  roleHint?: string,
  existingType?: CharacterEntityType,
  visualHint?: string,
): CharacterEntityType {
  if (existingType && ["human", "dragon", "creature", "spirit"].includes(existingType)) {
    return existingType;
  }
  const cleanName = (name || "").toLowerCase();
  const cleanRole = (roleHint || "")
    .toLowerCase()
    .replace(/(?:قاتل|صياد|صائده?|صائد|مروض|عدو|قاهر|سلالة|ضد)\s*(?:ال)?تنانين|dragon[-_\s]?slayer|dragon[-_\s]?hunter/gi, "");
  const cleanVis = (visualHint || "").toLowerCase();

  // Check canonical name first (strongest signal)
  if (/^تنين|تنين\s|فرخ\s*(?:ال)?تنين|التنين\s|wyvern|drake|dragon/.test(cleanName)) {
    return "dragon";
  }
  if (/الهمس\s*المظلم|همس\s*مظلم|^طيف|^شبح|^روح|wraith|spirit|ghost|phantom|shadow entity/.test(cleanName)) {
    return "spirit";
  }
  if (/^وحش|^مخلوق|^كائن|^غول|^عفريت|beast|monster|creature|mutant|hound/.test(cleanName)) {
    return "creature";
  }

  // Fallback to role/anatomy ONLY when unambiguous creature terms remain (never human-role phrases)
  if (/\b(?:ancient|colossal|massive|winged)\b.*\bdragon\b|آخر التنانين|تنين قديم|تنين أسود|تنين اسود|reptilian|wingspan|dragon skull/.test(`${cleanRole} ${cleanVis}`)) {
    return "dragon";
  }
  if (/كيان ظلي|طيف غير بشري|spectral apparition|amorphous shadow/.test(`${cleanRole} ${cleanVis}`)) {
    return "spirit";
  }
  if (/وحش غير بشري|مخلوق غير بشري|non-humanoid monster|quadrupedal beast/.test(`${cleanRole} ${cleanVis}`)) {
    return "creature";
  }
  return "human";
}

export function isNonHumanEntity(char: {
  canonicalName: string;
  role?: string;
  entityType?: CharacterEntityType;
  visualFixed?: Partial<CharacterEntry["visualFixed"]>;
}): boolean {
  const t = inferEntityType(
    char.canonicalName,
    char.role,
    char.entityType,
    `${char.visualFixed?.ageLook || ""} ${char.visualFixed?.build || ""}`,
  );
  return t !== "human";
}

export function defaultVisualForEntityType(
  project: StudioProject,
  entityType: CharacterEntityType,
  name: string,
  roleHint?: string,
  indexSeed = 0,
): CharacterEntry["visualFixed"] {
  const isBw = project.styleProfile.id === "style-manga-bw-screentone";
  const isHatchling = /فرخ|صغير|hatchling|young|baby/.test(`${name} ${roleHint || ""}`.toLowerCase());

  if (entityType === "dragon") {
    if (isHatchling) {
      return {
        ageLook: "newly hatched mutated dragon hatchling (strictly non-humanoid beast)",
        build: "compact sinewy quadrupedal reptilian hatchling body, oversized jagged claws, stubby torn leathery wings, barbed whip tail",
        faceAndEyes: "elongated horned reptilian muzzle with sharp needle fangs, burning crimson slit-pupil eyes, jagged obsidian skull plates",
        hair: "NO hair — sharp ash-black bone spikes and serrated dorsal crest running down spine",
        marks: "cracked glowing magma fissures pulsing between wet dark scales, dripping dark venom around fangs",
        palette: isBw
          ? "Pure ink black scales, crisp white halftone bone ridges"
          : "Charred obsidian-black scales, volcanic ash-gray underbelly, glowing ember-crimson cracks and eye slits",
      };
    }
    return {
      ageLook: "colossal ancient winged black ash dragon (strictly non-humanoid four-legged winged beast)",
      build: "monumental armored reptilian body, massive tattered bat-like leather wings spanning wider than cliffs, thick muscular neck, heavy clawed talons, long spiked tail",
      faceAndEyes: "ferocious horned dragon skull with swept-back obsidian horns, gaping fanged jaws exhaling smoke, intense glowing amber-crimson slit-pupil eyes",
      hair: "NO hair — jagged charred-bone spinal crests, neck plates, and overlapping razor-edged volcanic scales",
      marks: "deep glowing magma cracks along chest ribs and wing membranes, drifting volcanic ash and embers pouring from scales",
      palette: isBw
        ? "Deep ink-black armored scales, stark white ember glow rim, harsh screentone ash"
        : "Matte charcoal-obsidian dragon scales, dark ash-slate wing membranes, molten ember-amber and crimson furnace glow inside chest and jaws",
    };
  }

  if (entityType === "creature") {
    return {
      ageLook: "feral non-humanoid dark-fantasy monster creature",
      build: "predatory hunched quadrupedal or monstrous non-human silhouette, razor claws, jagged dorsal carapace, powerful limbs",
      faceAndEyes: "monstrous fanged head with alien bone plates and glowing predatory slit eyes (zero human face)",
      hair: "NO human hair — textured armored hide, chitin ridges, jagged spines, or coarse dark mane",
      marks: "battle scars and glowing dark energy veins across hide",
      palette: isBw
        ? "Stark black silhouette hide, crisp halftone grey ridges"
        : "Ash charcoal hide, bone-ivory claws, sharp crimson or amber bioluminescent accents",
    };
  }

  if (entityType === "spirit") {
    return {
      ageLook: "abstract ethereal shadow entity / dark whisper apparition (non-humanoid spectral form)",
      build: "shifting amorphous pillar of jagged ink-black smoke tendrils, swirling ash ribbons, and fractured shadow silhouette with zero human body",
      faceAndEyes: "no human face — only hollow swirling darkness pierced by faint glowing pale-crimson or ember pinpoint eyes",
      hair: "NO hair — dissolving soot wisps and tattered ink smoke trails",
      marks: "floating faint fractured ember motes and smoky ink distortion streaks",
      palette: isBw
        ? "Pure pitch ink silhouette with jagged white negative-space cracks"
        : "Deep void obsidian ink smoke, muted cold slate mist, razor-thin glowing crimson-amber edge wisps",
    };
  }

  const paletteDefault = isBw
    ? "Crisp black ink coat, stark white shirt highlights, monochrome halftone grey"
    : project.styleProfile.colorPaletteDesc
      ? `${project.styleProfile.colorPaletteDesc.split(",")[0]?.trim() || "Deep midnight indigo"} and crisp slate accent`
      : "Midnight indigo, charcoal slate, subtle warm gold rim highlight";

  const hairOptions = [
    "tousled jet-black short hair with uneven windswept front bangs",
    "sleek dark chestnut hair tied in a low knot with loose temple strands",
    "angular silver-ash hair swept cleanly back at the temples",
    "long midnight-indigo hair parted sharply on the left side",
    "cropped wavy warm-auburn hair with textured side layers",
    "medium slate-gray hair with asymmetrical bangs covering one brow",
    "curly dark espresso hair with defined undercut at the nape",
    "straight dark teal-black shoulder-length hair tucked behind ears",
  ];
  const eyeOptions = [
    "sharp narrowed amber-gold eyes, sculpted angular jawline, high nose bridge",
    "round expressive emerald-green eyes, softer oval face, arched brows",
    "cool hooded steel-blue eyes, lean rectangular face, calm flat mouth line",
    "intense deep crimson-brown eyes, broad determined chin, thick dark brows",
    "tired sharp slate-gray eyes with subtle under-eye shadows, narrow cheekbones",
    "warm hazel-copper eyes behind thin wire-rim glasses, refined narrow jaw",
    "piercing violet-indigo almond eyes, prominent cheekbones, crisp lip line",
    "alert golden-olive eyes, rugged square jaw, weathered laugh lines",
  ];
  const ageBuildOptions = [
    { age: "early 20s agile young adult", build: "tall lean athletic silhouette with broad shoulders" },
    { age: "late 20s composed specialist", build: "medium slender upright posture with poised hands" },
    { age: "mid 30s seasoned veteran", build: "broad sturdy muscular build with grounded stance" },
    { age: "late teens sharp-eyed apprentice", build: "compact nimble slender frame with energetic posture" },
    { age: "early 40s austere authority figure", build: "tall narrow imposing silhouette with rigid shoulders" },
    { age: "mid 20s observant scholar", build: "slim slightly stooped bookish silhouette" },
  ];
  const marksOptions = [
    "faint diagonal nick across the outer left eyebrow",
    "small dark mole beneath the right lower eyelid",
    "clean thin-framed brass reading glasses and ink-stained fingertips",
    "subtle pale burn scar along the side of the neck",
    "deep horizontal frown crease between the brows",
    "weathered leather ear cuff and sharp angular cheekbones",
    "light freckles dusted lightly across the nose bridge",
    "short healed cut scar on the right jawline",
  ];

  const pickedProfile = ageBuildOptions[(indexSeed * 3 + name.length) % ageBuildOptions.length];
  const pickedHair = hairOptions[(indexSeed * 5 + name.length) % hairOptions.length];
  const pickedEyes = eyeOptions[(indexSeed * 7 + name.length) % eyeOptions.length];
  const pickedMark = marksOptions[(indexSeed * 11 + name.length) % marksOptions.length];

  return {
    ageLook: pickedProfile.age,
    build: roleHint?.includes("مقاتل") || roleHint?.includes("حارس")
      ? "sturdy athletic combat build with broad shoulders"
      : pickedProfile.build,
    faceAndEyes: pickedEyes,
    hair: pickedHair,
    marks: pickedMark,
    palette: paletteDefault,
  };
}

export function defaultExclusionsForEntityType(entityType: CharacterEntityType): string[] {
  if (entityType === "dragon" || entityType === "creature") {
    return [
      "human face",
      "human body",
      "humanoid dragon",
      "dragon-man",
      "gijinka",
      "anime boy",
      "anime girl",
      "human hair",
      "wearing clothes",
      "coat",
      "armor suit",
      "3d plastic shading",
    ];
  }
  if (entityType === "spirit") {
    return [
      "human face",
      "anime boy",
      "anime girl",
      "normal clothing",
      "trench coat",
      "flesh skin",
      "3d plastic shading",
    ];
  }
  return ["wrong hair color", "inconsistent eyes", "3d plastic shading"];
}

function defaultCharacterVisual(
  project: StudioProject,
  name: string,
  roleHint?: string,
  indexSeed = 0,
  explicitType?: CharacterEntityType,
): CharacterEntry["visualFixed"] {
  const entityType = inferEntityType(name, roleHint, explicitType);
  return defaultVisualForEntityType(project, entityType, name, roleHint, indexSeed);
}

function defaultOutfitForCharacter(
  project: StudioProject,
  character: CharacterEntry,
  chapterNumber: number,
  outfitHint?: ExtractedOutfitInput,
): OutfitVersion {
  const isBw = project.styleProfile.id === "style-manga-bw-screentone";
  const entityType = inferEntityType(character.canonicalName, character.role, character.entityType, character.visualFixed.ageLook);
  if (entityType !== "human") {
    const surfaceDesc =
      entityType === "dragon"
        ? "Natural volcanic obsidian dragon scales, armored chest plates, jagged dorsal spikes, leathery tattered wings (ZERO human clothing)"
        : entityType === "spirit"
          ? "Swirling ink-black smoke tendrils and ash-slate ethereal mist (ZERO human clothing)"
          : "Natural armored creature hide, bone plates, jagged claws (ZERO human clothing)";
    return {
      id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      characterId: character.id,
      label: outfitHint?.label?.trim() || `الهيئة الطبيعية — غير بشري`,
      versionTag: `nat-v${chapterNumber}.0`,
      validFromChapter: outfitHint?.validFromChapter || Math.max(1, chapterNumber),
      validToChapter: null,
      frontDesc: surfaceDesc,
      backDesc: surfaceDesc,
      materialsAndColors:
        entityType === "dragon"
          ? "حراشف بازلتية سوداء، قرون، وأغشية أجنحة متوهجة بالحمم"
          : entityType === "spirit"
            ? "دخان حبر أسود وشظايا رماد طافية"
            : "جلد وحش مدرّع ومخالب عظمية",
      conditionState: outfitHint?.conditionState?.trim() || "هيئة طبيعية كاملة",
    };
  }

  const styleMood = project.styleProfile.name || "Manhwa Webtoon";
  const nameHash = (character.canonicalName || "char").split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const outfitVariations = isBw
    ? [
        "Monochrome manga layered long trench coat over structured high-collar inner shirt, crisp halftone fabric folds, tactical utility belt, dark boots",
        "Dark asymmetrical zip jacket with high ribbed collar, leather gauntlets, straight utility trousers, heavy combat boots",
        "Classic double-breasted investigator overcoat with leather shoulder holster straps, dark trousers, steel-capped boots",
        "Fitted tactical combat vest over reinforced long-sleeve combat shirt, cargo straps, rugged boots",
      ]
    : [
        `Tailored high-collar midnight indigo trench coat over fitted dark inner tunic, gold-trim leather belt and tactical cuffs (${styleMood})`,
        `Asymmetrical dark leather jacket with silver buckles, dark charcoal combat trousers, reinforced boots (${styleMood})`,
        `Multi-layered investigator coat with high lapels, tactical harness straps, weathered leather gloves (${styleMood})`,
        `Reinforced tactical overcoat with bronze clasps, fitted dark shirt, structured utility belt (${styleMood})`,
      ];
  const fallbackFront = outfitVariations[nameHash % outfitVariations.length];

  return {
    id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    characterId: character.id,
    label: outfitHint?.label?.trim() || `الزي الأساسي — الفصل ${chapterNumber}`,
    versionTag: `out-v${chapterNumber}.0`,
    validFromChapter: outfitHint?.validFromChapter || Math.max(1, chapterNumber),
    validToChapter: null,
    frontDesc: outfitHint?.frontDesc?.trim() || fallbackFront,
    backDesc:
      outfitHint?.backDesc?.trim() ||
      "Clean rear coat/jacket silhouette with structured shoulders and consistent trim",
    materialsAndColors:
      outfitHint?.materialsAndColors?.trim() ||
      (isBw ? "حبر أسود صلب وتظليل شبكي رمادي" : "قماش داكن مطفأ، جلد معالج، وتفاصيل معدنية خفيفة"),
    conditionState: outfitHint?.conditionState?.trim() || "سليم وجاهز للمشهد",
  };
}

/**
 * Non-destructively merges extracted Characters, Outfits, Environments, MotionRules, and WorldFacts
 * into a StudioProject without overwriting locked fields, approved portraits, or canon facts.
 */
export function mergeExtractedBible(
  prev: StudioProject,
  payload: ExtractedBiblePayload,
  chapterNumber = 1,
): { project: StudioProject; stats: BibleMergeStats } {
  const stats: BibleMergeStats = {
    addedCharacters: 0,
    updatedCharacters: 0,
    addedOutfits: 0,
    addedEnvironments: 0,
    addedMotionRules: 0,
    addedFacts: 0,
  };

  const nextCharacters = prev.characters.map((c) => ({
    ...c,
    aliases: [...c.aliases],
    exclusions: [...c.exclusions],
    visualFixed: { ...c.visualFixed },
    knowledgeMatrix: [...c.knowledgeMatrix],
    lockedFields: [...c.lockedFields],
  }));

  // 1. Merge Characters
  (payload.characters || []).forEach((incoming, idx) => {
    const cleanName = (incoming.canonicalName || "").trim();
    if (!cleanName || cleanName.length < 2) return;
    if (NON_CHARACTER_SPEAKERS.has(normalizeArabicEntityKey(cleanName))) return;

    const existing = findMatchingCharacter(nextCharacters, cleanName);
    if (!existing) {
      const resolvedEntityType = inferEntityType(
        cleanName,
        incoming.role,
        incoming.entityType,
        `${incoming.visualFixed?.ageLook || ""} ${incoming.visualFixed?.build || ""}`,
      );
      const defaults = defaultCharacterVisual(
        prev,
        cleanName,
        incoming.role,
        nextCharacters.length + idx,
        resolvedEntityType,
      );
      const vf = incoming.visualFixed || {};
      const incomingAgeLooksHuman =
        resolvedEntityType !== "human" &&
        /young adult|early 20s|teen|manhwa facial proportions|anime boy|anime girl/i.test(
          `${vf.ageLook || ""} ${vf.hair || ""}`,
        );
      const newChar: CharacterEntry = {
        id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        canonicalName: cleanName,
        aliases: Array.isArray(incoming.aliases)
          ? incoming.aliases.map((a) => a.trim()).filter(Boolean)
          : [],
        entityType: resolvedEntityType,
        role: (incoming.role || (resolvedEntityType === "dragon" ? "تنين / كيان أسطوري" : resolvedEntityType === "spirit" ? "طيف / همس مظلم" : resolvedEntityType === "creature" ? "مخلوق / وحش" : "شخصية محورية")).trim(),
        externalGoal: (incoming.externalGoal || "").trim(),
        internalNeed: (incoming.internalNeed || "").trim(),
        flaw: (incoming.flaw || "").trim(),
        voiceNotes: (incoming.voiceNotes || "نبرة متماسكة قصيرة الجمل مناسبة للمانهوا").trim(),
        visualFixed: incomingAgeLooksHuman
          ? defaults
          : {
              ageLook: isUsefulVisualValue(vf.ageLook) ? vf.ageLook.trim() : defaults.ageLook,
              build: isUsefulVisualValue(vf.build) ? vf.build.trim() : defaults.build,
              faceAndEyes: isUsefulVisualValue(vf.faceAndEyes) ? vf.faceAndEyes.trim() : defaults.faceAndEyes,
              hair: isUsefulVisualValue(vf.hair) ? vf.hair.trim() : defaults.hair,
              marks: isUsefulVisualValue(vf.marks) ? vf.marks.trim() : defaults.marks,
              palette: isUsefulVisualValue(vf.palette) ? vf.palette.trim() : defaults.palette,
            },
        exclusions:
          Array.isArray(incoming.exclusions) && incoming.exclusions.length > 0 && !incomingAgeLooksHuman
            ? incoming.exclusions.map((e) => e.trim()).filter(Boolean)
            : defaultExclusionsForEntityType(resolvedEntityType),
        portraitUrl: null,
        referenceApproved: false,
        referenceVersion: "ref-v1.0",
        knowledgeMatrix: Array.isArray(incoming.knowledgeRules)
          ? incoming.knowledgeRules
              .filter((r) => r?.secretOrFact?.trim())
              .map((r, rIdx) => ({
                id: `kr-${Date.now()}-${idx}-${rIdx}`,
                secretOrFact: r.secretOrFact.trim(),
                knownFromChapter:
                  typeof r.knownFromChapter === "number" && r.knownFromChapter > 0
                    ? r.knownFromChapter
                    : null,
                forbiddenPhraseHint: r.forbiddenPhraseHint?.trim() || undefined,
              }))
          : [],
        currentInjuries: "لا توجد إصابات مسجلة",
        currentItems: (incoming.currentItems || "").trim(),
        lockedFields: ["canonicalName"],
      };
      nextCharacters.push(newChar);
      stats.addedCharacters += 1;
      return;
    }

    // Update only unlocked & empty/placeholder fields on existing character
    const locked = new Set(existing.lockedFields);
    let touched = false;

    if (!locked.has("role") && !existing.role.trim() && incoming.role?.trim()) {
      existing.role = incoming.role.trim();
      touched = true;
    }
    if (!locked.has("externalGoal") && !existing.externalGoal.trim() && incoming.externalGoal?.trim()) {
      existing.externalGoal = incoming.externalGoal.trim();
      touched = true;
    }
    if (!locked.has("internalNeed") && !existing.internalNeed.trim() && incoming.internalNeed?.trim()) {
      existing.internalNeed = incoming.internalNeed.trim();
      touched = true;
    }
    if (!locked.has("flaw") && !existing.flaw.trim() && incoming.flaw?.trim()) {
      existing.flaw = incoming.flaw.trim();
      touched = true;
    }
    if (!locked.has("voiceNotes") && !existing.voiceNotes.trim() && incoming.voiceNotes?.trim()) {
      existing.voiceNotes = incoming.voiceNotes.trim();
      touched = true;
    }
    if (!locked.has("currentItems") && !existing.currentItems.trim() && incoming.currentItems?.trim()) {
      existing.currentItems = incoming.currentItems.trim();
      touched = true;
    }

    if (!locked.has("visualFixed") && incoming.visualFixed) {
      const vfKeys: (keyof CharacterEntry["visualFixed"])[] = [
        "ageLook",
        "build",
        "faceAndEyes",
        "hair",
        "marks",
        "palette",
      ];
      for (const k of vfKeys) {
        const cur = existing.visualFixed[k];
        const inc = incoming.visualFixed[k];
        if (!isUsefulVisualValue(cur) && isUsefulVisualValue(inc)) {
          existing.visualFixed[k] = inc.trim();
          touched = true;
        }
      }
    }

    if (Array.isArray(incoming.knowledgeRules)) {
      for (const kr of incoming.knowledgeRules) {
        const factText = (kr.secretOrFact || "").trim();
        if (!factText) continue;
        const factKey = normalizeArabicEntityKey(factText);
        const dup = existing.knowledgeMatrix.some(
          (k) => normalizeArabicEntityKey(k.secretOrFact) === factKey,
        );
        if (!dup) {
          existing.knowledgeMatrix.push({
            id: `kr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            secretOrFact: factText,
            knownFromChapter:
              typeof kr.knownFromChapter === "number" && kr.knownFromChapter > 0
                ? kr.knownFromChapter
                : null,
            forbiddenPhraseHint: kr.forbiddenPhraseHint?.trim() || undefined,
          });
          touched = true;
        }
      }
    }

    if (touched) stats.updatedCharacters += 1;
  });

  // 2. Merge Outfits (and guarantee every character has at least 1 starter outfit)
  const nextOutfits = [...prev.outfits];
  (payload.outfits || []).forEach((incomingOutfit) => {
    const owner = findMatchingCharacter(nextCharacters, incomingOutfit.characterName);
    if (!owner) return;
    const labelClean = (incomingOutfit.label || "").trim() || `الزي الرئيسي — الفصل ${chapterNumber}`;
    const labelKey = normalizeArabicEntityKey(labelClean);
    const dup = nextOutfits.some(
      (o) =>
        o.characterId === owner.id &&
        normalizeArabicEntityKey(o.label) === labelKey,
    );
    if (!dup) {
      nextOutfits.push(defaultOutfitForCharacter(prev, owner, chapterNumber, incomingOutfit));
      stats.addedOutfits += 1;
    }
  });

  nextCharacters.forEach((char) => {
    const hasOutfit = nextOutfits.some((o) => o.characterId === char.id);
    if (!hasOutfit) {
      nextOutfits.push(defaultOutfitForCharacter(prev, char, chapterNumber));
      stats.addedOutfits += 1;
    }
  });

  // 3. Merge Environments
  const nextEnvironments = [...prev.environments];
  (payload.environments || []).forEach((incomingEnv) => {
    const cleanName = (incomingEnv.name || "").trim();
    if (!cleanName || cleanName.length < 2) return;
    const envKey = normalizeArabicEntityKey(cleanName);
    if (!envKey || envKey === "موقع غير محدد") return;
    const exists = nextEnvironments.some((e) => {
      const ek = normalizeArabicEntityKey(e.name);
      return ek === envKey || (ek.length >= 6 && envKey.includes(ek)) || (envKey.length >= 6 && ek.includes(envKey));
    });
    if (!exists) {
      nextEnvironments.push({
        id: `env-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        versionTag: `env-v${chapterNumber}.0`,
        compassLayout:
          incomingEnv.compassLayout?.trim() || "مدخل رئيسي أمامي وعمق معماري متدرج",
        landmarks:
          incomingEnv.landmarks?.trim() || `معالم ${cleanName} الأساسية المذكورة في المشهد`,
        lightingDefault:
          incomingEnv.lightingDefault?.trim() || "إضاءة درامية متوافقة مع بصمة الأسلوب البصري",
        weatherAndTime: incomingEnv.weatherAndTime?.trim() || "وفق توقيت المشهد",
        materialsAndPalette:
          incomingEnv.materialsAndPalette?.trim() || prev.styleProfile.colorPaletteDesc,
        stateChanges: incomingEnv.stateChanges?.trim() || `رُصد في الفصل ${chapterNumber}`,
        englishDesc: incomingEnv.englishDesc?.trim() || undefined,
        referenceUrl: null,
      });
      stats.addedEnvironments += 1;
    } else if (incomingEnv.englishDesc?.trim()) {
      const targetIdx = nextEnvironments.findIndex((e) => {
        const ek = normalizeArabicEntityKey(e.name);
        return ek === envKey || (ek.length >= 6 && envKey.includes(ek)) || (envKey.length >= 6 && ek.includes(envKey));
      });
      if (targetIdx >= 0 && !nextEnvironments[targetIdx].englishDesc) {
        nextEnvironments[targetIdx] = {
          ...nextEnvironments[targetIdx],
          englishDesc: incomingEnv.englishDesc.trim(),
        };
      }
    }
  });

  // 4. Merge Camera & Motion Rules
  const nextMotionRules: ShotMotionRule[] = [...prev.motionRules];
  (payload.motionRules || []).forEach((incomingRule) => {
    const shotName = (incomingRule.shotName || "").trim();
    if (!shotName || shotName.length < 2) return;
    const shotKey = normalizeArabicEntityKey(shotName);
    const angleKey = normalizeArabicEntityKey(incomingRule.cameraAngle || "");
    const exists = nextMotionRules.some(
      (r) =>
        normalizeArabicEntityKey(r.shotName) === shotKey &&
        (!angleKey || normalizeArabicEntityKey(r.cameraAngle) === angleKey),
    );
    if (!exists) {
      nextMotionRules.push({
        id: `mot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        shotName,
        framingCode: (incomingRule.framingCode || "MS").trim().toUpperCase().slice(0, 12),
        cameraAngle: (incomingRule.cameraAngle || "زاوية درامية متوازنة").trim(),
        narrativeUse:
          (incomingRule.narrativeUse || "إبراز إيقاع الحركة ورد الفعل داخل المشهد").trim(),
        axisRule:
          (incomingRule.axisRule || "الحفاظ على محور 180° واتجاه حركة ثابت بين اللوحات المتتالية.").trim(),
        bodyMechanics: incomingRule.bodyMechanics?.trim() || undefined,
        lensAndDepth: incomingRule.lensAndDepth?.trim() || undefined,
        continuityRule: incomingRule.continuityRule?.trim() || undefined,
      });
      stats.addedMotionRules += 1;
    }
  });

  // 5. Merge World Facts
  const nextFacts: WorldFact[] = [...prev.worldFacts];
  (payload.worldFacts || []).forEach((incomingFact) => {
    const cleanFact = (incomingFact.fact || "").trim();
    if (!cleanFact || cleanFact.length < 8) return;
    const factKey = normalizeArabicEntityKey(cleanFact);
    const exists = nextFacts.some((f) => {
      const ek = normalizeArabicEntityKey(f.fact);
      return ek === factKey || (ek.length > 20 && factKey.includes(ek.slice(0, 24)));
    });
    if (!exists) {
      nextFacts.unshift({
        id: `fact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: incomingFact.category?.trim() || "قواعد العالم",
        fact: cleanFact,
        validFromChapter: Math.max(1, Number(incomingFact.validFromChapter) || chapterNumber),
        validToChapter: null,
        status: "approved",
        sourceNote: incomingFact.sourceNote?.trim() || `مستخرج تلقائيًا (الفصل ${chapterNumber})`,
      });
      stats.addedFacts += 1;
    }
  });

  return {
    project: {
      ...prev,
      characters: nextCharacters,
      outfits: nextOutfits,
      environments: nextEnvironments,
      motionRules: nextMotionRules,
      worldFacts: nextFacts,
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    stats,
  };
}

function inferFramingCode(shotText: string): string {
  const s = shotText.toLowerCase();
  if (/ecu|فائقة القرب|على العينين|تفصيل/.test(s)) return "ECU";
  if (/cu|قريبة|مقربة/.test(s)) return "CU";
  if (/ws|واسعة|تأسيس|إطار كامل/.test(s)) return "WS";
  if (/low|منخفضة|سفلية/.test(s)) return "LOW";
  if (/high|علوية|طائر/.test(s)) return "HIGH";
  if (/ots|فوق الكتف/.test(s)) return "OTS";
  return "MS";
}

/**
 * Deterministic instant extractor (0 API calls): extracts speakers, scene locations,
 * camera/motion cues, protagonist/world rules, and starter outfits from plans & Fountain scripts.
 */
export function extractBibleLocallyFromProject(
  project: StudioProject,
  targetChapterId?: string,
): ExtractedBiblePayload {
  const charMap = new Map<string, ExtractedCharacterInput>();
  const envMap = new Map<string, ExtractedEnvironmentInput>();
  const motionMap = new Map<string, ExtractedMotionRuleInput>();
  const facts: ExtractedFactInput[] = [];

  const registerChar = (rawName: string, roleHint = "شخصية في الفصل") => {
    const name = rawName.replace(/[()[\]:：]/g, "").trim();
    if (!name || name.length < 2 || name.length > 28) return;
    const key = normalizeArabicEntityKey(name);
    if (!key || NON_CHARACTER_SPEAKERS.has(key)) return;
    if (!charMap.has(key)) {
      charMap.set(key, {
        canonicalName: name,
        role: roleHint,
      });
    }
  };

  const registerEnv = (rawLocation: string, timeHint?: string, landmarksHint?: string) => {
    const cleaned = rawLocation
      .replace(/[\[\]()]/g, "")
      .replace(
        /^(?:المشهد|مشهد|الموقع|المكان|بيئة المشهد)(?:\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|\d+))?\s*[:：\-–]?\s*/i,
        "",
      )
      .trim();
    const parts = cleaned.split(/\s*[—–|]\s*/);
    const loc = (parts[0] || cleaned).trim();
    const weatherPart = timeHint?.trim() || parts[1]?.trim() || undefined;
    if (!loc || loc.length < 2 || loc.length > 64) return;
    const key = normalizeArabicEntityKey(loc);
    if (!key || key === "موقع غير محدد") return;
    if (!envMap.has(key)) {
      envMap.set(key, {
        name: loc,
        landmarks: landmarksHint?.trim() || `معالم «${loc}» المستخرجة من سياق المشاهد`,
        weatherAndTime: weatherPart,
      });
    }
  };

  const registerMotionRule = (
    rawShotName: string,
    cameraAngle?: string,
    narrativeUse?: string,
    axisRule?: string,
  ) => {
    const shotName = rawShotName.replace(/[\[\]()]/g, "").trim();
    if (!shotName || shotName.length < 2 || shotName.length > 56) return;
    const key = `${normalizeArabicEntityKey(shotName)}::${normalizeArabicEntityKey(cameraAngle || "")}`;
    if (!motionMap.has(key)) {
      motionMap.set(key, {
        shotName,
        framingCode: inferFramingCode(`${shotName} ${cameraAngle || ""}`),
        cameraAngle: cameraAngle?.trim() || "زاوية سينمائية ديناميكية",
        narrativeUse: narrativeUse?.trim() || "توجيه بؤرة الانتباه وإيقاع الحركة في المانهوا",
        axisRule: axisRule?.trim() || "ثبّت محور 180° وحافظ على اتجاه النظر والحركة بين اللوحات.",
      });
    }
  };

  const chaptersToScan = targetChapterId
    ? project.chapters.filter((c) => c.id === targetChapterId)
    : project.chapters;

  for (const ch of chaptersToScan) {
    // Scan plan scenes
    for (const sc of ch.plan.scenes) {
      if (sc.locationName) {
        registerEnv(
          sc.locationName,
          sc.timeOfDay,
          sc.title ? `${sc.locationName} (${sc.title})` : undefined,
        );
      }
      for (const person of sc.charactersInScene || []) {
        registerChar(person, "شخصية من مخطط المشاهد");
      }
    }

    // Scan storyboard panels & bubbles
    for (const p of ch.panels) {
      if (p.shotType && p.shotType.trim()) {
        registerMotionRule(p.shotType, p.cameraAngle, p.action, p.blockingAxis);
      }
      for (const b of p.bubbles) {
        if (b.kind !== "narration" && b.kind !== "sfx" && b.speaker) {
          registerChar(b.speaker, "متحدث في اللوحات");
        }
      }
    }

    // Scan active & other revisions
    const texts = ch.revisions.map((r) => r.text).filter(Boolean);
    for (const rawText of texts) {
      const parsed = parseComicScript(rawText);
      for (const pan of parsed.panels) {
        if (pan.shotType?.trim()) {
          registerMotionRule(pan.shotType, pan.cameraAngle, pan.actionLines.join(" ").slice(0, 70));
        }
        for (const b of pan.bubbles) {
          if ((b.kind === "speech" || b.kind === "thought") && b.speaker) {
            registerChar(b.speaker, `متحدث في الفصل ${ch.number}`);
          }
        }
      }

      const lines = rawText.split(/\r?\n/);
      for (const l of lines) {
        const trimmed = l.trim();
        const sceneHeader = trimmed.match(
          /^#*\s*\[?(?:المشهد|مشهد)(?:\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+))?\s*[:：\-–]\s*(.+?)\]?$/,
        );
        if (sceneHeader?.[1]) {
          registerEnv(sceneHeader[1]);
        }

        const placeLine = trimmed.match(
          /^#*\s*(?:المكان|الموقع|بيئة المشهد|مكان الحدث)\s*[:：\-–]\s*(.+)$/,
        );
        if (placeLine?.[1]) {
          registerEnv(placeLine[1]);
        }

        const bracketLoc = trimmed.match(
          /[\[(](?:المكان|الموقع|موقع|بيئة)\s*[:：\-–]\s*([^\]\)]+)[\])]/i,
        );
        if (bracketLoc?.[1]) {
          registerEnv(bracketLoc[1]);
        }

        const bracketCam = trimmed.match(
          /[\[(](?:لقطة|كاميرا|زاوية|حركة)\s*[:：\-–]\s*([^\]\)]+)[\])]/i,
        );
        if (bracketCam?.[1]) {
          const camParts = bracketCam[1].split(/[—–\-|،]/).map((s) => s.trim()).filter(Boolean);
          registerMotionRule(camParts[0] || bracketCam[1], camParts[1], camParts[2]);
        }
      }
    }
  }

  // Also mine explicit bracketed locations, character roles, locations, and world rules
  // from Outline, Synopsis, SeasonArcs, and Discovery (so planned stories populate the Bible immediately).
  const storyTexts: { text: string; fromChapter: number; sourceNote: string }[] = [];
  if (project.synopsis.logline?.trim()) {
    storyTexts.push({ text: project.synopsis.logline, fromChapter: 1, sourceNote: "من الفكرة المحورية" });
  }
  if (project.synopsis.premise?.trim()) {
    storyTexts.push({ text: project.synopsis.premise, fromChapter: 1, sourceNote: "من الفرضية السردية" });
  }
  if (project.synopsis.endingNote?.trim()) {
    storyTexts.push({ text: project.synopsis.endingNote, fromChapter: 1, sourceNote: "من مسار الموسم" });
  }

  for (const beat of project.outline || []) {
    const bracketLoc = beat.summary?.match(/[\[(](?:المكان|الموقع|بيئة)\s*[:：\-–]\s*([^\]\)]+)[\])]/i);
    if (bracketLoc?.[1]) registerEnv(bracketLoc[1]);
    if (beat.summary?.trim()) {
      storyTexts.push({ text: beat.summary, fromChapter: 1, sourceNote: `من ${beat.stageLabel}` });
    }
    if (beat.turningPoint?.trim()) {
      storyTexts.push({ text: beat.turningPoint, fromChapter: 1, sourceNote: `من تحول ${beat.stageLabel}` });
    }
  }

  for (const arc of project.seasonArcs || []) {
    if (arc.scientificOrWorldRule?.trim()) {
      facts.push({
        category: "قانون العالم والسرد",
        fact: arc.scientificOrWorldRule.trim(),
        validFromChapter: arc.chapterRange?.[0] || 1,
        sourceNote: `من قوس «${arc.name}»`,
      });
    }
    for (const ev of arc.majorEvents || []) {
      if (ev?.trim()) {
        storyTexts.push({
          text: ev,
          fromChapter: arc.chapterRange?.[0] || 1,
          sourceNote: `من أحداث قوس «${arc.name}»`,
        });
      }
    }
    for (const chBeat of arc.chapters || []) {
      const chText = [chBeat.plotBeat, chBeat.transitionOut].filter(Boolean).join(" ");
      if (chText.trim()) {
        storyTexts.push({
          text: chText,
          fromChapter: chBeat.chapterNumber || 1,
          sourceNote: `من خطة الفصل ${chBeat.chapterNumber}`,
        });
      }
      if (chBeat.worldRuleApplied?.trim() && chBeat.worldRuleApplied.length > 18) {
        const keyNorm = normalizeArabicEntityKey(chBeat.worldRuleApplied);
        if (!facts.some((f) => normalizeArabicEntityKey(f.fact) === keyNorm)) {
          facts.push({
            category: "تطبيق قواعد القوس",
            fact: chBeat.worldRuleApplied.trim(),
            validFromChapter: chBeat.chapterNumber || 1,
            sourceNote: `من الفصل ${chBeat.chapterNumber}`,
          });
        }
      }
    }
  }

  const STOP_ARABIC_NAMES = new Set([
    "من", "في", "على", "إلى", "الى", "عن", "مع", "عند", "بعد", "قبل", "خلال", "بين",
    "الذي", "التي", "الذين", "الشاب", "الشابة", "المتقاعد", "القديم", "القديمة", "الجديد",
    "الأول", "الاول", "الثاني", "الثانية", "الرئيسي", "الرئيسية", "المحلي", "الميداني",
    "حول", "أمام", "امام", "تحت", "فوق", "ضد", "هذا", "هذه", "ذلك", "تلك", "كما", "لكن",
    "هنا", "هناك", "نفسه", "بسبب", "رغم", "منذ", "حتى", "عبر", "فقط", "دون",
    "ذو", "ذات", "ضبط", "فتح", "كسر", "جمع", "حل", "فك", "أثر", "سر", "أمر",
  ]);
  const ROLE_TITLE_PATTERN =
    /(?:المحقق(?:ة)?|الصحفي(?:ة)?(?:\s+الشابة)?|الشاهد(?:ة)?|المحاسب(?:ة)?|عامل\s+التحويل(?:\s+المتقاعد)?|أمينة\s+الأرشيف|أمين\s+الأرشيف|المنسق\s+الميداني|البطل(?:ة)?|القائد(?:ة)?|الطبيب(?:ة)?|المهندس(?:ة)?|الأستاذ(?:ة)?|المعلم(?:ة)?|الضابط|العميل(?:ة)?|الحارس(?:ة)?|الوزير|الأمير(?:ة)?|الملك(?:ة)?)\s+(?:الشاب(?:ة)?\s+|المتقاعد(?:ة)?\s+|المخضرم(?:ة)?\s+)?([\p{L}]{2,14}(?:\s+[\p{L}]{2,14})?)/gu;

  const SUPPORTING_ROLE_RE =
    /شاهد|عامل|أمينة|أمين|صحفي|منسق|حارس|مساعد|طبيب|مهندس|ثانوي|مهمش/i;

  const ENV_PHRASE_PATTERN =
    /(?:داخل|في|إلى|نحو|قرب|أمام|على)\s+((?:محطة|رصيف|الرصيف|أرشيف|بوابة|البوابة|مستودع|مقطورة|مقر|قاعة|مكتب|مختبر|مرصد|حجرة|الحي|المسار|معبد|قلعة|غابة|برج|ساحة|سوق|ميناء|مدرسة|أكاديمية|نفق|جسر|مستشفى|سجن|مكتبة)\s+(?:«[^»]{2,28}»|[\p{L}\p{N}]{2,16}(?:\s+(?:ال)?[\p{L}\p{N}]{2,16}){0,2}))/gu;

  for (const item of storyTexts) {
    const txt = item.text;
    for (const match of txt.matchAll(ROLE_TITLE_PATTERN)) {
      const fullHeader = match[0] || "";
      const candidateRaw = (match[1] || "").trim();
      const tokens: string[] = [];
      for (const tok of candidateRaw.split(/\s+/)) {
        const cleanTok = tok.replace(/[،.؛:!؟«»]/g, "");
        if (!cleanTok || cleanTok.length < 2 || STOP_ARABIC_NAMES.has(cleanTok)) break;
        if (/^(?:ب|ل|و|ف|ك)?ال/.test(cleanTok) && tokens.length === 0) break;
        tokens.push(cleanTok);
        if (tokens.length >= 2) break;
      }
      if (tokens.length === 0) continue;
      const cleanName = tokens.join(" ");
      if (cleanName.length < 2) continue;
      const rolePrefix = fullHeader.slice(0, fullHeader.lastIndexOf(match[1] || "")).trim();
      const isSupporting = SUPPORTING_ROLE_RE.test(rolePrefix);
      const roleText = isSupporting
        ? `${rolePrefix || "شخصية"} (شخصية ثانوية / محورية في الأحداث)`
        : rolePrefix || "شخصية محورية";

      // If single token matches existing full name (e.g. "طارق" vs "طارق المنصور"), keep fuller name
      const cleanKey = normalizeArabicEntityKey(cleanName);
      const alreadyLonger = Array.from(charMap.values()).some((c) => {
        const ck = normalizeArabicEntityKey(c.canonicalName);
        return ck !== cleanKey && ck.startsWith(`${cleanKey} `);
      });
      if (alreadyLonger) continue;

      registerChar(cleanName, roleText);
    }

    // Detect action-verb + Arabic full name (e.g. "يرتدي طارق المنصور", "يضرب طارق المنصور")
    const VERB_NAME_PATTERN =
      /(?:يرتدي|يتسلل|يتجه|يلتقي|يلاحظ|يرصد|يضرب|يعيد|يحمل|ينكر|يعرض|يحذر|يقود|ينفذ|يكشف|يلتقط|تتجه|تلتقي|تكشف)\s+([\p{L}]{2,12}\s+ال[\p{L}]{3,14})/gu;
    for (const match of txt.matchAll(VERB_NAME_PATTERN)) {
      const fullName = (match[1] || "").trim();
      const first = fullName.split(/\s+/)[0] || "";
      if (STOP_ARABIC_NAMES.has(first) || /^(?:ال|ب|ل|و|ف)/.test(first)) continue;
      registerChar(fullName, "شخصية رئيسية في القصة");
    }

    for (const match of txt.matchAll(ENV_PHRASE_PATTERN)) {
      const locCandidate = (match[1] || "")
        .replace(/[«»]/g, "")
        .replace(/\s+(?:الذي|التي|حيث|عند|قبل|بعد|في|من|مع|تحت|فوق|وتدرك|لمقابلة|بأدلة|برجال|المتصلة).*$/, "")
        .trim();
      if (locCandidate.length >= 4 && locCandidate.length <= 48) {
        registerEnv(locCandidate, undefined, `موقع من ${item.sourceNote}`);
      }
    }
  }

  if (project.discovery.worldTwist?.trim()) {
    facts.push({
      category: "قانون العالم",
      fact: project.discovery.worldTwist.trim(),
      validFromChapter: 1,
      sourceNote: "من بطاقة الاكتشاف (World Twist)",
    });
  }
  if (project.discovery.protagonistGoalAndFlaw?.trim()) {
    const firstWord = project.discovery.protagonistGoalAndFlaw.trim().split(/[\s،:]/)[0];
    if (firstWord && firstWord.length >= 2 && firstWord.length <= 18) {
      registerChar(firstWord, "البطل الرئيسي");
    }
  }

  const characters = Array.from(charMap.values());
  const outfits: ExtractedOutfitInput[] = characters.map((c) => ({
    characterName: c.canonicalName,
    label: "الزي الافتتاحي — الفصل 1",
    validFromChapter: 1,
  }));

  return {
    characters,
    outfits,
    environments: Array.from(envMap.values()),
    motionRules: Array.from(motionMap.values()),
    worldFacts: facts,
  };
}

/**
 * Counts dialogue speakers, scene locations, & camera/motion cues across chapters not yet tracked in the Bible.
 */
export function countUnsyncedScriptEntities(project: StudioProject): {
  missingCharacters: string[];
  missingEnvironments: string[];
  missingMotionRules: string[];
  total: number;
} {
  const local = extractBibleLocallyFromProject(project);
  const missingCharacters = local.characters
    .map((c) => c.canonicalName)
    .filter((name) => !findMatchingCharacter(project.characters, name));

  const missingEnvironments = local.environments
    .map((e) => e.name)
    .filter((name) => {
      const envKey = normalizeArabicEntityKey(name);
      return !project.environments.some((env) => {
        const ek = normalizeArabicEntityKey(env.name);
        return (
          ek === envKey ||
          (ek.length >= 6 && envKey.includes(ek)) ||
          (envKey.length >= 6 && ek.includes(envKey))
        );
      });
    });

  const missingMotionRules = (local.motionRules || [])
    .map((m) => m.shotName)
    .filter(
      (shotName) =>
        !project.motionRules.some(
          (rule) => normalizeArabicEntityKey(rule.shotName) === normalizeArabicEntityKey(shotName),
        ),
    );

  return {
    missingCharacters,
    missingEnvironments,
    missingMotionRules,
    total: missingCharacters.length + missingEnvironments.length + missingMotionRules.length,
  };
}

/**
 * Unified AI + local fallback Bible synchronizer used by Overview, Workspace, and BibleView.
 */
export async function syncProjectBible(params: {
  project: StudioProject;
  targetChapter?: ChapterEntry | null;
  mode: "ai" | "local";
  runId?: string;
  signal?: AbortSignal;
}): Promise<{
  payload: ExtractedBiblePayload;
  source: "ai" | "local";
  provider?: string;
  model?: string;
  durationMs?: number;
  errorMessage?: string;
}> {
  const { project, targetChapter, mode, runId, signal } = params;
  const localPayload = extractBibleLocallyFromProject(project, targetChapter?.id);

  if (mode === "local") {
    return { payload: localPayload, source: "local" };
  }

  const activeRevText = targetChapter
    ? targetChapter.revisions.find((r) => r.id === targetChapter.activeRevisionId)?.text || ""
    : project.chapters
        .map((c) => {
          const rev = c.revisions.find((r) => r.id === c.activeRevisionId);
          return rev?.text ? `--- الفصل ${c.number}: ${c.title} ---\n${rev.text}` : "";
        })
        .filter(Boolean)
        .join("\n\n");

  const hasAnyStoryInput = Boolean(
    activeRevText.trim() ||
      project.synopsis.logline.trim() ||
      project.synopsis.premise.trim() ||
      project.outline.length > 0 ||
      (project.seasonArcs?.length || 0) > 0 ||
      project.discovery.protagonistGoalAndFlaw.trim() ||
      project.discovery.worldTwist.trim() ||
      targetChapter?.plan.scenes.length ||
      project.chapters.some((c) => c.plan.scenes.length > 0),
  );

  if (!hasAnyStoryInput) {
    return {
      payload: localPayload,
      source: "local",
      errorMessage: "أضف فكرة القصة أو مسودة فصل أولًا حتى يتمكن النظام من استخراج الشخصيات والأزياء والمواقع.",
    };
  }

  try {
    const res = await fetch("/api/studio/extract-bible", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        providerId: project.selectedTextProviderId || "gemini-server",
        modelOverride: project.selectedTextModel || undefined,
        runId,
        projectTitle: project.title,
        styleProfile: project.styleProfile,
        discovery: project.discovery,
        synopsis: project.synopsis,
        outline: project.outline,
        seasonArcs: (project.seasonArcs || []).map((arc) => ({
          arcNumber: arc.arcNumber,
          name: arc.name,
          chapterRange: arc.chapterRange,
          scientificOrWorldRule: arc.scientificOrWorldRule,
          majorEvents: arc.majorEvents,
          climaxAndHook: arc.climaxAndHook,
          chapters: (arc.chapters || []).slice(0, 12).map((ch) => ({
            chapterNumber: ch.chapterNumber,
            title: ch.title,
            plotBeat: ch.plotBeat,
            worldRuleApplied: ch.worldRuleApplied,
            transitionOut: ch.transitionOut,
          })),
        })),
        chapterNumber: targetChapter?.number || 1,
        chapterTitle: targetChapter?.title || "",
        chapterPlan: targetChapter?.plan || null,
        allChapterPlans: project.chapters.map((c) => ({
          number: c.number,
          title: c.title,
          scenes: c.plan.scenes,
        })),
        draftText: activeRevText,
        existingCharacters: project.characters.map((c) => ({
          canonicalName: c.canonicalName,
          role: c.role,
          hasVisualFixed: isUsefulVisualValue(c.visualFixed.faceAndEyes),
        })),
        existingEnvironments: project.environments.map((e) => e.name),
        existingMotionRules: project.motionRules.map((m) => m.shotName),
        existingFacts: project.worldFacts.map((f) => f.fact),
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.data) {
      return {
        payload: localPayload,
        source: "local",
        errorMessage: json?.error || "تعذّر الاستخراج الذكي، تم التحويل للاستخراج المحلي الفوري.",
      };
    }

    const aiData = json.data as Partial<ExtractedBiblePayload>;
    const mergedPayload: ExtractedBiblePayload = {
      characters: Array.isArray(aiData.characters) ? [...aiData.characters] : [...localPayload.characters],
      outfits: Array.isArray(aiData.outfits) ? [...aiData.outfits] : [...localPayload.outfits],
      environments: Array.isArray(aiData.environments)
        ? [...aiData.environments]
        : [...localPayload.environments],
      motionRules: Array.isArray(aiData.motionRules)
        ? [...aiData.motionRules]
        : [...(localPayload.motionRules || [])],
      worldFacts: Array.isArray(aiData.worldFacts) ? [...aiData.worldFacts] : [...localPayload.worldFacts],
    };

    // Ensure any local Fountain speakers not returned by AI are still included
    for (const lc of localPayload.characters) {
      const k = normalizeArabicEntityKey(lc.canonicalName);
      if (
        !mergedPayload.characters.some(
          (c) => normalizeArabicEntityKey(c.canonicalName) === k,
        )
      ) {
        mergedPayload.characters.push(lc);
      }
    }

    // Ensure any local scene/plan environments omitted by AI are still included
    for (const le of localPayload.environments) {
      const k = normalizeArabicEntityKey(le.name);
      if (
        !mergedPayload.environments.some(
          (e) => normalizeArabicEntityKey(e.name) === k,
        )
      ) {
        mergedPayload.environments.push(le);
      }
    }

    // Ensure any local motion/shot rules omitted by AI are still included
    for (const lm of localPayload.motionRules || []) {
      const k = normalizeArabicEntityKey(lm.shotName);
      if (
        !(mergedPayload.motionRules || []).some(
          (m) => normalizeArabicEntityKey(m.shotName) === k,
        )
      ) {
        mergedPayload.motionRules = [...(mergedPayload.motionRules || []), lm];
      }
    }

    return {
      payload: mergedPayload,
      source: "ai",
      provider: json.provider,
      model: json.model,
      durationMs: json.durationMs,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    return {
      payload: localPayload,
      source: "local",
      errorMessage: "تعذر الاتصال بالخادم، تم تطبيق الاستخراج المحلي من النصوص.",
    };
  }
}

export function buildBibleSyncRunLog(params: {
  runId: string;
  projectTitle: string;
  chapterLabel: string;
  provider?: string;
  model?: string;
  durationMs?: number;
  stats: BibleMergeStats;
}): ModelRun {
  const { runId, chapterLabel, provider, model, durationMs, stats } = params;
  return {
    id: runId,
    stage: "مزامنة الموسوعة تلقائيًا",
    chapterLabel,
    provider: provider || "gemini-server",
    model: model || "-",
    promptVersion: "bible-extract-v2.0",
    snapshotId: null,
    branchLabel: "bible-sync",
    status: "completed",
    durationMs: durationMs || 0,
    costDisplay: "غير متاحة من المزود",
    createdAt: new Date().toLocaleString("ar-EG"),
    note: `أُضيف: ${stats.addedCharacters} شخصيات، ${stats.addedOutfits} أزياء، ${stats.addedEnvironments} مواقع، ${stats.addedMotionRules} قواعد كاميرا، ${stats.addedFacts} حقائق.`,
  };
}
