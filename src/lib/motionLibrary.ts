import type {
  ChapterEntry,
  EnvironmentEntry,
  ShotMotionRule,
  StoryboardPanel,
  StudioProject,
} from "../types/studio";

export const STUDIO_MOTION_CHOREOGRAPHY_PACK: Omit<ShotMotionRule, "id">[] = [
  {
    shotName: "لقطة تأسيسية شاملة (Wide Establishing)",
    framingCode: "EWS",
    cameraAngle: "زاوية منخفضة واسعة (24mm)",
    narrativeUse: "تأسيس حجم الموقع وعمق المعمار ووضع الشخصيات داخل الفضاء قبل اشتعال الحدث.",
    axisRule: "ثبّت اتجاه المعلم الرئيسي ومصدر الضوء في الخلفية ليبقى مرجعًا في اللوحات التالية.",
    bodyMechanics: "Small dynamic figures anchored in foreground/midground against towering architecture, wind-swept cloth showing scale.",
    lensAndDepth: "Wide 24mm perspective with crisp foreground debris, midground characters, and deep atmospheric haze background.",
    continuityRule: "Preserve exact landmark orientation, horizon height, and key light direction across subsequent cuts in this scene.",
  },
  {
    shotName: "اندفاع بطولي منخفض (Low-Angle Hero Rush)",
    framingCode: "LOW-HERO",
    cameraAngle: "زاوية منخفضة حادة للأعلى (28mm)",
    narrativeUse: "إظهار الهيبة أو القفز/الاندفاع أو إطلاق القوة بتكبير الأطراف الأمامية.",
    axisRule: "وجّه خط الحركة والشرر قطريًا من أسفل اليمين إلى أعلى اليسار لشد التمرير العمودي.",
    bodyMechanics: "Deep knee bend or forward lunge, torso twisted into strike, foreshortened leading arm/boot toward camera, coat tails flaring.",
    lensAndDepth: "28mm dramatic low-angle upward tilt with strong vertical perspective lines and diagonal rim highlights.",
    continuityRule: "Carry kinetic momentum vector into the next panel impact or reaction beat along the same screen direction.",
  },
  {
    shotName: "مواجهة فوق الكتف (Over-the-Shoulder Anchor)",
    framingCode: "OTS",
    cameraAngle: "خلف كتف المتكلم نحو الخصم (50mm)",
    narrativeUse: "ربط متكلمَيْن بصريًا في مواجهة متوترة مع الحفاظ على محور ١٨٠ درجة.",
    axisRule: "الشخصية الأمامية بظهر/كتف على حافة الكادر والشخصية المقابلة تواجهها عبر الخط الوهمي دون قفز المحور.",
    bodyMechanics: "Foreground figure seen from back/shoulder edge framing the opponent's tense stance and braced shoulders across depth.",
    lensAndDepth: "50mm medium-depth compression with softly shadowed foreground shoulder and razor-sharp focal plane on facing character.",
    continuityRule: "Lock left/right screen side per character for the entire confrontation unless a clear camera transition panel bridges sides.",
  },
  {
    shotName: "بؤرة عاطفية قريبة جدًا (Extreme Close-Up)",
    framingCode: "ECU",
    cameraAngle: "لقطة ماكرو للعيون أو القبضة (85mm)",
    narrativeUse: "كشف الصدمة أو القرار اللحظي أو الخيانة الصامتة عبر بريق العين أو ارتجاف اليد.",
    axisRule: "وجّه نظرة العين أو حركة اليد نحو نفس جهة الخصم المرسومة في اللوحة السابقة.",
    bodyMechanics: "Tightly framed intense eye contraction, clenched jaw muscle, or white-knuckle grip on weapon/relic with floating ash/sparks.",
    lensAndDepth: "85mm macro tight framing, crisp specular iris highlight, shallow background falloff.",
    continuityRule: "Maintain exact eye scar side, directional rim light side, and gaze eyeline established in preceding shot.",
  },
  {
    shotName: "انكسار مائل حركي (Dutch-Tilt Impact)",
    framingCode: "DUTCH",
    cameraAngle: "أفق مائل بحدة ١٨ درجة (35mm)",
    narrativeUse: "تجسيد الارتطام أو الانفجار أو اختلال التوازن النفسي والجسدي.",
    axisRule: "أملِ الأفق باتجاه عكس حركة القذف مع شظايا وغبار يواصل اتجاه اللوحة السابقة.",
    bodyMechanics: "Off-balance recoil, arching spine, limbs splayed mid-knockback, swirling cloak and flying rubble along blast vector.",
    lensAndDepth: "35mm skewed 18-degree horizon tilt with motion-blur embers and stark diagonal shadow blocks.",
    continuityRule: "Inherit blast/injury state directly from previous panel resultingState and carry knockback direction into landing frame.",
  },
  {
    shotName: "اشتباك جانبي متقابل (Side-Profile Clash)",
    framingCode: "PROFILE",
    cameraAngle: "بروفايل جانبي حاد (50mm)",
    narrativeUse: "إظهار تصادم مباشر أو تباين المسافة والمساواة/التفوق بين خصمين.",
    axisRule: "الطرف الأول من اليسار لليمين والثاني من اليمين لليسار على مستوى عين مشترك.",
    bodyMechanics: "Crisp lateral silhouette, crouched weight transfer onto front foot, extended arm/blade tension, neck and chin sharp in profile.",
    lensAndDepth: "50mm crisp lateral plane, clear negative space between opponents emphasizing tension gap.",
    continuityRule: "Match height difference and wound side strictly from previous confrontation shot.",
  },
  {
    shotName: "سقوط أو سيطرة علوية (Steep High-Angle Plunge)",
    framingCode: "HIGH",
    cameraAngle: "زاوية علوية شاهقة للأسفل (24mm)",
    narrativeUse: "إشعار القارئ بالعجز أو السقوط في الهاوية أو ضخامة الخطر المحيط بالبطل.",
    axisRule: "اجعل قاع الهاوية أو مركز التهديد في أسفل الإطار مع تلاشي الصخور نحو العمق.",
    bodyMechanics: "Upward-reaching hand or curling body falling into abyssal depth, foreshortened shoulders over smaller legs below.",
    lensAndDepth: "24mm steep top-down vertigo framing with deep abyssal gradient toward bottom of frame.",
    continuityRule: "Bridge cliff-edge betrayal or knockback directly into abyssal pit arrival.",
  },
  {
    shotName: "وقفة صمت وتوتر قبل الذروة (Silent Reaction Cut)",
    framingCode: "SILENT-MCU",
    cameraAngle: "لقطة متوسطة قريبة هادئة (50mm)",
    narrativeUse: "كسر الإيقاع للحظة صامتة مشحونة قبل الانفجار أو الكشف الحاسم.",
    axisRule: "اترك فراغًا مظلمًا أو سماءً نظيفة أعلى الكادر لإبراز العزلة والصمت البصري.",
    bodyMechanics: "Subtle head turn, stillness amid settling dust particles, lowered weapon or parted lips in silent realization.",
    lensAndDepth: "50mm balanced chest-up framing, quiet negative space above head, fine atmospheric dust motes.",
    continuityRule: "Reflect emotional reaction to the immediately preceding action and aim gaze toward the upcoming cliffhanger.",
  },
];

const ARABIC_TO_ENGLISH_VISUAL_TERMS: [RegExp, string][] = [
  [/وادي الرماد/gi, "cracked volcanic ash valley"],
  [/حافه?\s*الهاويه?|الهاويه?\s*السوداء|هاويه?/gi, "crumbling black obsidian cliff edge above deep abyss"],
  [/قاع\s*الهاويه?|الحفره?\s*السفليه?|حفره?\s*مظلمه?/gi, "deep isolated rocky abyss pit"],
  [/الممر\s*الحجري\s*الضيق|ممر\s*حجري/gi, "narrow crumbling stone ridge path"],
  [/القبو\s*المحظور|غرفه?\s*الإعدام|حفره?\s*الإعدام/gi, "dark stone execution chamber with rusty iron chains"],
  [/السوق\s*السوداء/gi, "narrow shadowed subterranean brick alleyways"],
  [/أسطح\s*أبراج|أبراج\s*العاصمه?|أبراج/gi, "high gothic stone rooftops and watchtowers"],
  [/الأرشيف\s*الغارق|غرفه?\s*التقييد/gi, "flooded ancient stone hall with heavy chains and submerged columns"],
  [/القصر\s*الملكي|القصر/gi, "austere dark stone royal fortress hall"],
  [/المقام\s*العلوي|مذبح/gi, "high exposed pale-marble ceremonial stone terrace"],
  [/الجسر\s*المعل[ّ]?ق|جسر/gi, "suspended stone bridge over mist"],
  [/برج/gi, "stone tower"],
  [/غابه?/gi, "misty dark forest"],
  [/كهف|مغاره?/gi, "damp dark basalt cavern"],
  [/أقواس\s*حجريه?/gi, "stone arches"],
  [/عظام\s*تنانين|عظام/gi, "massive charred dragon bones"],
  [/رماد\s*متطاير|رماد/gi, "swirling glowing embers and gray ash"],
  [/بركان|صهاره?|حمم/gi, "glowing crimson magma fissures"],
  [/صخر\s*بركاني|بازلت|صخور/gi, "jagged dark basalt rocks"],
  [/أرض\s*متصدعه?|شقوق/gi, "fissured cracked stone ground"],
  [/سلاسل/gi, "heavy iron chains"],
  [/ضباب/gi, "dense low-lying mist"],
  [/دخان/gi, "thick dark smoke"],
  [/شعاع|وميض|توهج/gi, "piercing directional rim glow"],
  [/قرمزي|دموي|أحمر/gi, "crimson-red accent light"],
  [/أزرق\s*فولاذي|بارد/gi, "cold steel-blue ambient light"],
  [/ذهبي|كهرماني|عنبري/gi, "warm amber-gold rim light"],
  [/ظلام\s*حالك|ظلال\s*قاسيه?|داكن/gi, "stark deep ink shadows"],
  [/ليل|قمريه?/gi, "cold moonlit night"],
  [/غروب|شفق/gi, "stormy dusk twilight"],
  [/فجر/gi, "pale misty dawn"],
  // Creatures, weapons, injuries, actions, emotions for true panel-to-panel continuity
  [/تنين\s*الرماد\s*الاسود|تنين\s*الرماد\s*الأسود|تنين\s*اسود|تنين\s*أسود/gi, "colossal black ash dragon with obsidian scales and massive tattered wings"],
  [/فرخ\s*التنين\s*المتحور|فرخ\s*متحور|فرخ\s*تنين/gi, "small mutated black dragon hatchling with glowing venom fangs"],
  [/تنين|التنين/gi, "massive non-humanoid winged dragon beast"],
  [/جناح\w*/gi, "massive tattered dragon wings"],
  [/مخلب\w*|مخالب/gi, "razor glowing claws"],
  [/أنياب|انياب|فك/gi, "sharp fanged reptilian jaws"],
  [/حراشف|قرون/gi, "obsidian scales and swept horns"],
  [/لهب\s*اسود|لهب\s*أسود|نار\s*سوداء/gi, "dark crimson-black flames"],
  [/لهب|نيران|ملتهب|مشتعل/gi, "blazing fiery embers and flames"],
  [/دماء|دموي|ينزف|نزيف/gi, "crimson blood splatter"],
  [/جرح|جروح|جريح|مصاب|مطعون/gi, "bleeding battle wound"],
  [/عروق\s*سوداء|سم|مسموم/gi, "dark pulsing poisoned veins"],
  [/نصل\s*مكسور|شظيه?\s*معدنيه?|متصدع/gi, "shattered cracked metal blade shard"],
  [/نصل|سيف|خنجر/gi, "sharp forged steel blade"],
  [/ختم\s*ملكي/gi, "glowing etched royal seal crest on blade"],
  [/أنبوب\s*زجاجي|انبوب\s*زجاجي|سائل\s*فسفوري/gi, "cracked glass vial glowing with phosphorescent lure liquid"],
  [/درع|دروع/gi, "cracked battered hunter armor"],
  [/ينقض|هجوم|يندفع/gi, "lunging fierce mid-air dive attack"],
  [/يغرس|يطعن|طعن/gi, "forcefully impaling strike"],
  [/يسقط|هبوط|سقوط/gi, "plummeting downward fall"],
  [/يركل|يطيح|يقذف/gi, "violent knockback throw through debris"],
  [/ينحني|خضوع/gi, "bowing giant head in terrified submission"],
  [/يتراجع/gi, "stepping back coldly"],
  [/مذعور|فزع|رعب/gi, "wide-eyed terror expression"],
  [/غاضب|غضب/gi, "fierce furious glare"],
  [/مصدوم|ذهول|صدمه?/gi, "stunned shocked micro-expression"],
  [/هاله?\s*قرمزيه?/gi, "explosive dark crimson aura wave"],
  [/بيضة\s*تنين|بيضه?\s*سوداء/gi, "cracked obsidian dragon egg"],
  [/عظم|عظام/gi, "charred monster bones"],
  [/صدوع|شروخ/gi, "glowing cracked fissure lines"],
  [/سماء\s*حمراء|سماء\s*متشققه?/gi, "fractured crimson stormy sky"],
  [/بارد|ببرود/gi, "cold emotionless expression"],
  [/صمت/gi, "heavy tense silence"],
];

export type TurnaroundViewKey = "front" | "three-quarter" | "side" | "back";

export function resolveTurnaroundAngleLabel(
  shotType?: string,
  cameraAngle?: string,
  blockingAxis?: string,
): { key: TurnaroundViewKey; labelAr: string; labelEn: string } {
  const norm = `${shotType || ""} ${cameraAngle || ""} ${blockingAxis || ""}`.toLowerCase();
  if (/خلف|ظهر|من الخلف|\bback\b|\brear\b|from behind|over[-_\s]?the[-_\s]?shoulder|فوق الكتف/.test(norm)) {
    return { key: "back", labelAr: "خلفي", labelEn: "REAR BACK VIEW" };
  }
  if (/جانب|بروفايل|\bside\b|\bprofile\b/.test(norm)) {
    return { key: "side", labelAr: "جانبي", labelEn: "SIDE PROFILE VIEW" };
  }
  if (/3\/4|3-4|three[-_\s]?quarter|ثلاثة أرباع|مائل|dutch|tilt|dynamic|action|انقضاض|low[-_\s]?angle|منخفض/.test(norm)) {
    return { key: "three-quarter", labelAr: "3/4 مائل", labelEn: "THREE-QUARTER (3/4) VIEW" };
  }
  return { key: "front", labelAr: "أمامي", labelEn: "FRONT VIEW" };
}

export function translateArabicVisualCues(text: string): string {
  if (!text) return "";
  let result = text;
  const collectedEnglish: string[] = [];
  for (const [pattern, eng] of ARABIC_TO_ENGLISH_VISUAL_TERMS) {
    if (pattern.test(result)) {
      collectedEnglish.push(eng);
      result = result.replace(pattern, " ");
    }
  }
  // Keep any original English words already in text (strip stray Arabic, pipes, middots, lone numbers, and lone punctuation)
  const asciiParts = result
    .replace(/[\u0600-\u06FF\u0660-\u0669،؛؟ـ·•|]+/g, " ")
    .replace(/(?:^|\s)\d+(?=\s|$)/g, " ")
    .replace(/(?:^|\s)[-,.;:!?/\\()[\]{}]+(?=\s|$)/g, " ")
    .replace(/^[\s-,.;:]+|[\s-,.;:]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const hasLetters = /[a-zA-Z]{3,}/.test(asciiParts);
  const merged = [...new Set([...collectedEnglish, ...(hasLetters ? [asciiParts] : [])])];
  return merged.join(", ").replace(/,\s*,+/g, ", ").trim();
}

function clipClean(text: string, max: number): string {
  const s = text.trim();
  if (s.length <= max) return s;
  const sub = s.slice(0, max);
  const lastSep = Math.max(sub.lastIndexOf(", "), sub.lastIndexOf(" "));
  return (lastSep > max * 0.55 ? sub.slice(0, lastSep) : sub).replace(/[,;\s-]+$/, "").trim();
}

export function buildRichEnvironmentVisualCue(
  env: EnvironmentEntry | undefined,
  lighting?: string,
  colorMood?: string,
  shotContext?: string,
): string {
  const rawParts: string[] = [];
  if (env?.englishDesc && env.englishDesc.trim()) {
    rawParts.push(env.englishDesc.trim());
  }

  const shotLower = (shotContext || "").toLowerCase();
  if (/close|cu|ecu|مقربة|قريبة/.test(shotLower)) {
    rawParts.push("shallow depth architectural background behind subject");
  } else if (/wide|ews|establish|واسعة|عريضة|تأسيس/.test(shotLower)) {
    rawParts.push("wide-angle full spatial depth with clear corridors and exits");
  }
  if (/low|worm|سفلية|منخفضة/.test(shotLower)) {
    rawParts.push("low-angle upward perspective showing towering walls and ceiling");
  } else if (/high|overhead|bird|علوية|طائر/.test(shotLower)) {
    rawParts.push("elevated vantage revealing floor layout and movement corridors");
  }

  const zonesText = env?.spatialZones
    ? [env.spatialZones.foreground, env.spatialZones.midground, env.spatialZones.background]
        .filter(Boolean)
        .join(", ")
    : "";

  const envRaw = env
    ? [
        env.name,
        env.landmarks,
        env.compassLayout,
        zonesText,
        env.movementPaths,
        env.elevationAndScale,
        env.materialsAndPalette,
        env.weatherAndTime,
        env.lightingDefault,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  const translatedEnv = translateArabicVisualCues(envRaw);
  if (translatedEnv) rawParts.push(translatedEnv);

  const lightRaw = [lighting, colorMood].filter(Boolean).join(" ");
  const translatedLight = translateArabicVisualCues(lightRaw);
  if (translatedLight) rawParts.push(translatedLight);

  // Deduplicate comma/semicolon-separated clauses case-insensitively
  const seen = new Set<string>();
  const uniqueTokens: string[] = [];
  for (const part of rawParts) {
    for (const seg of part.split(/[,;]+/)) {
      const cleaned = seg.trim();
      const key = cleaned.toLowerCase();
      if (cleaned.length >= 3 && !seen.has(key)) {
        seen.add(key);
        uniqueTokens.push(cleaned);
      }
    }
  }

  if (uniqueTokens.length === 0) {
    return "dramatic dark-fantasy ruined stone setting with atmospheric depth haze and stark rim lighting";
  }
  return clipClean(uniqueTokens.join(", "), 285);
}

export function matchMotionRuleForPanel(
  project: StudioProject,
  panel: StoryboardPanel,
): ShotMotionRule | undefined {
  const norm = `${panel.shotType || ""} ${panel.cameraAngle || ""} ${panel.blockingAxis || ""}`.toLowerCase();
  const projectRules = project.motionRules || [];

  const exactProject = projectRules.find(
    (r) =>
      (r.framingCode && norm.includes(r.framingCode.toLowerCase())) ||
      (r.shotName && norm.includes(r.shotName.toLowerCase())) ||
      (r.cameraAngle && norm.includes(r.cameraAngle.toLowerCase())),
  );

  // Match against rich studio choreography pack for concrete bodyMechanics & lensAndDepth
  let packMatch: Omit<ShotMotionRule, "id"> | undefined;
  if (/extreme[-_\s]?close|ecu|قريبة جد|eye|macro/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "ECU");
  } else if (/over[-_\s]?(?:the[-_\s]?)?shoulder|ots|فوق الكتف/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "OTS");
  } else if (/dutch|tilt|tilted|مائل/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "DUTCH");
  } else if (/side|profile|جانب|بروفايل/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "PROFILE");
  } else if (/high[-_\s]?angle|plunge|علوية|top[-_\s]?down/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "HIGH");
  } else if (/extreme[-_\s]?wide|ews|واسعة جد|establishing|تأسيسية/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "EWS");
  } else if (/low[-_\s]?angle|low|منخفض/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "LOW-HERO");
  } else if (/silent|reaction|صمت|close[-_\s]?up|\bmcu\b|قريبة/.test(norm)) {
    packMatch = STUDIO_MOTION_CHOREOGRAPHY_PACK.find((r) => r.framingCode === "SILENT-MCU");
  }

  if (exactProject && packMatch) {
    return {
      ...exactProject,
      bodyMechanics: exactProject.bodyMechanics || packMatch.bodyMechanics,
      lensAndDepth: exactProject.lensAndDepth || packMatch.lensAndDepth,
      continuityRule: exactProject.continuityRule || packMatch.continuityRule,
    };
  }
  if (exactProject) return exactProject;
  if (packMatch) {
    return {
      id: `studio-pack-${packMatch.framingCode}`,
      ...packMatch,
    };
  }
  return projectRules[0];
}

export function buildPanelInterlockContext(
  project: StudioProject,
  panel: StoryboardPanel,
  chapter?: ChapterEntry,
): {
  compactInterlock: string;
  prevPanel?: StoryboardPanel;
  nextPanel?: StoryboardPanel;
} {
  if (!chapter || chapter.panels.length === 0) {
    return { compactInterlock: "" };
  }
  const ordered = chapter.panels.slice().sort((a, b) => a.orderIndex - b.orderIndex);
  const idx = ordered.findIndex((p) => p.id === panel.id);
  const prevPanel = idx > 0 ? ordered[idx - 1] : undefined;
  const nextPanel = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : undefined;

  const chunks: string[] = [];

  if (prevPanel) {
    const sameEnv = Boolean(panel.environmentId && prevPanel.environmentId === panel.environmentId);
    const sameScene = prevPanel.sceneIndex === panel.sceneIndex;
    const prevCarryRaw = [
      prevPanel.resultingState,
      panel.priorState,
      prevPanel.action ? prevPanel.action.slice(0, 65) : "",
    ]
      .filter(Boolean)
      .join(" ");
    const prevCarry = translateArabicVisualCues(prevCarryRaw);
    const axis = panel.blockingAxis || prevPanel.blockingAxis;
    const axisHint = axis && /[a-zA-Z-]{3,}/.test(axis) ? `, axis ${clipClean(axis, 24)}` : "";

    if (sameEnv || sameScene) {
      chunks.push(
        `From Panel ${prevPanel.orderIndex}: SAME lighting/location${axisHint}${prevCarry ? `, carry (${clipClean(prevCarry, 68)})` : ""}`,
      );
    } else {
      const envName = project.environments.find((e) => e.id === panel.environmentId)?.name;
      const envEng = envName ? translateArabicVisualCues(envName) : "";
      chunks.push(
        `Cut from Panel ${prevPanel.orderIndex}: enter ${clipClean(envEng || "new space", 42)}${prevCarry ? `, keeping prior state (${clipClean(prevCarry, 58)})` : ""}`,
      );
    }
  } else {
    chunks.push("Episode Cold-Open hook establishing scale and threat");
  }

  if (nextPanel) {
    const nextCue = translateArabicVisualCues(nextPanel.action || "");
    const nextShot = `${nextPanel.shotType} ${nextPanel.cameraAngle}`.toLowerCase();
    if (/close|ecu|قريبة/.test(nextShot)) {
      chunks.push(`Lead to Panel ${nextPanel.orderIndex} close-up: aim gaze toward target`);
    } else if (/wide|plunge|impact|انفجار|واسعة|سقوط/.test(nextShot)) {
      chunks.push(`Build momentum into Panel ${nextPanel.orderIndex} impact${nextCue ? ` (${clipClean(nextCue, 36)})` : ""}`);
    } else if (nextCue) {
      chunks.push(`Bridge into Panel ${nextPanel.orderIndex} (${clipClean(nextCue, 36)})`);
    }
  } else if (chapter.panels.length >= 2) {
    chunks.push("Final Chapter Cliffhanger frame: peak dramatic tension");
  }

  return {
    compactInterlock: clipClean(chunks.join(". "), 210),
    prevPanel,
    nextPanel,
  };
}
