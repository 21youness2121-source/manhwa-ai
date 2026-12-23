import type {
  ChapterEntry,
  ChapterPlan,
  ChapterPlanBeat,
  ChapterScenePlan,
  StoryArc,
  StudioProject,
} from "../types/studio";

export interface ArcChapterBlueprintContext {
  projectTitle: string;
  genre: string;
  tone: string;
  logline: string;
  coreQuestion: string;
  protagonistGoalAndFlaw: string;
  worldTwist: string;
  avoids: string;
  arcId?: string;
  arcNumber?: number;
  arcName: string;
  arcRangeLabel: string;
  scientificOrWorldRule: string;
  arcMajorEvents: string[];
  arcClimaxAndHook: string;
  arcTransitionFromPrev?: string;
  arcTransitionToNext?: string;
  chapterBeat?: {
    chapterNumber: number;
    title: string;
    plotBeat: string;
    worldRuleApplied?: string;
    transitionIn: string;
    transitionOut: string;
  };
  prevChapterBeatSummary?: string;
  nextChapterBeatTitle?: string;
  prevChapterLastClockTime?: string;
  expectedPropsFromBeat: string[];
  expectsArrivalCue: boolean;
}

export interface PlanCausalityIssue {
  id: string;
  severity: "error" | "warning";
  sceneIndex?: number;
  category: string;
  message: string;
}

export interface PlanCausalityReport {
  isAligned: boolean;
  issues: PlanCausalityIssue[];
  missingBeatProps: string[];
}

const PROP_CUE_PATTERNS: Array<{ re: RegExp; label: string; aliases: RegExp }> = [
  {
    re: /رسالة\s*هاتفية|رساله?\s*نصية|إشعار/i,
    label: "هاتف الشخصية والرسالة النصية الظاهرة على الشاشة",
    aliases: /هاتف|جوال|موبايل|رسالة|شاشة|phone|message|screen/i,
  },
  {
    re: /هاتف|جوال|موبايل/i,
    label: "هاتف محمول مضيء",
    aliases: /هاتف|جوال|موبايل|phone/i,
  },
  {
    re: /تذكرة(?:\s*مخرومة|\s*صفراء)?/i,
    label: "صورة/نسخة التذكرة المخرومة",
    aliases: /تذكرة|ticket/i,
  },
  {
    re: /ساعة\s*جيب|ساعة\s*يد|ساعة\s*الحائط|ساعة\s*مكسورة/i,
    label: "ساعة الجيب / الساعة المتوقفة",
    aliases: /ساعة|عقرب|watch|clock/i,
  },
  {
    re: /سلسلة\s*مفاتيح|مفتاح|قفل/i,
    label: "المفاتيح / القفل",
    aliases: /مفتاح|مفاتيح|قفل|key|lock/i,
  },
  {
    re: /مصباح|كشاف|فانوس/i,
    label: "مصباح الإضاءة / الكشاف",
    aliases: /مصباح|كشاف|فانوس|ضوء|flashlight|lantern/i,
  },
  {
    re: /صورة\s*أرشيفية|صورة\s*بفلاش|قصاصة/i,
    label: "الصورة الأرشيفية / القصاصة",
    aliases: /صورة|أرشيف|قصاصة|photo|clipping/i,
  },
  {
    re: /مخطط|دفتر|سجل|ملف/i,
    label: "المخطط / الدفتر / الملف الورقي",
    aliases: /مخطط|دفتر|سجل|ملف|blueprint|ledger|notebook|file/i,
  },
  {
    re: /طباشير|وشاح|دبوس\s*فضي|شريط/i,
    label: "الدليل المادي المحدد (طباشير/وشاح/دبوس/شريط)",
    aliases: /طباشير|وشاح|دبوس|شريط|chalk|scarf|pin|tape/i,
  },
];

export function extractExpectedPropsFromBeat(text: string): string[] {
  const src = (text || "").trim();
  if (!src) return [];
  const found: string[] = [];
  for (const cue of PROP_CUE_PATTERNS) {
    if (cue.re.test(src) && !found.some((x) => cue.aliases.test(x))) {
      found.push(cue.label);
    }
  }
  return found;
}

export function parseClockTimeMinutes(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.match(/\b(\d{1,2})\s*[:：]\s*(\d{2})\b/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

function findMatchingArcAndBeat(
  arcs: StoryArc[] | undefined,
  chapter: ChapterEntry,
): {
  arc?: StoryArc;
  beat?: ChapterPlanBeat;
  prevBeat?: ChapterPlanBeat;
  nextBeat?: ChapterPlanBeat;
} {
  const list = Array.isArray(arcs) ? arcs : [];
  if (list.length === 0) return {};

  const matchedArc =
    list.find(
      (a) =>
        Array.isArray(a.chapterRange) &&
        chapter.number >= a.chapterRange[0] &&
        chapter.number <= a.chapterRange[1],
    ) ||
    list.find((a) => a.name.trim() === (chapter.arcName || "").trim()) ||
    list[0];

  const allBeats: ChapterPlanBeat[] = [];
  for (const a of list) {
    for (const b of a.chapters || []) {
      allBeats.push(b);
    }
  }
  allBeats.sort((a, b) => a.chapterNumber - b.chapterNumber);

  const beat =
    (matchedArc?.chapters || []).find((b) => b.chapterNumber === chapter.number) ||
    allBeats.find((b) => b.chapterNumber === chapter.number);
  const prevBeat = allBeats.find((b) => b.chapterNumber === chapter.number - 1);
  const nextBeat = allBeats.find((b) => b.chapterNumber === chapter.number + 1);

  return { arc: matchedArc, beat, prevBeat, nextBeat };
}

export function resolveChapterArcContext(
  project: StudioProject,
  chapter: ChapterEntry,
): ArcChapterBlueprintContext {
  const { arc, beat, prevBeat, nextBeat } = findMatchingArcAndBeat(project.seasonArcs, chapter);
  const prevChapter = project.chapters.find((c) => c.number === chapter.number - 1);
  const prevLastScene =
    prevChapter && prevChapter.plan.scenes.length > 0
      ? prevChapter.plan.scenes[prevChapter.plan.scenes.length - 1]
      : undefined;

  const beatCombinedText = [
    beat?.plotBeat,
    beat?.transitionIn,
    beat?.transitionOut,
    chapter.plan.objective,
    chapter.plan.closingHook,
  ]
    .filter(Boolean)
    .join(" ");

  const expectedPropsFromBeat = extractExpectedPropsFromBeat(beatCombinedText);
  const expectsArrivalCue =
    /يصل|تصل|يتجه|تتجه|يتسلل|راكض|يركض|يقتحم|سيارة|مرآب|محطة|مقر|مكتب|دخول|وصول|ينتقل/i.test(
      beatCombinedText,
    ) || chapter.number === 1;

  return {
    projectTitle: project.title,
    genre: project.discovery.primaryGenre || "",
    tone: project.discovery.tone || "",
    logline: project.synopsis.logline || "",
    coreQuestion: project.discovery.centralQuestion || "",
    protagonistGoalAndFlaw: project.discovery.protagonistGoalAndFlaw || "",
    worldTwist: project.discovery.worldTwist || "",
    avoids: project.discovery.avoids || "",
    arcId: arc?.id,
    arcNumber: arc?.arcNumber,
    arcName: arc?.name || chapter.arcName || "القوس الأول",
    arcRangeLabel: arc?.chapterRange
      ? `الفصول ${arc.chapterRange[0]}–${arc.chapterRange[1]}`
      : "",
    scientificOrWorldRule: arc?.scientificOrWorldRule || project.discovery.worldTwist || "",
    arcMajorEvents: arc?.majorEvents || [],
    arcClimaxAndHook: arc?.climaxAndHook || "",
    arcTransitionFromPrev: arc?.transitionFromPrev,
    arcTransitionToNext: arc?.transitionToNext,
    chapterBeat: beat
      ? {
          chapterNumber: beat.chapterNumber,
          title: beat.title,
          plotBeat: beat.plotBeat,
          worldRuleApplied: beat.worldRuleApplied || arc?.scientificOrWorldRule,
          transitionIn: beat.transitionIn,
          transitionOut: beat.transitionOut,
        }
      : undefined,
    prevChapterBeatSummary: prevBeat?.plotBeat,
    nextChapterBeatTitle: nextBeat ? `${nextBeat.title} (ممنوع حرق أحداثه مبكرًا)` : undefined,
    prevChapterLastClockTime: prevLastScene?.clockTime || prevLastScene?.timeOfDay,
    expectedPropsFromBeat,
    expectsArrivalCue,
  };
}

export function normalizePlanScenesWithCausality(
  rawScenes: Array<{
    id?: string;
    title: string;
    locationName: string;
    timeOfDay: string;
    clockTime?: string;
    entryTransition?: string;
    requiredProps?: unknown;
    causalLink?: string;
    charactersInScene?: string[];
    conflict: string;
    outcomeShift: string;
    panelBudget?: number;
  }>,
  ctx?: ArcChapterBlueprintContext,
): ChapterScenePlan[] {
  return rawScenes.map((s, idx) => {
    const cleanProps = Array.isArray(s.requiredProps)
      ? s.requiredProps.map((x) => String(x || "").trim()).filter(Boolean)
      : typeof s.requiredProps === "string"
        ? s.requiredProps
            .split(/[،,;]+/)
            .map((x) => x.trim())
            .filter(Boolean)
        : [];
    const fallbackClock =
      s.clockTime?.trim() ||
      (s.timeOfDay && /\d{1,2}\s*:\s*\d{2}/.test(s.timeOfDay)
        ? s.timeOfDay.match(/\d{1,2}\s*:\s*\d{2}/)?.[0]
        : "");
    const normalizedEntry = (s.entryTransition || "").trim();
    const normalizedCausal = (s.causalLink || "").trim();

    return {
      id: s.id || `sc-${Date.now()}-${idx}`,
      title: String(s.title || `مشهد ${idx + 1}`).trim(),
      locationName: String(s.locationName || "موقع غير محدد").trim(),
      timeOfDay: String(s.timeOfDay || fallbackClock || "ليل").trim(),
      ...(fallbackClock ? { clockTime: fallbackClock } : {}),
      ...(normalizedEntry ? { entryTransition: normalizedEntry } : {}),
      ...(cleanProps.length > 0
        ? { requiredProps: cleanProps }
        : idx === 0 && ctx?.expectedPropsFromBeat?.length
          ? { requiredProps: ctx.expectedPropsFromBeat.slice(0, 3) }
          : {}),
      ...(normalizedCausal ? { causalLink: normalizedCausal } : {}),
      charactersInScene: Array.isArray(s.charactersInScene)
        ? s.charactersInScene.map((c) => String(c || "").trim()).filter(Boolean)
        : [],
      conflict: String(s.conflict || "").trim(),
      outcomeShift: String(s.outcomeShift || "").trim(),
      ...(typeof s.panelBudget === "number" && s.panelBudget > 0
        ? { panelBudget: Math.round(s.panelBudget) }
        : {}),
    };
  });
}

export function validateChapterPlanAgainstArc(
  project: StudioProject,
  chapter: ChapterEntry,
  planOverride?: ChapterPlan,
): PlanCausalityReport {
  const plan = planOverride || chapter.plan;
  const ctx = resolveChapterArcContext(project, chapter);
  const issues: PlanCausalityIssue[] = [];
  const scenes = plan.scenes || [];

  if (scenes.length === 0) {
    return { isAligned: true, issues: [], missingBeatProps: [] };
  }

  const allSceneText = [
    plan.objective,
    plan.closingHook,
    ...scenes.map((s) =>
      [
        s.title,
        s.locationName,
        s.timeOfDay,
        s.clockTime,
        s.entryTransition,
        ...(s.requiredProps || []),
        s.causalLink,
        s.conflict,
        s.outcomeShift,
      ]
        .filter(Boolean)
        .join(" "),
    ),
  ].join(" ");

  // 1. Check beat-implied props against generated scenes
  const missingBeatProps: string[] = [];
  if (ctx.expectedPropsFromBeat.length > 0) {
    const beatSource = [ctx.chapterBeat?.plotBeat, ctx.chapterBeat?.transitionOut, plan.objective]
      .filter(Boolean)
      .join(" ");
    for (const cue of PROP_CUE_PATTERNS) {
      if (cue.re.test(beatSource) && !cue.aliases.test(allSceneText)) {
        missingBeatProps.push(cue.label);
      }
    }
  }
  if (missingBeatProps.length > 0) {
    issues.push({
      id: "plan-missing-beat-props",
      severity: "warning",
      category: "أغراض مفقودة من نبضة الفصل",
      message: `نبضة الفصل في المخطط العام تشير إلى (${missingBeatProps.join("، ")}) لكنها لم تظهر صراحة في «الأغراض المرئية الإلزامية» أو تفاصيل المشاهد.`,
    });
  }

  // 2. Check chronological clockTime + entry transitions per scene
  let prevLoc = "";
  let prevMins: number | null = null;
  const forbidsTimeJump =
    /قفز(?:ات|ة)?\s*زمني|فلاش\s*باك|لا\s*توجد\s*قفزات/i.test(
      `${ctx.avoids} ${ctx.scientificOrWorldRule}`,
    );

  scenes.forEach((sc, idx) => {
    const scNum = idx + 1;
    const hasClock = Boolean((sc.clockTime || "").trim() || /\d{1,2}\s*:\s*\d{2}/.test(sc.timeOfDay || ""));
    if (!hasClock) {
      issues.push({
        id: `plan-missing-clock-${sc.id}`,
        severity: "warning",
        sceneIndex: scNum,
        category: "غياب الساعة الزمنية",
        message: `المشهد ${scNum} («${sc.title}») بلا توقيت ساعي دقيق (مثل 23:54) يضبط تسلسل الأحداث.`,
      });
    } else {
      const curMins = parseClockTimeMinutes(sc.clockTime || sc.timeOfDay);
      if (curMins !== null && prevMins !== null) {
        // Handle midnight rollover cleanly: 23:54 (1434) -> 00:00 (0 or 1440)
        const adjustedCur = prevMins >= 18 * 60 && curMins < 6 * 60 ? curMins + 24 * 60 : curMins;
        if (adjustedCur < prevMins) {
          issues.push({
            id: `plan-clock-backwards-${sc.id}`,
            severity: forbidsTimeJump ? "error" : "warning",
            sceneIndex: scNum,
            category: "ارتداد زمني بين المشاهد",
            message: `توقيت المشهد ${scNum} (${sc.clockTime || sc.timeOfDay}) يرتد زمنيًا قبل المشهد السابق — راجع التسلسل الزمني.`,
          });
        }
        prevMins = adjustedCur >= 24 * 60 ? adjustedCur - 24 * 60 : adjustedCur;
      } else if (curMins !== null) {
        prevMins = curMins;
      }
    }

    const currLoc = (sc.locationName || "").trim();
    const needsArrival = idx === 0 ? ctx.expectsArrivalCue : Boolean(currLoc && currLoc !== prevLoc);
    if (needsArrival && !(sc.entryTransition || "").trim()) {
      issues.push({
        id: `plan-missing-entry-${sc.id}`,
        severity: "warning",
        sceneIndex: scNum,
        category: "غياب وسيلة الوصول/الانتقال",
        message: `المشهد ${scNum} («${sc.title}») لا يوضح كيف وصلت الشخصية أو انتقلت إلى «${currLoc || "الموقع"}» (سيارة، ركض، درج، بوابة...).`,
      });
    }
    prevLoc = currLoc;
  });

  // 3. Enforce Arc scientific/no-magic rule if specified
  const arcNoMagic = /لا\s*وجود\s*لأي\s*ظواهر\s*خارقة|دون\s*سحر|منع\s*الشركيات\s*والسحر|تخضع\s*لقوانين\s*الملاحظة\s*المادية/i.test(
    `${ctx.scientificOrWorldRule} ${ctx.avoids}`,
  );
  if (arcNoMagic) {
    const magicLeak = allSceneText.match(/سحر|شعوذة|بوابة\s*أبعاد|تنويم\s*مغناطيسي\s*سحري|شبح|لعنة\s*خارقة/i);
    if (magicLeak) {
      issues.push({
        id: "plan-arc-rule-magic",
        severity: "error",
        category: "مخالفة قاعدة القوس",
        message: `وردت عبارة «${magicLeak[0]}» في مشاهد الخطة بينما قاعدة القوس تفرض عالمًا واقعيًا بلا ظواهر خارقة أو سحر.`,
      });
    }
  }

  return {
    isAligned: issues.every((i) => i.severity !== "error"),
    issues,
    missingBeatProps,
  };
}
