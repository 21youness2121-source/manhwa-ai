import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  ImagePlus,
  Loader2,
  Lock,
  PenTool,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildCharactersLlmContext,
  buildEnvironmentsLlmContext,
  buildOutfitsLlmContext,
} from "../lib/bibleContext";
import {
  buildBibleSyncRunLog,
  countUnsyncedScriptEntities,
  extractBibleLocallyFromProject,
  inferEntityType,
  mergeExtractedBible,
  syncProjectBible,
} from "../lib/bibleExtractor";
import {
  exportChapterToFountain,
  MANHWA_SCRIPT_TEMPLATE,
  parseComicScript,
  scriptPanelsToStoryboard,
} from "../lib/comicScriptEngine";
import {
  autoBindPanelsToChapterBible,
  compileCharacterSheetPrompt,
  compileCoverPrompt,
  compileEnvironmentSheetPrompt,
  resolveActiveOutfitForChapter,
  resolveEnvironmentAngleForPanel,
  resolveImageAdapter,
} from "../lib/chapterAutoBinder";
import { isEligibleForRag, retrieveApprovedContext, retrieveApprovedVisualContext } from "../lib/knowledgeRag";
import { resolveGuardrails } from "../lib/contentGuardrails";
import { resolveTurnaroundAngleLabel } from "../lib/motionLibrary";
import { patchProjectEntity } from "../lib/storeSync";
import {
  buildConsistencyFingerprintInput,
  buildModelSwitchPack,
  buildPanelSvg,
  CHAPTER_SIZE_PRESETS,
  compilePanelPrompt,
  computeLineDiff,
  prioritizePanelCharacters,
  resolveChapterSize,
  runLocalContinuityAudit,
  sha256Hex,
  triggerFileDownload,
} from "../lib/promptCompiler";
import type {
  ChapterEntry,
  ChapterRevision,
  ContinuityIssue,
  DialogueBubble,
  EnvironmentEntry,
  MangaEffectKind,
  ModelRun,
  StoryboardPanel,
  StudioProject,
} from "../types/studio";
import { ComicalPanelOverlay } from "./ComicalPanelOverlay";
import { MangaEffectsLayer, PanelInkPad } from "./MangaEffectsLayer";
import { SafeImage } from "./SafeImage";

interface WorkspaceViewProps {
  project: StudioProject;
  uiMode?: "quick" | "advanced";
  onChangeUiMode?: (mode: "quick" | "advanced") => void;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onAddRun: (run: ModelRun) => void;
  onOpenProviders: () => void;
  onOpenAutomation?: () => void;
  onOpenReader?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type StageTab = "plan" | "draft" | "storyboard";
type AdapterTab = "text" | "comfy" | "openai";

const CHAPTER_STATUS_AR: Record<ChapterEntry["status"], string> = {
  planning: "مرحلة التخطيط",
  drafting: "مسودة قيد الكتابة",
  review: "بانتظار المراجعة",
  canon: "معتمد (Canon)",
};

const BUBBLE_LABEL: Record<DialogueBubble["kind"], string> = {
  speech: "حوار",
  thought: "فكرة",
  narration: "سرد",
  sfx: "مؤثر صوتي",
};

export function WorkspaceView({
  project,
  uiMode = "quick",
  onChangeUiMode,
  onUpdateProject,
  onAddRun,
  onOpenProviders,
  onOpenAutomation,
  onOpenReader,
  onNotify,
}: WorkspaceViewProps) {
  const isQuickMode = uiMode === "quick";
  const [selectedChapterId, setSelectedChapterId] = useState(
    project.chapters[0]?.id || "",
  );
  const [stageTab, setStageTab] = useState<StageTab>("plan");
  const [showCastAndEnvsDrawer, setShowCastAndEnvsDrawer] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [generatingPortraitCharId, setGeneratingPortraitCharId] = useState<string | null>(null);
  const [generatingEnvRefId, setGeneratingEnvRefId] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<{ current: number; total: number } | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const clientAbortRef = useRef<AbortController | null>(null);
  const activeProviderId = project.selectedTextProviderId || "gemini-server";
  const activeTextModel = project.selectedTextModel || "gemini-helium";
  const activeImageProviderId = project.selectedImageProviderId || "gemini-image";
  const activeImageModel = project.selectedImageModel || "";
  const [showDiff, setShowDiff] = useState(false);
  const [diffBaseId, setDiffBaseId] = useState<string>("");
  const [selectedPanelId, setSelectedPanelId] = useState<string>("");
  const [adapterTab, setAdapterTab] = useState<AdapterTab>("text");
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [targetPanelCount, setTargetPanelCount] = useState(13);
  const [appendPanelsMode, setAppendPanelsMode] = useState(false);
  const [newBubbleText, setNewBubbleText] = useState("");
  const [newBubbleSpeaker, setNewBubbleSpeaker] = useState("");
  const [newBubbleKind, setNewBubbleKind] =
    useState<DialogueBubble["kind"]>("speech");
  const [newSceneTitle, setNewSceneTitle] = useState("");
  const [newSceneLocation, setNewSceneLocation] = useState("");
  const [newSceneConflict, setNewSceneConflict] = useState("");
  const [showScriptPreview, setShowScriptPreview] = useState(false);
  const [inkMode, setInkMode] = useState(false);
  const [inkColor, setInkColor] = useState("#0b0f19");
  const [lockHash, setLockHash] = useState("");
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    bubbleId: string;
    mode: "move" | "tail";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const chapter =
    project.chapters.find((c) => c.id === selectedChapterId) ||
    project.chapters[0];

  const activeRevision = chapter?.revisions.find(
    (r) => r.id === chapter.activeRevisionId,
  );

  const selectedPanel =
    chapter?.panels.find((p) => p.id === selectedPanelId) ||
    chapter?.panels[0] ||
    null;

  const localIssues = useMemo(() => {
    if (!chapter) return [];
    const text = activeRevision?.text || chapter.plan.objective || "";
    return runLocalContinuityAudit(project, chapter, text);
  }, [project, chapter, activeRevision]);

  const allIssues = useMemo(() => {
    if (!chapter) return [];
    const aiIssues = chapter.continuityIssues.filter((i) => i.source === "ai");
    return [...localIssues, ...aiIssues];
  }, [localIssues, chapter]);

  const affectedDownstream = useMemo(() => {
    if (!chapter || !chapter.editedAfterCanon) return [];
    return project.chapters.filter((c) => c.number > chapter.number);
  }, [chapter, project.chapters]);

  const compiledPrompt = useMemo(() => {
    if (!selectedPanel) return null;
    return compilePanelPrompt(project, selectedPanel, chapter);
  }, [project, selectedPanel, chapter]);

  useEffect(() => {
    if (!selectedPanel) {
      setLockHash("");
      return;
    }
    let active = true;
    void sha256Hex(buildConsistencyFingerprintInput(project, selectedPanel)).then((h) => {
      if (active) setLockHash(h.slice(0, 16));
    });
    return () => {
      active = false;
    };
  }, [project, selectedPanel]);

  const diffTokens = useMemo(() => {
    if (!chapter || !activeRevision || !showDiff) return [];
    const baseRev =
      chapter.revisions.find((r) => r.id === diffBaseId) ||
      chapter.revisions.find((r) => r.id !== activeRevision.id);
    if (!baseRev) return [];
    return computeLineDiff(baseRev.text, activeRevision.text);
  }, [chapter, activeRevision, showDiff, diffBaseId]);

  const parsedScript = useMemo(() => {
    return parseComicScript(activeRevision?.text || "");
  }, [activeRevision?.text]);

  const unsyncedBible = useMemo(
    () => countUnsyncedScriptEntities(project),
    [project],
  );

  const chapterCharacters = useMemo(() => {
    if (!chapter) return project.characters;
    const boundSet = new Set<string>();
    for (const pan of chapter.panels) {
      for (const cid of pan.characterIds) boundSet.add(cid);
    }
    for (const sc of chapter.plan.scenes) {
      for (const name of sc.charactersInScene) {
        const match = project.characters.find(
          (c) =>
            c.canonicalName.trim() === name.trim() ||
            c.aliases.some((a) => a.trim() === name.trim()),
        );
        if (match) boundSet.add(match.id);
      }
    }
    const list =
      boundSet.size > 0
        ? project.characters.filter((c) => boundSet.has(c.id))
        : project.characters;
    return list;
  }, [chapter, project.characters]);

  const chapterEnvironments = useMemo(() => {
    if (!chapter) return project.environments;
    const boundSet = new Set<string>();
    for (const pan of chapter.panels) {
      if (pan.environmentId) boundSet.add(pan.environmentId);
    }
    for (const sc of chapter.plan.scenes) {
      if (!sc.locationName) continue;
      const match = project.environments.find(
        (e) =>
          e.name.trim() === sc.locationName.trim() ||
          e.name.includes(sc.locationName.trim()) ||
          sc.locationName.includes(e.name.trim()),
      );
      if (match) boundSet.add(match.id);
    }
    return boundSet.size > 0
      ? project.environments.filter((e) => boundSet.has(e.id))
      : project.environments;
  }, [chapter, project.environments]);

  if (!chapter) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-muted">
        لا توجد فصول في هذا المشروع بعد.
      </div>
    );
  }

  const updateChapter = (updater: (ch: ChapterEntry) => ChapterEntry) => {
    onUpdateProject((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) => (c.id === chapter.id ? updater(c) : c)),
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
  };

  const handleAddChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterTitle.trim()) return;
    const nextNum =
      project.chapters.length > 0
        ? Math.max(...project.chapters.map((c) => c.number)) + 1
        : 1;
    const newCh: ChapterEntry = {
      id: `ch-${Date.now()}`,
      number: nextNum,
      title: newChapterTitle.trim(),
      arcName: "القوس الأول",
      standardSize: "webtoon-long-800x1600",
      status: "planning",
      editedAfterCanon: false,
      plan: {
        version: 1,
        objective: "",
        arcFunction: "تصاعد درامي",
        closingHook: "",
        allowedReveals: [],
        continuityRequirements: [],
        scenes: [],
        approvalStatus: "pending",
        updatedAt: new Date().toISOString(),
      },
      revisions: [],
      activeRevisionId: null,
      panels: [],
      latestSnapshot: null,
      continuityIssues: [],
    };
    onUpdateProject((prev) => ({
      ...prev,
      chapters: [...prev.chapters, newCh],
    }));
    setSelectedChapterId(newCh.id);
    setStageTab("plan");
    setNewChapterTitle("");
    onNotify(`أُنشئ الفصل ${nextNum}: ${newCh.title}.`);
  };

  const prevChapter = project.chapters.find(
    (c) => c.number === chapter.number - 1,
  );
  const prevRecap =
    prevChapter?.revisions.find((r) => r.id === prevChapter.activeRevisionId)
      ?.recapAfter || "هذا أول فصل في القصة.";

  const handleCancelActiveRun = async () => {
    const rid = activeRunId;
    clientAbortRef.current?.abort();
    if (rid) {
      try {
        await fetch(`/api/runs/${encodeURIComponent(rid)}/cancel`, { method: "POST" });
      } catch {
        // ignore cancel ping failure
      }
      onAddRun({
        id: rid,
        stage: "إلغاء مهمة",
        chapterLabel: `الفصل ${chapter.number}`,
        provider: activeProviderId,
        model: "-",
        promptVersion: "-",
        snapshotId: null,
        branchLabel: "cancelled",
        status: "cancelled",
        durationMs: 0,
        costDisplay: "-",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: "أُلغيت المهمة بناءً على طلب الكاتب دون تغيير Canon.",
      });
    }
    setBusyAction(null);
    setActiveRunId(null);
    onNotify("تم إلغاء المهمة الجارية — لم يُعدّل أي فصل معتمد.");
  };

  const handleGeneratePlan = async () => {
    const runId = `run-${Date.now()}`;
    const abort = new AbortController();
    clientAbortRef.current = abort;
    setActiveRunId(runId);
    setBusyAction("plan");
    const started = Date.now();
    const ragSnippets = retrieveApprovedContext(
      project.knowledgeLibrary,
      `${project.discovery.primaryGenre} ${project.discovery.tone} ${chapter.title} ${chapter.plan.objective} ${project.discovery.worldTwist} cold open pacing cliffhanger`,
      6,
      "text",
    );
    try {
      const res = await fetch("/api/studio/generate-chapter-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          providerId: activeProviderId,
          modelOverride: activeTextModel,
          runId,
          ragSnippets,
          guardrails: resolveGuardrails(project),
          projectTitle: project.title,
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
          goalHint: chapter.plan.objective,
          prevRecap,
          canonFacts: project.worldFacts.filter(
            (f) => f.status === "locked" || f.status === "approved",
          ),
          characters: buildCharactersLlmContext(project, chapter.number, "plan"),
          outfits: buildOutfitsLlmContext(project, chapter.number),
          environments: buildEnvironmentsLlmContext(project),
          avoids: project.discovery.avoids,
          targetPanelCount,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "فشل توليد خطة الفصل.", true);
        return;
      }
      const d = json.data;
      const nextPlan = {
        version: chapter.plan.version + 1,
        objective: d.objective || chapter.plan.objective,
        arcFunction: d.arcFunction || chapter.plan.arcFunction,
        closingHook: d.closingHook || chapter.plan.closingHook,
        allowedReveals: Array.isArray(d.allowedReveals)
          ? d.allowedReveals
          : [],
        continuityRequirements: Array.isArray(d.continuityRequirements)
          ? d.continuityRequirements
          : [],
        scenes: Array.isArray(d.scenes)
          ? d.scenes.map(
              (
                s: {
                  title: string;
                  locationName: string;
                  timeOfDay: string;
                  charactersInScene: string[];
                  conflict: string;
                  outcomeShift: string;
                  panelBudget?: number;
                },
                idx: number,
              ) => ({
                id: `sc-${Date.now()}-${idx}`,
                ...s,
              }),
            )
          : [],
        approvalStatus: "pending" as const,
        updatedAt: new Date().toISOString(),
      };
      onUpdateProject((prev) => {
        const withPlan: StudioProject = {
          ...prev,
          chapters: prev.chapters.map((c) =>
            c.id === chapter.id ? { ...c, plan: nextPlan } : c,
          ),
          updatedAt: new Date().toISOString().slice(0, 10),
        };
        const localExtracted = extractBibleLocallyFromProject(withPlan, chapter.id);
        return mergeExtractedBible(withPlan, localExtracted, chapter.number).project;
      });
      onAddRun({
        id: runId,
        stage: "تخطيط فصل",
        chapterLabel: `الفصل ${chapter.number}: ${chapter.title}`,
        provider: json.provider || activeProviderId,
        model: json.model || "-",
        promptVersion: json.promptVersion || "chapter-plan-v2.0",
        snapshotId: prevChapter?.latestSnapshot?.id || null,
        branchLabel: "draft",
        status: "completed",
        durationMs: json.durationMs || Date.now() - started,
        costDisplay: json.costDisplay || "غير متاحة من المزود",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: "خطة جديدة بانتظار اعتماد الكاتب.",
        ragCitations: ragSnippets.map((r) => r.title),
      });
      onNotify("تم توليد خطة الفصل ومزامنة الشخصيات والمواقع الجديدة في الموسوعة.");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setBusyAction(null);
      setActiveRunId(null);
    }
  };

  const handleDraftChapter = async () => {
    if (chapter.plan.approvalStatus !== "approved") {
      onNotify("بوابة الجودة: اعتمد خطة الفصل أولًا قبل صياغة المسودة.", true);
      return;
    }
    const runId = `run-${Date.now()}`;
    const abort = new AbortController();
    clientAbortRef.current = abort;
    setActiveRunId(runId);
    setBusyAction("draft");
    const started = Date.now();
    const ragSnippets = retrieveApprovedContext(
      project.knowledgeLibrary,
      `${project.discovery.primaryGenre} ${project.discovery.tone} ${chapter.title} ${chapter.plan.objective} ${chapter.plan.scenes.map((s) => s.title).join(" ")} dialogue monologue voice subtext`,
      6,
      "text",
    );
    try {
      const res = await fetch("/api/studio/draft-chapter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          providerId: activeProviderId,
          modelOverride: activeTextModel,
          runId,
          ragSnippets,
          guardrails: resolveGuardrails(project),
          projectTitle: project.title,
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
          tone: project.discovery.tone,
          plan: chapter.plan,
          planApproved: chapter.plan.approvalStatus === "approved",
          prevRecap,
          canonFacts: project.worldFacts.filter(
            (f) => f.status === "locked" || f.status === "approved",
          ),
          characters: buildCharactersLlmContext(project, chapter.number, "draft"),
          outfits: buildOutfitsLlmContext(project, chapter.number),
          environments: buildEnvironmentsLlmContext(project),
          avoids: project.discovery.avoids,
          targetPanelCount,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "تعذّر توليد المسودة.", true);
        return;
      }
      const revNumber =
        chapter.revisions.length > 0
          ? Math.max(...chapter.revisions.map((r) => r.revisionNumber)) + 1
          : 1;
      const newRev: ChapterRevision = {
        id: `rev-${Date.now()}`,
        revisionNumber: revNumber,
        text: json.data.draftText || "",
        recapAfter: json.data.recapAfterChapter || "",
        createdAt: new Date().toISOString(),
        sourceLabel: `مسودة (${json.provider || activeProviderId} · ${json.model || "-"})`,
        providerRunId: runId,
        approvalStatus: "pending",
        ragCitations: ragSnippets.map((r) => ({
          workId: r.workId,
          title: r.title,
          licenseName: r.licenseName,
        })),
        note:
          Array.isArray(json.data.selfCheckNotes) &&
          json.data.selfCheckNotes.length > 0
            ? json.data.selfCheckNotes.join(" · ")
            : "مسودة مولدة من خطة الفصل المعتمدة.",
      };
      const updatedChapterObj: ChapterEntry = {
        ...chapter,
        status: chapter.status === "canon" ? "canon" : "review",
        editedAfterCanon: chapter.status === "canon" ? true : chapter.editedAfterCanon,
        revisions: [...chapter.revisions, newRev],
        activeRevisionId: newRev.id,
      };
      updateChapter(() => updatedChapterObj);
      void patchProjectEntity({
        projectId: project.id,
        kind: "chapter",
        chapterId: chapter.id,
        patch: {
          status: updatedChapterObj.status,
          editedAfterCanon: updatedChapterObj.editedAfterCanon,
          revisions: updatedChapterObj.revisions,
          activeRevisionId: updatedChapterObj.activeRevisionId,
        },
        keepalive: true,
      });
      onAddRun({
        id: runId,
        stage: "صياغة فصل",
        chapterLabel: `الفصل ${chapter.number} — النسخة ${revNumber}`,
        provider: json.provider || activeProviderId,
        model: json.model || "-",
        promptVersion: json.promptVersion || "chapter-draft-v2.0",
        snapshotId: prevChapter?.latestSnapshot?.id || null,
        branchLabel: "draft",
        status: "completed",
        durationMs: json.durationMs || Date.now() - started,
        costDisplay: json.costDisplay || "غير متاحة من المزود",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: "لم تُستبدل النسخ المعتمدة السابقة.",
        ragCitations: ragSnippets.map((r) => r.title),
      });
      setStageTab("draft");

      // Automatically extract new characters, outfits, environments & facts into the Bible
      const syncRunId = `run-bible-${Date.now()}`;
      const projectWithNewDraft: StudioProject = {
        ...project,
        chapters: project.chapters.map((c) =>
          c.id === chapter.id ? updatedChapterObj : c,
        ),
      };
      try {
        const synced = await syncProjectBible({
          project: projectWithNewDraft,
          targetChapter: updatedChapterObj,
          mode: "ai",
          runId: syncRunId,
          signal: abort.signal,
        });
        let syncStats = {
          addedCharacters: 0,
          updatedCharacters: 0,
          addedOutfits: 0,
          addedEnvironments: 0,
          addedMotionRules: 0,
          addedFacts: 0,
        };
        onUpdateProject((prev) => {
          const merged = mergeExtractedBible(prev, synced.payload, chapter.number);
          syncStats = merged.stats;
          return merged.project;
        });
        if (synced.source === "ai") {
          onAddRun(
            buildBibleSyncRunLog({
              runId: syncRunId,
              projectTitle: project.title,
              chapterLabel: `الفصل ${chapter.number}`,
              provider: synced.provider,
              model: synced.model,
              durationMs: synced.durationMs,
              stats: syncStats,
            }),
          );
        }
        const addedTotal =
          syncStats.addedCharacters +
          syncStats.addedOutfits +
          syncStats.addedEnvironments +
          syncStats.addedMotionRules +
          syncStats.addedFacts;
        onNotify(
          addedTotal > 0
            ? `أُنشئت المسودة ${revNumber} وأُضيف للموسوعة تلقائيًا: ${syncStats.addedCharacters} شخصيات، ${syncStats.addedEnvironments} مواقع، ${syncStats.addedMotionRules} قواعد كاميرا.`
            : `أُنشئت المسودة رقم ${revNumber} دون استبدال النسخ السابقة.`,
        );
      } catch {
        onNotify(`أُنشئت المسودة رقم ${revNumber} دون استبدال النسخ السابقة.`);
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setBusyAction(null);
      setActiveRunId(null);
    }
  };

  const handleSyncBibleFromChapter = async (mode: "ai" | "local" = "ai") => {
    const syncRunId = `run-bible-${Date.now()}`;
    const abort = new AbortController();
    clientAbortRef.current = abort;
    if (mode === "ai") {
      setActiveRunId(syncRunId);
      setBusyAction("bible-sync");
    }
    try {
      const synced = await syncProjectBible({
        project,
        targetChapter: chapter,
        mode,
        runId: syncRunId,
        signal: abort.signal,
      });
      let syncStats = {
        addedCharacters: 0,
        updatedCharacters: 0,
        addedOutfits: 0,
        addedEnvironments: 0,
        addedMotionRules: 0,
        addedFacts: 0,
      };
      onUpdateProject((prev) => {
        const merged = mergeExtractedBible(prev, synced.payload, chapter.number);
        syncStats = merged.stats;
        return merged.project;
      });
      if (synced.source === "ai") {
        onAddRun(
          buildBibleSyncRunLog({
            runId: syncRunId,
            projectTitle: project.title,
            chapterLabel: `الفصل ${chapter.number}`,
            provider: synced.provider,
            model: synced.model,
            durationMs: synced.durationMs,
            stats: syncStats,
          }),
        );
      }
      const totalAdded =
        syncStats.addedCharacters +
        syncStats.addedOutfits +
        syncStats.addedEnvironments +
        syncStats.addedMotionRules +
        syncStats.addedFacts;
      if (totalAdded > 0 || syncStats.updatedCharacters > 0) {
        onNotify(
          `تحدّثت الموسوعة: +${syncStats.addedCharacters} شخصيات، +${syncStats.addedOutfits} أزياء، +${syncStats.addedEnvironments} مواقع، +${syncStats.addedMotionRules} قواعد كاميرا، +${syncStats.addedFacts} حقائق.`,
        );
      } else {
        onNotify(
          synced.errorMessage || "الموسوعة محدثة بالفعل — لم تظهر عناصر جديدة غير مسجلة في هذا الفصل.",
        );
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      onNotify("تعذّر تحديث الموسوعة من الفصل.", true);
    } finally {
      if (mode === "ai") {
        setBusyAction(null);
        setActiveRunId(null);
      }
    }
  };

  const handleAiAudit = async () => {
    const text = activeRevision?.text || "";
    if (!text.trim()) {
      onNotify("اكتب أو ولّد مسودة أولًا قبل التدقيق.", true);
      return;
    }
    const runId = `run-${Date.now()}`;
    const abort = new AbortController();
    clientAbortRef.current = abort;
    setActiveRunId(runId);
    setBusyAction("audit");
    const started = Date.now();
    try {
      const res = await fetch("/api/studio/audit-continuity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          providerId: activeProviderId,
          modelOverride: activeTextModel,
          runId,
          guardrails: resolveGuardrails(project),
          chapterNumber: chapter.number,
          textToAudit: text,
          canonFacts: project.worldFacts,
          characters: project.characters.map((c) => ({
            name: c.canonicalName,
            injuries: c.currentInjuries,
            knowledge: c.knowledgeMatrix,
          })),
          outfits: project.outfits.map((o) => ({
            label: o.label,
            validFrom: o.validFromChapter,
            validTo: o.validToChapter,
          })),
          avoids: project.discovery.avoids,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "تعذّر تشغيل تدقيق الاستمرارية.", true);
        return;
      }
      const mapped: ContinuityIssue[] = Array.isArray(json.data.issues)
        ? json.data.issues.map(
            (
              i: {
                severity: string;
                category: string;
                excerpt: string;
                explanation: string;
                suggestion: string;
              },
              idx: number,
            ) => ({
              id: `ai-issue-${Date.now()}-${idx}`,
              severity:
                i.severity === "error" || i.severity === "warning"
                  ? i.severity
                  : "note",
              category: i.category,
              excerpt: i.excerpt,
              explanation: i.explanation,
              suggestion: i.suggestion,
              source: "ai" as const,
            }),
          )
        : [];
      updateChapter((ch) => ({ ...ch, continuityIssues: mapped }));
      onAddRun({
        id: `run-${Date.now()}`,
        stage: "تدقيق استمرارية",
        chapterLabel: `الفصل ${chapter.number}`,
        provider: json.provider || "gemini-server",
        model: json.model || "gemini-helium",
        promptVersion: json.promptVersion || "continuity-audit-v1.0",
        snapshotId: chapter.latestSnapshot?.id || null,
        branchLabel: "audit",
        status: "completed",
        durationMs: json.durationMs || Date.now() - started,
        costDisplay: "غير متاحة من المزود",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: json.data.summary || `رُصدت ${mapped.length} ملاحظة.`,
      });
      onNotify(
        mapped.length === 0
          ? "اكتمل التدقيق: لا توجد تعارضات مع الحقائق المقفلة."
          : `اكتمل التدقيق: رُصدت ${mapped.length} ملاحظة للمراجعة.`,
      );
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setBusyAction(null);
      setActiveRunId(null);
    }
  };

  const handleGenerateStoryboard = async () => {
    const text = activeRevision?.text || "";
    if (!text.trim()) {
      onNotify("تحتاج إلى مسودة فصل قبل تحويلها إلى لوحات Storyboard.", true);
      return;
    }
    const runId = `run-${Date.now()}`;
    const abort = new AbortController();
    clientAbortRef.current = abort;
    setActiveRunId(runId);
    setBusyAction("storyboard");
    const started = Date.now();
    try {
      const res = await fetch("/api/studio/generate-storyboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          providerId: activeProviderId,
          modelOverride: activeTextModel,
          runId,
          chapterNumber: chapter.number,
          chapterPlan: chapter.plan,
          draftText: text,
          characters: buildCharactersLlmContext(project, chapter.number, "storyboard"),
          outfits: buildOutfitsLlmContext(project, chapter.number),
          environments: buildEnvironmentsLlmContext(project),
          motionRules: project.motionRules,
          styleProfile: project.styleProfile,
          targetPanelCount,
          ragSnippets: retrieveApprovedContext(
            project.knowledgeLibrary,
            `${project.discovery.primaryGenre} ${project.discovery.tone} ${chapter.title} ${text.slice(0, 400)} camera framing lighting lineart cel shading expression pacing`,
            8,
          ),
          guardrails: resolveGuardrails(project),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "فشل توليد اللوحات.", true);
        return;
      }
      const rawPanels: StoryboardPanel[] = Array.isArray(json.data.panels)
        ? json.data.panels.slice(0, targetPanelCount).map(
            (
              p: {
                sceneIndex: number;
                shotType: string;
                cameraAngle: string;
                blockingAxis: string;
                action: string;
                priorState: string;
                resultingState: string;
                lighting: string;
                colorMood: string;
                environmentId: string;
                characterIds: string[];
                outfitId?: string;
                outfitNotes: string;
                exclusions: string;
                englishVisualPrompt: string;
                environmentAngle?: StoryboardPanel["environmentAngle"];
                poseDirective?: string;
                handAndPropAction?: string;
                backgroundExtras?: StoryboardPanel["backgroundExtras"];
                outfitWearCondition?: StoryboardPanel["outfitWearCondition"];
                scientificPrinciple?: string;
                bubbles: { kind: string; speaker: string; text: string }[];
              },
              idx: number,
            ) => ({
              id: `pan-${Date.now()}-${idx}`,
              sceneIndex: p.sceneIndex || 1,
              orderIndex: (appendPanelsMode ? chapter.panels.length : 0) + idx + 1,
              shotType: p.shotType,
              cameraAngle: p.cameraAngle,
              blockingAxis: p.blockingAxis,
              action: p.action,
              priorState: p.priorState,
              resultingState: p.resultingState,
              lighting: p.lighting,
              colorMood: p.colorMood,
              environmentId: p.environmentId || project.environments[0]?.id || "",
              characterIds: Array.isArray(p.characterIds) ? p.characterIds : [],
              outfitId: p.outfitId || undefined,
              outfitNotes: p.outfitNotes || "",
              exclusions: p.exclusions || "",
              englishVisualPrompt: p.englishVisualPrompt || "",
              environmentAngle: p.environmentAngle || "auto",
              poseDirective: p.poseDirective || undefined,
              handAndPropAction: p.handAndPropAction || undefined,
              backgroundExtras: p.backgroundExtras || undefined,
              outfitWearCondition: p.outfitWearCondition || undefined,
              scientificPrinciple: p.scientificPrinciple || undefined,
              imageUrl: null,
              panelFormat: "vertical" as const,
              gutterAfter: "normal" as const,
              seed: Math.floor(Math.random() * 900000) + 100000,
              modelUsed: "بانتظار الرسم / الرفع اليدوي",
              workflowVersion: "wf-storyboard-v1.4",
              approvalStatus: "pending" as const,
              bubbles: Array.isArray(p.bubbles)
                ? p.bubbles.map((b, bi) => ({
                    id: `bub-${Date.now()}-${idx}-${bi}`,
                    kind:
                      b.kind === "thought" ||
                      b.kind === "narration" ||
                      b.kind === "sfx"
                        ? b.kind
                        : "speech",
                    speaker: b.speaker || "",
                    text: b.text || "",
                    xPercent: 8 + (bi % 2) * 38,
                    yPercent: 10 + bi * 22,
                    widthPercent: 44,
                  }))
                : [],
            }),
          )
        : [];
      const newPanels = rawPanels;
      let boundSummary = { boundCharactersCount: 0, boundOutfitsCount: 0 };
      onUpdateProject((prev) => {
        const withPanels: StudioProject = {
          ...prev,
          chapters: prev.chapters.map((c) =>
            c.id === chapter.id
              ? {
                  ...c,
                  panels: appendPanelsMode ? [...c.panels, ...newPanels] : newPanels,
                }
              : c,
          ),
        };
        const localExtracted = extractBibleLocallyFromProject(withPanels, chapter.id);
        const mergedProj = mergeExtractedBible(withPanels, localExtracted, chapter.number).project;
        const targetCh = mergedProj.chapters.find((c) => c.id === chapter.id) || chapter;
        const bound = autoBindPanelsToChapterBible(
          mergedProj,
          chapter.number,
          targetCh.plan,
          targetCh.panels,
        );
        boundSummary = {
          boundCharactersCount: bound.boundCharactersCount,
          boundOutfitsCount: bound.boundOutfitsCount,
        };
        return {
          ...mergedProj,
          chapters: mergedProj.chapters.map((c) =>
            c.id === chapter.id ? { ...c, panels: bound.panels } : c,
          ),
        };
      });
      if (newPanels[0]) setSelectedPanelId(newPanels[0].id);
      setStageTab("storyboard");
      onAddRun({
        id: `run-${Date.now()}`,
        stage: "توليد Storyboard",
        chapterLabel: `الفصل ${chapter.number}`,
        provider: json.provider || "gemini-server",
        model: json.model || "gemini-helium",
        promptVersion: json.promptVersion || "storyboard-v1.4",
        snapshotId: chapter.latestSnapshot?.id || null,
        branchLabel: "storyboard",
        status: "completed",
        durationMs: json.durationMs || Date.now() - started,
        costDisplay: "غير متاحة من المزود",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: `أُضيفت ${newPanels.length} لوحات مع ربط الشخصيات وأزياء الفصل ومراجعها تلقائيًا.`,
      });
      onNotify(
        `أُنشئت مواصفات ${newPanels.length} لوحة (الحوار والكاميرا) للفصل ${chapter.number} — اضغط «رسم كل اللوحات المعلقة» لرسم الصور.`,
      );
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setBusyAction(null);
      setActiveRunId(null);
    }
  };

  const handleAutoBindChapterPanels = () => {
    if (chapter.panels.length === 0) {
      onNotify("لا توجد لوحات في هذا الفصل لربطها بعد.", true);
      return;
    }
    const result = autoBindPanelsToChapterBible(
      project,
      chapter.number,
      chapter.plan,
      chapter.panels,
    );
    updateChapter((ch) => ({ ...ch, panels: result.panels }));
    onNotify(
      `تم تحديث ربط الفصل ${chapter.number}: تثبيت شخصيات وأزياء الفصل ومراجعه على ${result.panels.length} لوحات.`,
    );
  };

  const handleTrimPanelsToTarget = () => {
    if (chapter.panels.length <= targetPanelCount) return;
    const cleaned = chapter.panels.filter(
      (p, i) => !(i === 0 && !p.imageUrl && /^لوحة\s*\d+$/.test((p.action || "").trim())),
    );
    const baseList = cleaned.length >= targetPanelCount ? cleaned : chapter.panels;
    const trimmed = baseList.slice(0, targetPanelCount).map((p, idx) => ({
      ...p,
      orderIndex: idx + 1,
    }));
    updateChapter((ch) => ({ ...ch, panels: trimmed }));
    if (trimmed[0]) setSelectedPanelId(trimmed[0].id);
    onNotify(`تم تقليص لوحات الفصل ${chapter.number} إلى ${trimmed.length} لوحة بنجاح.`);
  };

  const handleGenerateCharacterPortrait = async (charId: string): Promise<boolean> => {
    const targetChar = project.characters.find((c) => c.id === charId);
    if (!targetChar) return false;
    setGeneratingPortraitCharId(charId);
    try {
      const sheet = compileCharacterSheetPrompt(
        project,
        targetChar,
        chapter.number,
      );
      const res = await fetch("/api/providers/image-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adapter:
            activeImageProviderId === "gemini-image"
              ? "gemini-image"
              : activeImageProviderId === "cloudflare-ai"
                ? "cloudflare-ai"
                : activeImageProviderId === "pollinations-free"
                  ? "pollinations-free"
                  : activeImageProviderId === "custom-image" || adapterTab === "openai"
                    ? "openai-compatible"
                    : "comfyui",
          modelOverride: activeImageModel || undefined,
          prompt: sheet.prompt,
          compactPrompt: sheet.compactPrompt,
          negativePrompt: sheet.negativePrompt,
          size: sheet.size,
          aspectRatio: sheet.aspectRatio,
          strictReferenceLock: false,
          guardrails: resolveGuardrails(project),
          persistTarget: {
            projectId: project.id,
            kind: "character-portrait",
            entityId: charId,
            preserveApproved: true,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "مزود الصور غير مهيأ لتوليد ورقة الشخصية المرجعية.", true);
        return false;
      }
      onUpdateProject((prev) => ({
        ...prev,
        characters: prev.characters.map((c) =>
          c.id === charId
            ? {
                ...c,
                portraitUrl: String(json.imageUrl),
                sheetLayout: sheet.layout,
                referenceApproved: true,
              }
            : c,
        ),
        updatedAt: new Date().toISOString().slice(0, 10),
      }));
      onNotify(
        sheet.layout === "portrait"
          ? `تم توليد واعتماد البورتريه المرجعي لـ «${targetChar.canonicalName}».`
          : `تم توليد واعتماد ورقة زوايا متعددة في صورة واحدة لـ «${targetChar.canonicalName}» بأسلوب المشروع.`,
      );
      return true;
    } catch {
      onNotify("تعذّر الاتصال بمزود الصور.", true);
      return false;
    } finally {
      setGeneratingPortraitCharId(null);
    }
  };

  const handleGenerateAllMissingPortraits = async () => {
    const missing = chapterCharacters.filter((c) => !c.portraitUrl);
    if (missing.length === 0) {
      onNotify("كل شخصيات هذا الفصل تملك صورًا مرجعية بالفعل.");
      return;
    }
    setBusyAction("portraits-batch");
    let generated = 0;
    try {
      for (const ch of missing) {
        const ok = await handleGenerateCharacterPortrait(ch.id);
        if (!ok) break;
        generated += 1;
      }
      if (generated > 0) {
        onNotify(`تم تجهيز واعتماد ${generated} ورقة مرجعية لشخصيات الفصل.`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateEnvRef = async (envId: string): Promise<boolean> => {
    const targetEnv = project.environments.find((e) => e.id === envId);
    if (!targetEnv) return false;
    setGeneratingEnvRefId(envId);
    try {
      const sheet = compileEnvironmentSheetPrompt(project, targetEnv);
      const res = await fetch("/api/providers/image-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adapter:
            activeImageProviderId === "gemini-image"
              ? "gemini-image"
              : activeImageProviderId === "cloudflare-ai"
                ? "cloudflare-ai"
                : activeImageProviderId === "pollinations-free"
                  ? "pollinations-free"
                  : activeImageProviderId === "custom-image" || adapterTab === "openai"
                    ? "openai-compatible"
                    : "comfyui",
          modelOverride: activeImageModel || undefined,
          prompt: sheet.prompt,
          negativePrompt: sheet.negativePrompt,
          size: sheet.size,
          aspectRatio: sheet.aspectRatio,
          guardrails: resolveGuardrails(project),
          persistTarget: {
            projectId: project.id,
            kind: "environment-ref",
            entityId: envId,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "مزود الصور غير مهيأ لتوليد مرجع الموقع.", true);
        return false;
      }
      const newImageUrl = String(json.imageUrl);
      const isMultiAngle = (targetEnv.sheetMode || "multi-angle-sheet") === "multi-angle-sheet";
      let splitAngles: EnvironmentEntry["referenceAngles"] | undefined;
      if (isMultiAngle) {
        try {
          const splitRes = await fetch("/api/environments/split-angles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              referenceUrl: newImageUrl,
              projectId: project.id,
              environmentId: envId,
            }),
          });
          if (splitRes.ok) {
            const splitJson = await splitRes.json();
            if (splitJson.angles) splitAngles = splitJson.angles;
          }
        } catch {
          // Runtime safety net in image-preview will still split on demand
        }
      }
      onUpdateProject((prev) => ({
        ...prev,
        environments: prev.environments.map((e) =>
          e.id === envId
            ? { ...e, referenceUrl: newImageUrl, referenceAngles: splitAngles }
            : e,
        ),
        updatedAt: new Date().toISOString().slice(0, 10),
      }));
      onNotify(
        splitAngles
          ? `تم توليد مرجع الموقع «${targetEnv.name}» وتقسيمه تلقائيًا إلى 3 زوايا منفصلة.`
          : `تم توليد مرجع الموقع «${targetEnv.name}» بأسلوب المشروع (هذا الموقع فقط).`,
      );
      return true;
    } catch {
      onNotify("تعذّر الاتصال بمزود الصور.", true);
      return false;
    } finally {
      setGeneratingEnvRefId(null);
    }
  };

  const handleGenerateAllMissingEnvs = async () => {
    const missing = chapterEnvironments.filter((e) => !e.referenceUrl);
    if (missing.length === 0) {
      onNotify("كل مواقع هذا الفصل تملك صورًا مرجعية بالفعل.");
      return;
    }
    setBusyAction("envs-batch");
    let generated = 0;
    try {
      for (const env of missing) {
        const ok = await handleGenerateEnvRef(env.id);
        if (!ok) break;
        generated += 1;
      }
      if (generated > 0) {
        onNotify(`تم توليد ${generated} صورة مرجعية لمواقع الفصل.`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateChapterCover = async () => {
    setBusyAction("chapter-cover");
    try {
      const coverSpec = compileCoverPrompt(project, chapter);
      const res = await fetch("/api/providers/image-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adapter: resolveImageAdapter(activeImageProviderId),
          modelOverride: activeImageModel || undefined,
          prompt: coverSpec.prompt,
          negativePrompt: coverSpec.negativePrompt,
          size: coverSpec.size,
          aspectRatio: coverSpec.aspectRatio,
          characterReferences: coverSpec.characterReferences,
          environmentReference: coverSpec.environmentReference,
          guardrails: resolveGuardrails(project),
          persistTarget: {
            projectId: project.id,
            kind: "chapter-cover",
            entityId: chapter.id,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "تعذّر توليد غلاف الفصل — تحقق من مزود الصور في الإعدادات.", true);
        return;
      }
      const nextUrl = String(json.imageUrl);
      updateChapter((ch) => ({ ...ch, coverImageUrl: nextUrl }));
      onNotify(`تم توليد وحفظ غلاف الفصل ${chapter.number} (2:3) بنجاح.`);
    } catch {
      onNotify("تعذّر الاتصال بخادم الصور لتوليد غلاف الفصل.", true);
    } finally {
      setBusyAction(null);
    }
  };

  const requestPanelImageFromServer = async (
    targetPanel: StoryboardPanel,
    projContext: StudioProject,
    chContext: ChapterEntry,
  ): Promise<{
    ok: boolean;
    imageUrl?: string;
    model?: string;
    error?: string;
    refCount?: number;
    refMode?: StoryboardPanel["referenceModeUsed"];
    identityLockKept?: boolean;
    adapterUsed?: string;
    imageSha256?: string;
    ragCitations?: string[];
  }> => {
    const compiled = compilePanelPrompt(projContext, targetPanel, chContext);
    const panelChars = prioritizePanelCharacters(projContext, targetPanel, 3);
    const panelEnv = projContext.environments.find((e) => e.id === targetPanel.environmentId);

    const characterReferences = panelChars
      .filter((c) => Boolean(c.portraitUrl))
      .map((c) => ({
        id: c.id,
        name: c.canonicalName,
        url: c.portraitUrl,
        approved: c.referenceApproved,
        sheetLayout: c.sheetLayout || "turnaround-4",
        entityType: inferEntityType(c.canonicalName, c.role, c.entityType, c.visualFixed.ageLook),
      }));
    const chosenEnvAngle = resolveEnvironmentAngleForPanel(
      targetPanel.shotType,
      targetPanel.cameraAngle,
      targetPanel.blockingAxis,
      targetPanel.action,
      targetPanel.environmentAngle,
    );
    const angleCropUrl = panelEnv?.referenceAngles?.[chosenEnvAngle];
    const environmentReference = panelEnv?.referenceUrl
      ? {
          id: panelEnv.id,
          name: panelEnv.name,
          url: angleCropUrl || panelEnv.referenceUrl,
          sheetMode: panelEnv.sheetMode || "multi-angle-sheet",
          angleKey: chosenEnvAngle,
          alreadySingleAngle: Boolean(angleCropUrl),
        }
      : null;

    const ragQuery = `${projContext.discovery.primaryGenre} ${projContext.discovery.tone} ${targetPanel.action} ${targetPanel.lighting} ${panelEnv?.name || ""}`;
    const ragVisualMatches = retrieveApprovedVisualContext(projContext.knowledgeLibrary, ragQuery, 2);
    const ragVisualWithImage = ragVisualMatches.find((r) => Boolean(r.imageDataUrl));
    const prevPanelWithImg = chContext.panels
      .filter((p) => p.orderIndex < targetPanel.orderIndex && Boolean(p.imageUrl))
      .sort((a, b) => b.orderIndex - a.orderIndex)[0];
    const usedSlots = characterReferences.length + (environmentReference ? 1 : 0);
    const styleReference =
      usedSlots < 4 && prevPanelWithImg?.imageUrl
        ? {
            id: prevPanelWithImg.id,
            name: `اللوحة السابقة #${prevPanelWithImg.orderIndex} (ثبات الإضاءة والألوان)`,
            url: prevPanelWithImg.imageUrl,
          }
        : ragVisualWithImage?.imageDataUrl && usedSlots < 4
          ? {
              id: ragVisualWithImage.workId,
              name: ragVisualWithImage.title,
              url: ragVisualWithImage.imageDataUrl,
            }
          : null;
    const ragCitations = retrieveApprovedContext(projContext.knowledgeLibrary, ragQuery, 3).map(
      (r) => r.title,
    );

    let parsedWorkflow: Record<string, unknown> | undefined;
    try {
      parsedWorkflow = JSON.parse(compiled.comfyWorkflowJson) as Record<string, unknown>;
    } catch {
      parsedWorkflow = undefined;
    }

    const panelAspectRatio =
      targetPanel.panelFormat === "wide"
        ? "16:9"
        : targetPanel.panelFormat === "square" || chContext.standardSize === "square-1080x1080"
          ? "1:1"
          : targetPanel.panelFormat === "tall" ||
              targetPanel.panelFormat === "splash" ||
              chContext.standardSize === "webtoon-tall-800x1920" ||
              chContext.standardSize === "vertical-1080x1920"
            ? "9:16"
            : chContext.standardSize === "manga-1200x1600" || targetPanel.panelFormat === "portrait"
              ? "3:4"
              : "2:3";

    const res = await fetch("/api/providers/image-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        adapter:
          activeImageProviderId === "gemini-image"
            ? "gemini-image"
            : activeImageProviderId === "cloudflare-ai"
              ? "cloudflare-ai"
              : activeImageProviderId === "pollinations-free"
                ? "pollinations-free"
                : activeImageProviderId === "custom-image" || adapterTab === "openai"
                  ? "openai-compatible"
                  : "comfyui",
        modelOverride: activeImageModel || undefined,
        prompt: compiled.structuredText,
        compactPrompt: compiled.compactImagePrompt,
        negativePrompt: compiled.negativePrompt,
        size: resolveChapterSize(chContext.standardSize).openaiSize,
        aspectRatio: panelAspectRatio,
        shotType: targetPanel.shotType || "",
        cameraAngle: targetPanel.cameraAngle || "",
        seed: targetPanel.seed,
        strictReferenceLock: projContext.strictReferenceLock ?? true,
        characterReferences,
        environmentReference,
        styleReference,
        comfyWorkflow: parsedWorkflow,
        guardrails: resolveGuardrails(projContext),
        persistTarget: {
          projectId: projContext.id,
          kind: "panel-image",
          chapterId: chContext.id,
          entityId: targetPanel.id,
        },
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.imageUrl) {
      return { ok: false, error: json.error || "مزود الصور غير مهيأ على الخادم بعد." };
    }
    const imgUrl = String(json.imageUrl);
    const imageSha256 = await sha256Hex(imgUrl);
    const refInfo = json.referencesUsed as { count?: number; mode?: StoryboardPanel["referenceModeUsed"] } | undefined;
    return {
      ok: true,
      imageUrl: imgUrl,
      model: String(json.model || "مزود صور مخصص"),
      refCount: Number(refInfo?.count || 0),
      refMode: refInfo?.mode,
      identityLockKept: Boolean(json.identityLockKept),
      adapterUsed: typeof json.adapterUsed === "string" ? json.adapterUsed : undefined,
      imageSha256,
      ragCitations,
    };
  };

  const handleRequestImagePreview = async (panelId: string) => {
    const targetPanel = chapter.panels.find((p) => p.id === panelId);
    if (!targetPanel) return;

    setBusyAction("image-preview");
    try {
      const result = await requestPanelImageFromServer(targetPanel, project, chapter);
      if (!result.ok || !result.imageUrl) {
        onNotify(result.error || "مزود الصور غير مهيأ على الخادم بعد.", true);
        return;
      }
      updateChapter((ch) => ({
        ...ch,
        panels: ch.panels.map((p) =>
          p.id === panelId
            ? {
                ...p,
                imageUrl: result.imageUrl!,
                imageSha256: result.imageSha256,
                ragCitations: result.ragCitations,
                modelUsed: result.model || "مزود صور مخصص",
                referenceModeUsed: result.refMode,
                referenceCountUsed: result.refCount ?? 0,
                identityLockKept: result.identityLockKept,
                adapterUsed: result.adapterUsed,
                approvalStatus: "pending",
              }
            : p,
        ),
      }));
      if (result.refCount && result.refCount > 0) {
        onNotify(
          result.identityLockKept
            ? `تم توليد اللوحة مع ربط ${result.refCount} صورة مرجعية بصريًا (${result.refMode}).`
            : `تنبيه: تم توليد اللوحة نصياً فقط (${result.refMode || "prompt-fallback"}) دون حقن صور المراجع.`,
          !result.identityLockKept,
        );
      } else {
        onNotify("تم توليد معاينة اللوحة من الوصف النصي (ارفع أو ولّد بورتريه للشخصيات لتثبيت الملامح).");
      }
    } catch {
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleBatchGenerateChapterPanels = async () => {
    const bound = autoBindPanelsToChapterBible(project, chapter.number, chapter.plan, chapter.panels);
    const pendingPanels = bound.panels.filter((p) => !p.imageUrl);
    if (pendingPanels.length === 0) {
      onNotify("كل لوحات هذا الفصل تملك صورًا بالفعل.");
      return;
    }
    updateChapter((ch) => ({ ...ch, panels: bound.panels }));
    setBusyAction("batch-images");
    setBatchStatus({ current: 0, total: pendingPanels.length });
    let completed = 0;
    try {
      for (let i = 0; i < pendingPanels.length; i += 1) {
        const target = pendingPanels[i];
        setBatchStatus({ current: i + 1, total: pendingPanels.length });
        const livePanels = [...bound.panels];
        // Update live panel snapshot so panel i+1 receives panel i's image as subtle continuity reference
        const result = await requestPanelImageFromServer(target, project, {
          ...chapter,
          panels: livePanels,
        });
        if (!result.ok || !result.imageUrl) {
          onNotify(result.error || "توقف التوليد التلقائي لعدم توفر مزود الصور.", true);
          break;
        }
        completed += 1;
        bound.panels = bound.panels.map((p) =>
          p.id === target.id
            ? {
                ...p,
                imageUrl: result.imageUrl!,
                imageSha256: result.imageSha256,
                ragCitations: result.ragCitations,
                modelUsed: result.model || "مزود صور مخصص",
                referenceModeUsed: result.refMode,
                referenceCountUsed: result.refCount ?? 0,
                identityLockKept: result.identityLockKept,
                adapterUsed: result.adapterUsed,
                approvalStatus: "pending",
              }
            : p,
        );
        updateChapter((ch) => ({
          ...ch,
          panels: ch.panels.map((p) =>
            p.id === target.id
              ? {
                  ...p,
                  imageUrl: result.imageUrl!,
                  imageSha256: result.imageSha256,
                  ragCitations: result.ragCitations,
                  modelUsed: result.model || "مزود صور مخصص",
                  referenceModeUsed: result.refMode,
                  referenceCountUsed: result.refCount ?? 0,
                  identityLockKept: result.identityLockKept,
                  adapterUsed: result.adapterUsed,
                  approvalStatus: "pending",
                }
              : p,
          ),
        }));
      }
      if (completed > 0) {
        onNotify(`اكتمل رسم ${completed} لوحة مع تمرير مراجع الشخصيات وأزياء الفصل تلقائيًا.`);
      }
    } catch {
      onNotify("انقطع الاتصال أثناء الرسم التلقائي للوحات.", true);
    } finally {
      setBatchStatus(null);
      setBusyAction(null);
    }
  };

  const handleQuickProduceChapter = async () => {
    const abort = new AbortController();
    clientAbortRef.current = abort;
    setBusyAction("quick-produce");
    try {
      let workingProject = project;
      let workingChapter = chapter;

      // 1. Ensure Chapter Plan exists & is approved
      if (workingChapter.plan.scenes.length === 0) {
        const planRunId = `run-plan-${Date.now()}`;
        setActiveRunId(planRunId);
        const ragSnippets = retrieveApprovedContext(
          workingProject.knowledgeLibrary,
          `${workingProject.discovery.primaryGenre} ${workingProject.discovery.tone} ${workingChapter.title} ${workingChapter.plan.objective} ${workingProject.discovery.worldTwist} cold open pacing cliffhanger`,
          6,
          "text",
        );
        const resPlan = await fetch("/api/studio/generate-chapter-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abort.signal,
          body: JSON.stringify({
            providerId: activeProviderId,
            modelOverride: activeTextModel,
            runId: planRunId,
            ragSnippets,
            guardrails: resolveGuardrails(workingProject),
            projectTitle: workingProject.title,
            chapterNumber: workingChapter.number,
            chapterTitle: workingChapter.title,
            goalHint: workingChapter.plan.objective,
            prevRecap,
            canonFacts: workingProject.worldFacts.filter(
              (f) => f.status === "locked" || f.status === "approved",
            ),
            characters: buildCharactersLlmContext(workingProject, workingChapter.number, "plan"),
            outfits: buildOutfitsLlmContext(workingProject, workingChapter.number),
            environments: buildEnvironmentsLlmContext(workingProject),
            avoids: workingProject.discovery.avoids,
            targetPanelCount,
          }),
        });
        const planJson = await resPlan.json();
        if (!resPlan.ok) {
          onNotify(planJson.error || "فشل توليد خطة الفصل في المسار السريع.", true);
          return;
        }
        const d = planJson.data;
        const approvedPlan: ChapterEntry["plan"] = {
          version: workingChapter.plan.version + 1,
          objective: d.objective || workingChapter.plan.objective,
          arcFunction: d.arcFunction || workingChapter.plan.arcFunction,
          closingHook: d.closingHook || workingChapter.plan.closingHook,
          allowedReveals: Array.isArray(d.allowedReveals) ? d.allowedReveals : [],
          continuityRequirements: Array.isArray(d.continuityRequirements)
            ? d.continuityRequirements
            : [],
          scenes: Array.isArray(d.scenes)
            ? d.scenes.map(
                (
                  s: {
                    title: string;
                    locationName: string;
                    timeOfDay: string;
                    charactersInScene: string[];
                    conflict: string;
                    outcomeShift: string;
                    panelBudget?: number;
                  },
                  idx: number,
                ) => ({ id: `sc-${Date.now()}-${idx}`, ...s }),
              )
            : [],
          approvalStatus: "approved",
          updatedAt: new Date().toISOString(),
        };
        workingChapter = { ...workingChapter, plan: approvedPlan };
        workingProject = {
          ...workingProject,
          chapters: workingProject.chapters.map((c) =>
            c.id === workingChapter.id ? workingChapter : c,
          ),
        };
        const localPlanBible = extractBibleLocallyFromProject(workingProject, workingChapter.id);
        workingProject = mergeExtractedBible(
          workingProject,
          localPlanBible,
          workingChapter.number,
        ).project;
        onUpdateProject(() => workingProject);
      } else if (workingChapter.plan.approvalStatus !== "approved") {
        workingChapter = {
          ...workingChapter,
          plan: { ...workingChapter.plan, approvalStatus: "approved" },
        };
        workingProject = {
          ...workingProject,
          chapters: workingProject.chapters.map((c) =>
            c.id === workingChapter.id ? workingChapter : c,
          ),
        };
        onUpdateProject(() => workingProject);
      }

      // 2. Ensure Draft exists
      let draftText =
        workingChapter.revisions.find((r) => r.id === workingChapter.activeRevisionId)?.text || "";
      if (!draftText.trim()) {
        const draftRunId = `run-draft-${Date.now()}`;
        setActiveRunId(draftRunId);
        const ragSnippets = retrieveApprovedContext(
          workingProject.knowledgeLibrary,
          `${workingProject.discovery.primaryGenre} ${workingProject.discovery.tone} ${workingChapter.title} ${workingChapter.plan.objective} dialogue monologue voice subtext`,
          6,
          "text",
        );
        const resDraft = await fetch("/api/studio/draft-chapter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abort.signal,
          body: JSON.stringify({
            providerId: activeProviderId,
            modelOverride: activeTextModel,
            runId: draftRunId,
            ragSnippets,
            guardrails: resolveGuardrails(workingProject),
            projectTitle: workingProject.title,
            chapterNumber: workingChapter.number,
            chapterTitle: workingChapter.title,
            tone: workingProject.discovery.tone,
            plan: workingChapter.plan,
            planApproved: true,
            prevRecap,
            canonFacts: workingProject.worldFacts.filter(
              (f) => f.status === "locked" || f.status === "approved",
            ),
            characters: buildCharactersLlmContext(workingProject, workingChapter.number, "draft"),
            outfits: buildOutfitsLlmContext(workingProject, workingChapter.number),
            environments: buildEnvironmentsLlmContext(workingProject),
            avoids: workingProject.discovery.avoids,
            targetPanelCount,
          }),
        });
        const draftJson = await resDraft.json();
        if (!resDraft.ok) {
          onNotify(draftJson.error || "فشل صياغة المسودة في المسار السريع.", true);
          return;
        }
        const revNumber =
          workingChapter.revisions.length > 0
            ? Math.max(...workingChapter.revisions.map((r) => r.revisionNumber)) + 1
            : 1;
        const newRev: ChapterRevision = {
          id: `rev-${Date.now()}`,
          revisionNumber: revNumber,
          text: draftJson.data.draftText || "",
          recapAfter: draftJson.data.recapAfterChapter || "",
          createdAt: new Date().toISOString(),
          sourceLabel: `مسار سريع (${draftJson.provider || activeProviderId})`,
          providerRunId: draftRunId,
          approvalStatus: "pending",
          ragCitations: ragSnippets.map((r) => ({
            workId: r.workId,
            title: r.title,
            licenseName: r.licenseName,
          })),
          note: "مولدة تلقائيًا بالمسار السريع.",
        };
        draftText = newRev.text;
        workingChapter = {
          ...workingChapter,
          status: workingChapter.status === "canon" ? "canon" : "review",
          revisions: [...workingChapter.revisions, newRev],
          activeRevisionId: newRev.id,
        };
        workingProject = {
          ...workingProject,
          chapters: workingProject.chapters.map((c) =>
            c.id === workingChapter.id ? workingChapter : c,
          ),
        };
        onUpdateProject(() => workingProject);
      }

      // 3. Sync Bible automatically from latest chapter so all characters/outfits/locations exist before storyboarding
      const syncRunId = `run-bible-${Date.now()}`;
      setActiveRunId(syncRunId);
      const synced = await syncProjectBible({
        project: workingProject,
        targetChapter: workingChapter,
        mode: "ai",
        runId: syncRunId,
        signal: abort.signal,
      });
      workingProject = mergeExtractedBible(
        workingProject,
        synced.payload,
        workingChapter.number,
      ).project;
      onUpdateProject(() => workingProject);

      // 4. Generate Storyboard panels & auto-bind chapter characters, active outfits, locations & portrait links
      const sbRunId = `run-sb-${Date.now()}`;
      setActiveRunId(sbRunId);
      const resSb = await fetch("/api/studio/generate-storyboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          providerId: activeProviderId,
          modelOverride: activeTextModel,
          runId: sbRunId,
          chapterNumber: workingChapter.number,
          chapterPlan: workingChapter.plan,
          draftText,
          characters: buildCharactersLlmContext(workingProject, workingChapter.number, "storyboard"),
          outfits: buildOutfitsLlmContext(workingProject, workingChapter.number),
          environments: buildEnvironmentsLlmContext(workingProject),
          motionRules: workingProject.motionRules,
          styleProfile: workingProject.styleProfile,
          targetPanelCount,
          ragSnippets: retrieveApprovedContext(
            workingProject.knowledgeLibrary,
            `${workingProject.discovery.primaryGenre} ${workingProject.discovery.tone} ${workingChapter.title} ${draftText.slice(0, 400)} camera framing lighting lineart cel shading expression pacing`,
            8,
          ),
          guardrails: resolveGuardrails(workingProject),
        }),
      });
      const sbJson = await resSb.json();
      if (!resSb.ok) {
        onNotify(sbJson.error || "فشل توليد اللوحات في المسار السريع.", true);
        return;
      }
      const generatedPanels: StoryboardPanel[] = Array.isArray(sbJson.data.panels)
        ? sbJson.data.panels.slice(0, targetPanelCount).map(
            (
              p: {
                sceneIndex: number;
                shotType: string;
                cameraAngle: string;
                blockingAxis: string;
                action: string;
                priorState: string;
                resultingState: string;
                lighting: string;
                colorMood: string;
                environmentId: string;
                characterIds: string[];
                outfitId?: string;
                outfitNotes: string;
                exclusions: string;
                englishVisualPrompt: string;
                environmentAngle?: StoryboardPanel["environmentAngle"];
                poseDirective?: string;
                handAndPropAction?: string;
                backgroundExtras?: StoryboardPanel["backgroundExtras"];
                outfitWearCondition?: StoryboardPanel["outfitWearCondition"];
                scientificPrinciple?: string;
                bubbles: { kind: string; speaker: string; text: string }[];
              },
              idx: number,
            ) => ({
              id: `pan-${Date.now()}-${idx}`,
              sceneIndex: p.sceneIndex || 1,
              orderIndex: idx + 1,
              shotType: p.shotType,
              cameraAngle: p.cameraAngle,
              blockingAxis: p.blockingAxis,
              action: p.action,
              priorState: p.priorState,
              resultingState: p.resultingState,
              lighting: p.lighting,
              colorMood: p.colorMood,
              environmentId: p.environmentId || workingProject.environments[0]?.id || "",
              characterIds: Array.isArray(p.characterIds) ? p.characterIds : [],
              outfitId: p.outfitId || undefined,
              outfitNotes: p.outfitNotes || "",
              exclusions: p.exclusions || "",
              englishVisualPrompt: p.englishVisualPrompt || "",
              environmentAngle: p.environmentAngle || "auto",
              poseDirective: p.poseDirective || undefined,
              handAndPropAction: p.handAndPropAction || undefined,
              backgroundExtras: p.backgroundExtras || undefined,
              outfitWearCondition: p.outfitWearCondition || undefined,
              scientificPrinciple: p.scientificPrinciple || undefined,
              imageUrl: null,
              panelFormat: "vertical" as const,
              gutterAfter: "normal" as const,
              seed: Math.floor(Math.random() * 900000) + 100000,
              modelUsed: "بانتظار الرسم / الرفع اليدوي",
              workflowVersion: "wf-storyboard-v1.4",
              approvalStatus: "pending" as const,
              bubbles: Array.isArray(p.bubbles)
                ? p.bubbles.map((b, bi) => ({
                    id: `bub-${Date.now()}-${idx}-${bi}`,
                    kind:
                      b.kind === "thought" ||
                      b.kind === "narration" ||
                      b.kind === "sfx"
                        ? b.kind
                        : "speech",
                    speaker: b.speaker || "",
                    text: b.text || "",
                    xPercent: 8 + (bi % 2) * 38,
                    yPercent: 10 + bi * 22,
                    widthPercent: 44,
                  }))
                : [],
            }),
          )
        : [];

      const finalBound = autoBindPanelsToChapterBible(
        workingProject,
        workingChapter.number,
        workingChapter.plan,
        generatedPanels,
      );
      onUpdateProject((prev) => ({
        ...workingProject,
        chapters: workingProject.chapters.map((c) =>
          c.id === workingChapter.id ? { ...c, panels: finalBound.panels } : c,
        ),
        updatedAt: new Date().toISOString().slice(0, 10),
      }));
      if (finalBound.panels[0]) setSelectedPanelId(finalBound.panels[0].id);
      setStageTab("storyboard");
      onNotify(
        `اكتمل إعداد ${finalBound.panels.length} لوحة نصية مربوطة بالشخصيات والمواقع — اضغط «رسم كل اللوحات المعلقة» لرسم الصور.`,
      );
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      onNotify("تعذّر إكمال المسار السريع.", true);
    } finally {
      setBusyAction(null);
      setActiveRunId(null);
    }
  };

  const handleAddManualPanel = () => {
    const nextOrder = chapter.panels.length + 1;
    const panel: StoryboardPanel = {
      id: `pan-${Date.now()}`,
      sceneIndex: 1,
      orderIndex: nextOrder,
      shotType: "لقطة متوسطة (MS)",
      cameraAngle: "مستوى العين",
      blockingAxis: "ثابت — يسار إلى يمين",
      action: "صف الفعل المرئي الواحد داخل اللوحة هنا.",
      priorState: "حالة البداية",
      resultingState: "حالة النهاية",
      lighting: "إضاءة متوازنة طبيعية",
      colorMood: "هادئ ودرامي",
      environmentId: project.environments[0]?.id || "",
      characterIds: project.characters[0] ? [project.characters[0].id] : [],
      outfitNotes: project.outfits[0]?.label || "",
      exclusions: "text, speech bubble, watermark",
      englishVisualPrompt: "Medium shot, dramatic natural lighting, clean comic ink linework, no text.",
      imageUrl: null,
      panelFormat: "vertical",
      gutterAfter: "normal",
      seed: Math.floor(Math.random() * 900000) + 100000,
      modelUsed: "لوحة يدوية بانتظار الرسم",
      workflowVersion: "manual-v1",
      approvalStatus: "pending",
      bubbles: [],
    };
    updateChapter((ch) => ({
      ...ch,
      panels: [...ch.panels, panel],
    }));
    setSelectedPanelId(panel.id);
    onNotify(`أُضيفت اللوحة اليدوية رقم ${nextOrder}.`);
  };

  const handleAddManualScene = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSceneTitle.trim()) return;
    updateChapter((ch) => ({
      ...ch,
      plan: {
        ...ch.plan,
        scenes: [
          ...ch.plan.scenes,
          {
            id: `sc-${Date.now()}`,
            title: newSceneTitle.trim(),
            locationName: newSceneLocation.trim() || project.environments[0]?.name || "موقع غير محدد",
            timeOfDay: "ليل",
            charactersInScene: project.characters[0] ? [project.characters[0].canonicalName] : [],
            conflict: newSceneConflict.trim() || "تعارض درامي قيد التفصيل",
            outcomeShift: "يتغير وضع الشخصية أو معرفتها بنهاية المشهد",
          },
        ],
        updatedAt: new Date().toISOString(),
      },
    }));
    setNewSceneTitle("");
    setNewSceneLocation("");
    setNewSceneConflict("");
    onNotify("أُضيف مشهد يدوي إلى خطة الفصل.");
  };

  const handleApproveCanonSnapshot = () => {
    if (!activeRevision) return;
    const snapId = `snap-ch${chapter.number}-v${activeRevision.revisionNumber}`;
    updateChapter((ch) => ({
      ...ch,
      status: "canon",
      editedAfterCanon: false,
      revisions: ch.revisions.map((r) =>
        r.id === activeRevision.id ? { ...r, approvalStatus: "approved" } : r,
      ),
      latestSnapshot: {
        id: snapId,
        chapterId: ch.id,
        revisionId: activeRevision.id,
        createdAt: new Date().toISOString(),
        factIdsLocked: project.worldFacts
          .filter((f) => f.status === "locked")
          .map((f) => f.id),
        characterVersions: project.characters.map((c) => ({
          id: c.id,
          ref: c.referenceVersion,
        })),
        styleProfileId: project.styleProfile.id,
        note: `لقطة ثابتة معتمدة للنسخة ${activeRevision.revisionNumber}`,
      },
    }));
    onNotify(`تم اعتماد الفصل ${chapter.number} وإنشاء Snapshot ثابت (${snapId}).`);
  };

  const handleCopyText = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      onNotify("نُسخ المحتوى إلى الحافظة.");
    } catch {
      onNotify("تعذّر النسخ التلقائي — حدّد النص وانسخه يدويًا.", true);
    }
  };

  const handleUploadPanelImage = (panelId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      void sha256Hex(dataUrl).then((hash) => {
        updateChapter((ch) => ({
          ...ch,
          panels: ch.panels.map((p) =>
            p.id === panelId
              ? {
                  ...p,
                  imageUrl: dataUrl,
                  imageSha256: hash,
                  modelUsed: "رفع يدوي من الكاتب",
                  approvalStatus: "pending",
                }
              : p,
          ),
        }));
        void patchProjectEntity({
          projectId: project.id,
          kind: "panel",
          chapterId: chapter.id,
          entityId: panelId,
          patch: {
            imageUrl: dataUrl,
            imageSha256: hash,
            modelUsed: "رفع يدوي من الكاتب",
            approvalStatus: "pending",
          },
        });
        onNotify(`تم رفع صورة اللوحة وحساب بصمة SHA-256 (${hash.slice(0, 10)}…).`);
      });
    };
    reader.readAsDataURL(file);
  };

  const handleAddBubble = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPanel || !newBubbleText.trim()) return;
    const bubble: DialogueBubble = {
      id: `bub-${Date.now()}`,
      kind: newBubbleKind,
      speaker: newBubbleSpeaker.trim(),
      text: newBubbleText.trim(),
      xPercent: 12,
      yPercent: 15,
      widthPercent: 44,
      tail: newBubbleKind === "speech" ? "right" : "none",
      fontSize: "md",
      showSpeaker: false,
    };
    updateChapter((ch) => ({
      ...ch,
      panels: ch.panels.map((p) =>
        p.id === selectedPanel.id ? { ...p, bubbles: [...p.bubbles, bubble] } : p,
      ),
    }));
    setNewBubbleText("");
    setNewBubbleSpeaker("");
  };

  const updateBubble = (
    panelId: string,
    bubbleId: string,
    patch: Partial<DialogueBubble>,
  ) => {
    updateChapter((ch) => ({
      ...ch,
      panels: ch.panels.map((p) =>
        p.id === panelId
          ? {
              ...p,
              bubbles: p.bubbles.map((b) =>
                b.id === bubbleId ? { ...b, ...patch } : b,
              ),
            }
          : p,
      ),
    }));
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Chapters Sidebar */}
      <aside className="lg:col-span-3 bg-sheet border border-line rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2 className="text-sm font-semibold text-ink">خريطة الفصول</h2>
          <span className="text-xs text-muted tabular-nums">
            {project.chapters.length} فصول
          </span>
        </div>

        <div className="space-y-1.5">
          {project.chapters.map((ch) => {
            const active = ch.id === chapter.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setSelectedChapterId(ch.id);
                  setSelectedPanelId(ch.panels[0]?.id || "");
                }}
                className={`w-full text-right p-3 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? "bg-subtle border-line-strong text-ink"
                    : "bg-transparent border-transparent hover:bg-subtle/60 text-muted"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink tabular-nums">
                    الفصل {ch.number}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      ch.status === "canon"
                        ? "text-emerald-700 dark:text-emerald-400"
                        : ch.status === "review"
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-muted"
                    }`}
                  >
                    {CHAPTER_STATUS_AR[ch.status]}
                  </span>
                </div>
                <p className="text-sm text-ink mt-1 truncate">{ch.title}</p>
                <p className="text-[11px] text-muted mt-1 tabular-nums">
                  <span>{ch.revisions.length} نسخ</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span>{ch.panels.length} لوحات</span>
                </p>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddChapter} className="pt-3 border-t border-line space-y-2">
          <input
            type="text"
            value={newChapterTitle}
            onChange={(e) => setNewChapterTitle(e.target.value)}
            placeholder="عنوان فصل جديد..."
            className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          />
          <button
            type="submit"
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة فصل</span>
          </button>
        </form>
      </aside>

      {/* Main Production Viewport */}
      <div className="lg:col-span-9 space-y-6">
        {/* Chapter Header & Stage Switcher */}
        <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs text-muted">
                <span>{chapter.arcName}</span>
                <span aria-hidden="true" className="mx-2">·</span>
                <span className="tabular-nums">الفصل {chapter.number}</span>
                {chapter.latestSnapshot && (
                  <>
                    <span aria-hidden="true" className="mx-2">·</span>
                    <span className="font-mono-tabular">
                      {chapter.latestSnapshot.id}
                    </span>
                  </>
                )}
              </p>
              <h1 className="font-display text-3xl font-bold text-ink mt-1">
                {chapter.title}
              </h1>
            </div>

              <div className="flex flex-wrap items-center gap-2">
                {busyAction && (
                  <button
                    type="button"
                    onClick={handleCancelActiveRun}
                    className="px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer whitespace-nowrap"
                  >
                    إلغاء المهمة الجارية
                  </button>
                )}
                {onChangeUiMode && (
                  <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg" aria-label="وضع الواجهة">
                    <button
                      type="button"
                      onClick={() => onChangeUiMode("quick")}
                      className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                        isQuickMode
                          ? "bg-sheet text-ink shadow-sm"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-accent" />
                      <span>الوضع السريع</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeUiMode("advanced")}
                      className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                        !isQuickMode
                          ? "bg-sheet text-ink shadow-sm"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>الوضع المتقدم</span>
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg">
                  <button
                    type="button"
                    onClick={() => setStageTab("plan")}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      stageTab === "plan"
                        ? "bg-sheet text-ink shadow-sm"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    1. خطة الفصل
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageTab("draft")}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      stageTab === "draft"
                        ? "bg-sheet text-ink shadow-sm"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    2. المسودة والاتساق
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageTab("storyboard")}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      stageTab === "storyboard"
                        ? "bg-sheet text-ink shadow-sm"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    3. اللوحات والحوار
                  </button>
                </div>
              </div>
          </div>

          {/* 1-Click Automated Chapter Pipeline & Chapter Character/Outfit Reference Strip */}
          <div className="p-3.5 bg-paper border border-line rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">
                  التجهيز التلقائي للفصل {chapter.number} (الشخصيات + أزياء الفصل + الصور المرجعية)
                </p>
                <p className="text-[11px] text-muted mt-0.5">
                  يبني الخطة والمسودة ويستخرج الشخصيات ويربط أزياء هذا الفصل وصورهم المرجعية على كل لوحة تلقائيًا.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {chapterCharacters.some((c) => !c.portraitUrl) && (
                  <button
                    type="button"
                    disabled={busyAction !== null || generatingPortraitCharId !== null || generatingEnvRefId !== null}
                    onClick={handleGenerateAllMissingPortraits}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-55 cursor-pointer whitespace-nowrap"
                  >
                    {busyAction === "portraits-batch" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span>توليد صور الشخصيات الناقصة</span>
                  </button>
                )}
                {chapterEnvironments.some((e) => !e.referenceUrl) && (
                  <button
                    type="button"
                    disabled={busyAction !== null || generatingPortraitCharId !== null || generatingEnvRefId !== null}
                    onClick={handleGenerateAllMissingEnvs}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-55 cursor-pointer whitespace-nowrap"
                  >
                    {busyAction === "envs-batch" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span>توليد صور المواقع الناقصة</span>
                  </button>
                )}
                {onOpenAutomation && (
                  <button
                    type="button"
                    onClick={onOpenAutomation}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5 text-accent" />
                    <span>قسم الأتمتة وتلجرام</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleQuickProduceChapter}
                  className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busyAction === "quick-produce" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {chapter.panels.length > 0
                      ? "تحديث وتوليد الفصل تلقائيًا"
                      : "تجهيز الفصل كاملًا تلقائيًا"}
                  </span>
                </button>
              </div>
            </div>

            {(chapterCharacters.length > 0 || chapterEnvironments.length > 0) && (
              <div className="pt-2 border-t border-line/70">
                <button
                  type="button"
                  onClick={() => setShowCastAndEnvsDrawer((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
                >
                  {showCastAndEnvsDrawer ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {showCastAndEnvsDrawer ? "إخفاء" : "إظهار"} طاقم ومواقع الفصل ({chapterCharacters.length} شخصيات · {chapterEnvironments.length} مواقع)
                  </span>
                </button>
              </div>
            )}

            {showCastAndEnvsDrawer && chapterCharacters.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line/70 text-[11px]">
                <span className="text-muted font-medium">طاقم الفصل {chapter.number}:</span>
                {chapterCharacters.map((c) => {
                  const activeOutfit = resolveActiveOutfitForChapter(
                    project.outfits,
                    c.id,
                    chapter.number,
                  );
                  return (
                    <div
                      key={c.id}
                      className="flex items-center gap-2 px-2 py-1 rounded border border-line bg-sheet"
                    >
                      {c.portraitUrl ? (
                        <img
                          src={c.portraitUrl}
                          alt={c.canonicalName}
                          className="w-5 h-5 rounded object-cover object-top border border-line shrink-0"
                        />
                      ) : null}
                      <span className="font-semibold text-ink">{c.canonicalName}</span>
                      {activeOutfit && (
                        <span className="text-muted">({activeOutfit.label})</span>
                      )}
                      <button
                        type="button"
                        disabled={generatingPortraitCharId !== null || generatingEnvRefId !== null || busyAction !== null}
                        onClick={() => void handleGenerateCharacterPortrait(c.id)}
                        className="px-1.5 py-0.5 text-[10px] font-medium bg-paper border border-line-strong text-accent rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                      >
                        {generatingPortraitCharId === c.id
                          ? "جاري..."
                          : c.portraitUrl
                            ? "إعادة توليد"
                            : "توليد ورقة زوايا"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {showCastAndEnvsDrawer && chapterEnvironments.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line/50 text-[11px]">
                <span className="text-muted font-medium">مواقع الفصل {chapter.number}:</span>
                {chapterEnvironments.map((env) => (
                  <div
                    key={env.id}
                    className="flex items-center gap-2 px-2 py-1 rounded border border-line bg-sheet"
                  >
                    {env.referenceUrl && (
                      <img
                        src={env.referenceUrl}
                        alt={env.name}
                        className="w-6 h-4 rounded object-cover border border-line shrink-0"
                      />
                    )}
                    <span className="font-semibold text-ink">{env.name}</span>
                    <button
                      type="button"
                      disabled={generatingPortraitCharId !== null || generatingEnvRefId !== null || busyAction !== null}
                      onClick={() => void handleGenerateEnvRef(env.id)}
                      className="px-1.5 py-0.5 text-[10px] font-medium bg-paper border border-line-strong text-accent rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                    >
                      {generatingEnvRefId === env.id
                        ? "جاري..."
                        : env.referenceUrl
                          ? "إعادة توليد"
                          : "توليد صورة الموقع"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
            <div className="flex flex-wrap items-center gap-2">
              <span>مزود النص:</span>
              <button
                type="button"
                onClick={onOpenProviders}
                className="px-2 py-0.5 font-mono-tabular bg-paper border border-line-strong rounded text-accent hover:bg-subtle cursor-pointer"
              >
                {activeProviderId} / {activeTextModel}
              </button>
              <span>· مزود الرسم:</span>
              <button
                type="button"
                onClick={onOpenProviders}
                className="px-2 py-0.5 font-mono-tabular bg-paper border border-line-strong rounded text-ink hover:bg-subtle cursor-pointer"
              >
                {activeImageProviderId}
                {activeImageModel ? ` (${activeImageModel})` : ""}
              </button>
              {!isQuickMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    مراجع معرفة معتمدة (RAG):{" "}
                    <span className="tabular-nums text-ink">
                      {project.knowledgeLibrary.filter((k) => isEligibleForRag(k)).length}
                    </span>
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenProviders}
              className="px-2.5 py-1 text-[11px] font-medium border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
            >
              تحديد المزود والنموذج
            </button>
          </div>

          {affectedDownstream.length > 0 && (
            <div className="flex items-start gap-2.5 p-3 text-xs bg-amber-500/10 border border-amber-600/30 rounded-md text-amber-900 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                عُدّل هذا الفصل بعد اعتماده كـ Canon. الفصول اللاحقة التي قد تتأثر:{" "}
                <span className="font-semibold">
                  {affectedDownstream.map((c) => `الفصل ${c.number}`).join("، ")}
                </span>
                . راجع الاستمرارية أو اعتمد Snapshot جديدًا.
              </p>
            </div>
          )}
        </div>

        {/* STAGE 1: CHAPTER PLAN GATE */}
        {stageTab === "plan" && (
          <div className="bg-sheet border border-line rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  بوابة خطة الفصل (إصدار {chapter.plan.version})
                </h2>
                <p className="text-xs text-muted mt-1">
                  الحالة:{" "}
                  <span
                    className={
                      chapter.plan.approvalStatus === "approved"
                        ? "text-emerald-700 dark:text-emerald-400 font-medium"
                        : "text-amber-700 dark:text-amber-400 font-medium"
                    }
                  >
                    {chapter.plan.approvalStatus === "approved"
                      ? "معتمدة — يُسمح بتوليد المسودة"
                      : "بانتظار الاعتماد — توليد المسودة مقفل"}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-muted bg-paper border border-line rounded-md px-2.5 py-1.5">
                  <span>إيقاع اللوحات</span>
                  <select
                    value={targetPanelCount}
                    onChange={(e) => setTargetPanelCount(Number(e.target.value))}
                    className="bg-transparent text-ink font-semibold tabular-nums focus:outline-none cursor-pointer"
                  >
                    {[8, 10, 12, 13, 14, 15, 16, 18, 20, 22, 23].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleGeneratePlan}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busyAction === "plan" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>توليد خطة مقترحة ({targetPanelCount} لوحة)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateChapter((ch) => ({
                      ...ch,
                      plan: {
                        ...ch.plan,
                        approvalStatus:
                          ch.plan.approvalStatus === "approved"
                            ? "pending"
                            : "approved",
                        updatedAt: new Date().toISOString(),
                      },
                    }))
                  }
                  className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chapter.plan.approvalStatus === "approved"
                      ? "bg-emerald-700 text-white"
                      : "bg-accent text-white dark:text-slate-950 hover:bg-accent-hover"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {chapter.plan.approvalStatus === "approved"
                      ? "خطة معتمدة"
                      : "اعتماد خطة الفصل"}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">هدف الفصل</label>
                <textarea
                  rows={2}
                  value={chapter.plan.objective}
                  onChange={(e) =>
                    updateChapter((ch) => ({
                      ...ch,
                      plan: { ...ch.plan, objective: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">
                  نهاية التشويق (Hook)
                </label>
                <textarea
                  rows={2}
                  value={chapter.plan.closingHook}
                  onChange={(e) =>
                    updateChapter((ch) => ({
                      ...ch,
                      plan: { ...ch.plan, closingHook: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink leading-relaxed"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-line">
              <div>
                <h3 className="text-xs font-semibold text-ink mb-2">
                  المعلومات المسموح بكشفها فقط
                </h3>
                <ul className="space-y-1 text-xs text-muted list-disc list-inside leading-relaxed">
                  {chapter.plan.allowedReveals.length === 0 ? (
                    <li>غير محددة بعد.</li>
                  ) : (
                    chapter.plan.allowedReveals.map((r, i) => <li key={i}>{r}</li>)
                  )}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-ink mb-2">
                  شروط الاستمرارية الملزمة
                </h3>
                <ul className="space-y-1 text-xs text-muted list-disc list-inside leading-relaxed">
                  {chapter.plan.continuityRequirements.length === 0 ? (
                    <li>غير محددة بعد.</li>
                  ) : (
                    chapter.plan.continuityRequirements.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))
                  )}
                </ul>
              </div>
            </div>

            <div className="pt-2 border-t border-line space-y-3">
              <h3 className="text-sm font-semibold text-ink">مشاهد الفصل المرتبة</h3>
              {chapter.plan.scenes.length === 0 ? (
                <p className="text-xs text-muted py-4">
                  لا توجد مشاهد مخططة بعد. اضغط «توليد خطة مقترحة» لإنشاء مشاهد مبنية على حقائق عالمك.
                </p>
              ) : (
                <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                  {chapter.plan.scenes.map((sc, idx) => (
                    <div key={sc.id} className="p-4 bg-paper/50 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-ink">
                          {idx + 1}. {sc.title}
                        </p>
                        <div className="flex items-center gap-2">
                          {typeof sc.panelBudget === "number" && sc.panelBudget > 0 && (
                            <span className="px-2 py-0.5 text-[11px] font-medium bg-accent/10 text-accent rounded tabular-nums">
                              ~{sc.panelBudget} لوحات
                            </span>
                          )}
                          <p className="text-xs text-muted">
                            {sc.locationName} · {sc.timeOfDay} · {sc.charactersInScene.join("، ")}
                          </p>
                          <button
                            type="button"
                            aria-label="حذف المشهد"
                            onClick={() =>
                              updateChapter((ch) => ({
                                ...ch,
                                plan: {
                                  ...ch.plan,
                                  scenes: ch.plan.scenes.filter((x) => x.id !== sc.id),
                                },
                              }))
                            }
                            className="p-1 text-muted hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-ink leading-relaxed">
                        <span className="text-muted">الصراع:</span> {sc.conflict}
                      </p>
                      <p className="text-xs text-ink leading-relaxed">
                        <span className="text-muted">التغير في نهاية المشهد:</span> {sc.outcomeShift}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddManualScene} className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2">
                <input
                  type="text"
                  value={newSceneTitle}
                  onChange={(e) => setNewSceneTitle(e.target.value)}
                  placeholder="عنوان مشهد جديد يدويًا..."
                  className="md:col-span-4 px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                />
                <input
                  type="text"
                  value={newSceneLocation}
                  onChange={(e) => setNewSceneLocation(e.target.value)}
                  placeholder="الموقع"
                  className="md:col-span-2 px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                />
                <input
                  type="text"
                  value={newSceneConflict}
                  onChange={(e) => setNewSceneConflict(e.target.value)}
                  placeholder="الصراع الرئيسي في المشهد..."
                  className="md:col-span-4 px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                />
                <button
                  type="submit"
                  className="md:col-span-2 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                >
                  إضافة مشهد
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
              <span className="text-xs text-muted">انتهيت من خطة الفصل؟ انتقل مباشرة للمرحلة الثانية.</span>
              <button
                type="button"
                onClick={() => setStageTab("draft")}
                className="px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer whitespace-nowrap"
              >
                ← التالي: المسودة والتدقيق
              </button>
            </div>
          </div>
        )}

        {/* STAGE 2: DRAFT, DIFF & CONTINUITY */}
        {stageTab === "draft" && (
          <div className="space-y-6">
            <div className="bg-sheet border border-line rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-semibold text-ink">مسودة النص والإصدارات</h2>
                  {chapter.revisions.length > 0 && (
                    <select
                      value={activeRevision?.id || ""}
                      onChange={(e) =>
                        updateChapter((ch) => ({
                          ...ch,
                          activeRevisionId: e.target.value,
                        }))
                      }
                      className="px-2.5 py-1 text-xs bg-paper border border-line-strong rounded-md text-ink"
                    >
                      {chapter.revisions.map((r) => (
                        <option key={r.id} value={r.id}>
                          النسخة {r.revisionNumber} — {r.sourceLabel}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-muted bg-paper border border-line rounded-md px-2.5 py-1.5">
                    <span>حجم اللوحات</span>
                    <select
                      value={targetPanelCount}
                      onChange={(e) => setTargetPanelCount(Number(e.target.value))}
                      className="bg-transparent text-ink font-semibold tabular-nums focus:outline-none cursor-pointer"
                    >
                      {[8, 10, 12, 13, 14, 15, 16, 18, 20, 22, 23].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleDraftChapter}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                      chapter.plan.approvalStatus === "approved"
                        ? "bg-accent text-white dark:text-slate-950 hover:bg-accent-hover"
                        : "bg-subtle text-muted border border-line"
                    }`}
                  >
                    {busyAction === "draft" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : chapter.plan.approvalStatus === "approved" ? (
                      <GitBranch className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {chapter.plan.approvalStatus === "approved"
                        ? `توليد مسودة (${targetPanelCount} لوحة)`
                        : "مقفل حتى اعتماد الخطة"}
                    </span>
                  </button>

                  {!isQuickMode && chapter.revisions.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowDiff((s) => !s);
                        if (!diffBaseId) {
                          const other = chapter.revisions.find(
                            (r) => r.id !== activeRevision?.id,
                          );
                          if (other) setDiffBaseId(other.id);
                        }
                      }}
                      className="px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
                    >
                      {showDiff ? "إخفاء الفروق" : "مقارنة النسخ (Diff)"}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyAction !== null || !activeRevision}
                    onClick={() => void handleSyncBibleFromChapter("ai")}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    title="استخراج الشخصيات والأزياء والمواقع من مسودة الفصل إلى الموسوعة مع احترام الحقول المقفلة"
                  >
                    {busyAction === "bible-sync" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-accent" />
                    )}
                    <span>
                      تحديث الموسوعة
                      {unsyncedBible.total > 0 ? ` (+${unsyncedBible.total})` : ""}
                    </span>
                  </button>

                  {!isQuickMode && (
                    <button
                      type="button"
                      disabled={busyAction !== null || !activeRevision}
                      onClick={handleAiAudit}
                      className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {busyAction === "audit" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      <span>فحص الاستمرارية</span>
                    </button>
                  )}

                  {activeRevision && (
                    <button
                      type="button"
                      onClick={handleApproveCanonSnapshot}
                      className="px-3.5 py-2 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                    >
                      اعتماد كـ Canon
                    </button>
                  )}
                </div>
              </div>

              {!activeRevision ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-muted">
                    {chapter.plan.approvalStatus === "approved"
                      ? "خطة الفصل معتمدة. يمكنك توليد أول نسخة مسودة الآن أو كتابة نصك يدويًا."
                      : "للحفاظ على جودة السلسلة، يجب اعتماد خطة الفصل في المرحلة (1) قبل صياغة المسودة."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const manualRev: ChapterRevision = {
                        id: `rev-${Date.now()}`,
                        revisionNumber: 1,
                        text: "المشهد 1:\n",
                        recapAfter: "",
                        createdAt: new Date().toISOString(),
                        sourceLabel: "كتابة يدوية",
                        providerRunId: null,
                        approvalStatus: "pending",
                        note: "مسودة يدوية جديدة.",
                      };
                      updateChapter((ch) => ({
                        ...ch,
                        revisions: [manualRev],
                        activeRevisionId: manualRev.id,
                        status: "drafting",
                      }));
                    }}
                    className="px-4 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                  >
                    بدء كتابة يدوية
                  </button>
                </div>
              ) : showDiff ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span>مقارنة النسخة الحالية ({activeRevision.revisionNumber}) مع:</span>
                    <select
                      value={diffBaseId}
                      onChange={(e) => setDiffBaseId(e.target.value)}
                      className="px-2 py-1 bg-paper border border-line rounded text-ink"
                    >
                      {chapter.revisions
                        .filter((r) => r.id !== activeRevision.id)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            النسخة {r.revisionNumber}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="border border-line rounded-lg overflow-hidden text-sm leading-loose font-display">
                    {diffTokens.map((tok, i) => (
                      <div
                        key={i}
                        className={`px-4 py-1 whitespace-pre-wrap ${
                          tok.type === "add"
                            ? "bg-emerald-500/12 text-emerald-900 dark:text-emerald-200"
                            : tok.type === "remove"
                              ? "bg-red-500/12 text-red-900 dark:text-red-200 line-through"
                              : "bg-paper/40 text-ink"
                        }`}
                      >
                        <span className="inline-block w-5 text-xs font-mono-tabular opacity-60">
                          {tok.type === "add" ? "+" : tok.type === "remove" ? "−" : " "}
                        </span>
                        {tok.value || "\u00A0"}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Fountain-JS (MIT) Comic Script Toolbar (Advanced Mode) */}
                  {!isQuickMode && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-paper border border-line rounded-lg text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          <FileCode2 className="w-3.5 h-3.5 text-accent" />
                          <span>محلّل سكربت المانهوا (Fountain-JS · MIT)</span>
                        </span>
                        <span className="text-muted tabular-nums">
                          {parsedScript.stats.panelCount} لوحات · {parsedScript.stats.dialogueCount} حوار ·{" "}
                          {parsedScript.stats.thoughtCount} مونولوج · {parsedScript.stats.narrationCount} سرد ·{" "}
                          {parsedScript.stats.sfxCount} مؤثر صوتي · متوسط {parsedScript.stats.avgWordsPerBubble} كلمة/فقاعة
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            updateChapter((ch) => ({
                              ...ch,
                              editedAfterCanon: ch.status === "canon" ? true : ch.editedAfterCanon,
                              revisions: ch.revisions.map((r) =>
                                r.id === activeRevision.id
                                  ? {
                                      ...r,
                                      text: r.text.trim()
                                        ? `${r.text.trim()}\n\n${MANHWA_SCRIPT_TEMPLATE}`
                                        : MANHWA_SCRIPT_TEMPLATE,
                                    }
                                  : r,
                              ),
                            }));
                            onNotify("أُدرج قالب سكربت مانهوا جاهز بصيغة Fountain-JS.");
                          }}
                          className="px-2.5 py-1 border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                        >
                          إدراج قالب مانهوا
                        </button>
                        {chapter.panels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const fnt = exportChapterToFountain(project, chapter);
                              updateChapter((ch) => ({
                                ...ch,
                                revisions: ch.revisions.map((r) =>
                                  r.id === activeRevision.id ? { ...r, text: fnt } : r,
                                ),
                              }));
                              onNotify("سُحبت لوحات الفصل وفقاعاته الحالية إلى سكربت Fountain قابل للتحرير.");
                            }}
                            className="px-2.5 py-1 border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                          >
                            تحويل اللوحات لسكربت
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowScriptPreview((v) => !v)}
                          className={`px-2.5 py-1 border rounded cursor-pointer ${
                            showScriptPreview
                              ? "border-accent bg-accent/10 text-ink font-medium"
                              : "border-line-strong text-ink hover:bg-subtle"
                          }`}
                        >
                          {showScriptPreview ? "إخفاء المعاينة" : "معاينة اللوحات"}
                        </button>
                        <button
                          type="button"
                          disabled={parsedScript.panels.length === 0}
                          onClick={() => {
                            const localExtracted = extractBibleLocallyFromProject(project, chapter.id);
                            const merged = mergeExtractedBible(project, localExtracted, chapter.number);
                            const convertedRaw = scriptPanelsToStoryboard(
                              parsedScript.panels,
                              merged.project.characters,
                              merged.project.environments,
                              chapter.panels.length + 1,
                            );
                            const convertedBound = autoBindPanelsToChapterBible(
                              merged.project,
                              chapter.number,
                              chapter.plan,
                              convertedRaw,
                            ).panels;
                            onUpdateProject((prev) => {
                              const prevMerged = mergeExtractedBible(prev, localExtracted, chapter.number).project;
                              return {
                                ...prevMerged,
                                chapters: prevMerged.chapters.map((c) =>
                                  c.id === chapter.id
                                    ? { ...c, panels: [...c.panels, ...convertedBound] }
                                    : c,
                                ),
                                updatedAt: new Date().toISOString().slice(0, 10),
                              };
                            });
                            if (convertedBound[0]) setSelectedPanelId(convertedBound[0].id);
                            setStageTab("storyboard");
                            onNotify(
                              merged.stats.addedCharacters > 0 || merged.stats.addedEnvironments > 0
                                ? `تم تحويل ${convertedBound.length} لوحة وربط شخصيات وأزياء الفصل (${merged.stats.addedCharacters} شخصيات، ${merged.stats.addedEnvironments} مواقع).`
                                : `تم تحويل ${convertedBound.length} لوحة وربطها بشخصيات وأزياء الفصل مباشرة.`,
                            );
                          }}
                          className="px-2.5 py-1 bg-accent text-white dark:text-slate-950 font-medium rounded hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
                        >
                          استخراج لوحات فورًا ({parsedScript.stats.panelCount})
                        </button>
                      </div>
                    </div>
                  )}

                  {isQuickMode && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-paper border border-line rounded-lg text-xs">
                      <span className="text-muted">
                        بعد مراجعة المسودة، حوّلها مباشرة إلى لوحات مع ربط شخصيات وأزياء الفصل تلقائيًا.
                      </span>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleGenerateStoryboard}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-accent text-white dark:text-slate-950 font-medium rounded hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === "storyboard" ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>تحويل المسودة للوحات الآن ({targetPanelCount})</span>
                      </button>
                    </div>
                  )}

                  <textarea
                    rows={14}
                    value={activeRevision.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateChapter((ch) => ({
                        ...ch,
                        editedAfterCanon: ch.status === "canon" ? true : ch.editedAfterCanon,
                        revisions: ch.revisions.map((r) =>
                          r.id === activeRevision.id ? { ...r, text: val } : r,
                        ),
                      }));
                    }}
                    placeholder={"اكتب سكربت المانهوا باستخدام ## لوحة 1، [لقطة: ...]، [مؤثر: تركيز]، > سرد، طارق: (همس) الحوار..."}
                    className="w-full p-4 text-sm font-sans leading-loose bg-paper border border-line rounded-lg text-ink focus:outline-none focus:border-accent"
                  />

                  {!isQuickMode && showScriptPreview && parsedScript.panels.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                      {parsedScript.panels.map((sp) => (
                        <div
                          key={`fnt-prev-${sp.panelNumber}`}
                          className="p-3 bg-paper border border-line rounded-lg space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              لوحة {sp.panelNumber}: {sp.title}
                            </span>
                            <span className="text-[11px] text-accent">{sp.shotType}</span>
                          </div>
                          {sp.actionLines.length > 0 && (
                            <p className="text-muted leading-relaxed">{sp.actionLines.join(" ")}</p>
                          )}
                          {sp.bubbles.length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-line/60">
                              {sp.bubbles.map((b, bi) => (
                                <p key={bi} className="text-ink">
                                  <span className="text-muted font-medium ml-1">
                                    {b.kind === "sfx"
                                      ? "[مؤثر]"
                                      : b.kind === "narration"
                                        ? "[سرد]"
                                        : b.kind === "thought"
                                          ? `(${b.speaker || "فكرة"})`
                                          : `${b.speaker || "حوار"}${b.bubbleStyle === "shout" ? " (صرخة)" : b.bubbleStyle === "whisper" ? " (همس)" : ""}:`}
                                  </span>
                                  {b.text}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {!isQuickMode && (
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">
                        ملخص الحالة بعد الفصل (يُحقن في سياق الفصل التالي فقط)
                      </label>
                      <input
                        type="text"
                        value={activeRevision.recapAfter}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateChapter((ch) => ({
                            ...ch,
                            revisions: ch.revisions.map((r) =>
                              r.id === activeRevision.id ? { ...r, recapAfter: val } : r,
                            ),
                          }));
                        }}
                        className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
                      />
                    </div>
                  )}
                  {!isQuickMode && activeRevision.ragCitations && activeRevision.ragCitations.length > 0 && (
                    <p className="text-xs text-muted pt-2 border-t border-line leading-relaxed">
                      <span className="font-medium text-ink">مصادر المعرفة المعتمدة المستخدمة (RAG):</span>{" "}
                      {activeRevision.ragCitations
                        .map((c) => `${c.title} (${c.licenseName})`)
                        .join(" · ")}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Continuity Audit Panel */}
            <div className="bg-sheet border border-line rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h3 className="text-sm font-semibold text-ink">
                  تقرير فحص الاستمرارية (فحص فوري + تدقيق ذكي)
                </h3>
                <span className="text-xs text-muted tabular-nums">
                  {allIssues.length} ملاحظات
                </span>
              </div>

              {allIssues.length === 0 ? (
                <p className="text-sm text-emerald-700 dark:text-emerald-400">
                  لا توجد تعارضات مكتشفة مع الحقائق المقفلة أو مصفوفة معرفة الشخصيات.
                </p>
              ) : (
                <div className="divide-y divide-line">
                  {allIssues.map((iss) => (
                    <div key={iss.id} className="py-3.5 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            iss.severity === "error"
                              ? "text-red-700 dark:text-red-400"
                              : iss.severity === "warning"
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-accent"
                          }`}
                        >
                          {iss.severity === "error"
                            ? "تعارض حرج"
                            : iss.severity === "warning"
                              ? "تحذير"
                              : "ملاحظة"}
                        </span>
                        <span aria-hidden="true" className="text-muted">·</span>
                        <span className="font-medium text-ink">{iss.category}</span>
                        <span aria-hidden="true" className="text-muted">·</span>
                        <span className="text-muted">
                          {iss.source === "ai" ? "تدقيق ذكي" : "فحص قواعد محلي"}
                        </span>
                      </div>
                      <p className="text-sm text-ink leading-relaxed">{iss.explanation}</p>
                      <p className="text-xs text-muted">
                        <span className="font-medium text-ink">الاقتراح:</span> {iss.suggestion}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStageTab("plan")}
                  className="px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                >
                  → الرجوع للخطة
                </button>
                <button
                  type="button"
                  onClick={() => setStageTab("storyboard")}
                  className="px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer whitespace-nowrap"
                >
                  ← التالي: اللوحات والحوار
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 3: STORYBOARD, LETTERING & CANONICAL PROMPT COMPILER */}
        {stageTab === "storyboard" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-sheet border border-line rounded-xl p-5">
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  لوحات القصة المصورة وتركيب الحوار المستقل
                  {chapter.panels.length > 0 && (
                    <span className="text-xs font-normal text-muted mr-2 tabular-nums">
                      (الحالي: {chapter.panels.length} لوحة)
                    </span>
                  )}
                </h2>
                <p className="text-xs text-muted mt-1">
                  لا يُرسم أي نص داخل مولد الصور؛ فقاعات الحوار طبقة عربية مستقلة فوق الصورة.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-muted bg-paper border border-line rounded-md px-2.5 py-1.5">
                  <span>عدد اللوحات</span>
                  <select
                    value={targetPanelCount}
                    onChange={(e) => setTargetPanelCount(Number(e.target.value))}
                    className="bg-transparent text-ink font-semibold tabular-nums focus:outline-none cursor-pointer"
                  >
                    {[8, 10, 12, 13, 14, 15, 16, 18, 20, 22, 23].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                {chapter.panels.length > 0 && (
                  <label className="flex items-center gap-1.5 text-[11px] text-muted bg-paper border border-line rounded-md px-2.5 py-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={appendPanelsMode}
                      onChange={(e) => setAppendPanelsMode(e.target.checked)}
                      className="accent-accent"
                    />
                    <span>إضافة فوق الحالية</span>
                  </label>
                )}
                {chapter.panels.length > targetPanelCount && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleTrimPanelsToTarget}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-amber-500/50 bg-amber-500/10 text-ink rounded-md hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <span>تقليص إلى {targetPanelCount} لوحة</span>
                  </button>
                )}
                {chapter.panels.length > 0 && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleAutoBindChapterPanels}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5 text-accent" />
                    <span>ربط شخصيات وأزياء الفصل تلقائيًا</span>
                  </button>
                )}
                {chapter.panels.length > 0 && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      updateChapter((ch) => ({ ...ch, panels: [] }));
                      setSelectedPanelId("");
                      onNotify("تم مسح لوحات الفصل الحالية.");
                    }}
                    className="flex items-center gap-1 px-2.5 py-2 text-xs text-muted hover:text-red-700 dark:hover:text-red-400 border border-line rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>مسح اللوحات</span>
                  </button>
                )}
                <label
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-line-strong bg-paper rounded-md text-ink cursor-pointer whitespace-nowrap select-none"
                  title="يمنع التحويل التلقائي لمزود صور لا يدعم الصور المرجعية للشخصيات"
                >
                  <input
                    type="checkbox"
                    checked={project.strictReferenceLock ?? true}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      onUpdateProject((prev) => ({
                        ...prev,
                        strictReferenceLock: nextVal,
                        updatedAt: new Date().toISOString().slice(0, 10),
                      }));
                      onNotify(
                        nextVal
                          ? "تم تفعيل القفل الصارم لصور المراجع — لن يُحوَّل الرسم لمزود نصّي فقط."
                          : "تم إلغاء القفل الصارم — قد يتحول الرسم لمزود نصّي عند نفاد الحصة.",
                      );
                    }}
                    className="accent-accent w-3.5 h-3.5"
                  />
                  <Lock className="w-3 h-3 text-accent shrink-0" />
                  <span>قفل صارم للمراجع</span>
                </label>
                {chapter.panels.some((p) => !p.imageUrl) && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleBatchGenerateChapterPanels}
                    className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-accent bg-accent/10 text-ink rounded-md hover:bg-accent/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {busyAction === "batch-images" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-accent" />
                    )}
                    <span>
                      {batchStatus
                        ? `رسم اللوحات (${batchStatus.current}/${batchStatus.total})`
                        : `رسم كل اللوحات المعلقة بالمرجعيات (${chapter.panels.filter((p) => !p.imageUrl).length})`}
                    </span>
                  </button>
                )}
                {!isQuickMode && (
                  <button
                    type="button"
                    onClick={handleAddManualPanel}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة لوحة يدوية</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleGenerateStoryboard}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {busyAction === "storyboard" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>تحويل المسودة إلى {targetPanelCount} لوحة</span>
                </button>
              </div>
            </div>

            <div className="bg-sheet border border-line rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 aspect-[2/3] rounded overflow-hidden border border-line bg-subtle shrink-0">
                    <SafeImage
                      src={chapter.coverImageUrl ?? null}
                      alt={`غلاف الفصل ${chapter.number}`}
                      className="w-full h-full object-cover"
                      fallbackTitle="غلاف"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-ink">غلاف الفصل (2:3) والمقاس القياسي الموحّد لكل لوحاته</p>
                    <p className="text-[11px] text-muted mt-0.5">
                      يُطبَّق المقاس تلقائيًا على القارئ وتصدير HTML/SVG وملفات ComfyUI وOpenAI.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleGenerateChapterCover()}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {busyAction === "chapter-cover" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{chapter.coverImageUrl ? "إعادة توليد الغلاف" : "توليد غلاف الفصل (2:3)"}</span>
                  </button>
                  <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{chapter.coverImageUrl ? "تغيير الغلاف" : "رفع غلاف"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const dataUrl = String(reader.result);
                          updateChapter((ch) => ({ ...ch, coverImageUrl: dataUrl }));
                          onNotify("تم تحديث غلاف الفصل العمودي (2:3).");
                        };
                        reader.readAsDataURL(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {project.seriesCoverUrl && chapter.coverImageUrl !== project.seriesCoverUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        updateChapter((ch) => ({ ...ch, coverImageUrl: project.seriesCoverUrl }));
                        onNotify("تم تطبيق غلاف العمل الرسمي على هذا الفصل.");
                      }}
                      className="px-2.5 py-1.5 text-xs border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
                    >
                      استخدام غلاف العمل
                    </button>
                  )}
                  {chapter.coverImageUrl && project.seriesCoverUrl !== chapter.coverImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateProject((prev) => ({
                          ...prev,
                          seriesCoverUrl: chapter.coverImageUrl,
                          updatedAt: new Date().toISOString().slice(0, 10),
                        }));
                        onNotify("تم اعتماد هذا الغلاف كغلاف العمل الرسمي.");
                      }}
                      className="px-2.5 py-1.5 text-xs border border-line text-accent rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
                    >
                      اعتماد كغلاف للعمل
                    </button>
                  )}
                  {chapter.coverImageUrl && (
                    <button
                      type="button"
                      onClick={() => updateChapter((ch) => ({ ...ch, coverImageUrl: null }))}
                      className="px-2.5 py-1.5 text-xs text-muted hover:text-red-700 rounded hover:bg-subtle cursor-pointer"
                    >
                      إزالة
                    </button>
                  )}
                </div>
              </div>

              {!isQuickMode && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-line text-xs">
                  <div className="md:col-span-5 flex flex-col gap-1.5">
                    <span className="text-muted font-medium">المقاس القياسي للفصل (Standard Panel Size)</span>
                    <div className="flex items-center gap-2">
                      <select
                        value={chapter.standardSize || "vertical-1080x1920"}
                        onChange={(e) => {
                          const nextSize = e.target.value as NonNullable<ChapterEntry["standardSize"]>;
                          updateChapter((ch) => ({ ...ch, standardSize: nextSize }));
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-paper border border-line rounded text-ink"
                      >
                        {Object.entries(CHAPTER_SIZE_PRESETS).map(([key, spec]) => (
                          <option key={key} value={key}>
                            {spec.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const spec = resolveChapterSize(chapter.standardSize);
                          updateChapter((ch) => ({
                            ...ch,
                            panels: ch.panels.map((p) => ({ ...p, panelFormat: spec.panelFormat })),
                          }));
                          onNotify(`تم توحيد كل لوحات الفصل على ${spec.label}.`);
                        }}
                        className="px-2.5 py-1.5 border border-line-strong text-ink rounded hover:bg-subtle whitespace-nowrap cursor-pointer"
                      >
                        توحيد الكل
                      </button>
                    </div>
                  </div>

                  <label className="md:col-span-7 flex flex-col gap-1.5">
                    <span className="text-muted font-medium">
                      اقتباس أسلوب الحركة والكاميرا فقط (Style Grammar — بدون نسخ الشخصيات)
                    </span>
                    <input
                      type="text"
                      value={chapter.actionRefNote || ""}
                      onChange={(e) => updateChapter((ch) => ({ ...ch, actionRefNote: e.target.value }))}
                      placeholder="مثال: زوايا منخفضة حادة، خطوط سرعة مائلة، تباين ظلال عالٍ، إيقاع قتال عمودي متسارع..."
                      className="w-full px-2.5 py-1.5 bg-paper border border-line rounded text-ink"
                    />
                  </label>
                </div>
              )}
            </div>

            {chapter.panels.length > 0 && chapter.panels.every((p) => !p.imageUrl) && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-ink">
                    {chapter.panels.length > targetPanelCount
                      ? `يوجد حاليًا ${chapter.panels.length} لوحة غير مرسومة (بينما العدد المختار هو ${targetPanelCount} لوحة).`
                      : "خطوة «تحويل المسودة» تُنشئ السيناريو وتقطيع اللوحات والحوار فقط — الصور لم تُرسم بعد"}
                  </p>
                  <p className="text-[11px] text-muted">
                    {chapter.panels.length > targetPanelCount
                      ? `الأفضل الضغط على «إعادة توزيع الفصل على ${targetPanelCount} لوحة» ليغطي القوس كاملًا حتى النهاية المعلقة، أو «تقليص إلى ${targetPanelCount} الأولى».`
                      : "لتوليد الصور الآن باستخدام مراجع الشخصيات والمواقع (تُستهلك حصة الرسم لكل لوحة)، اضغط زر رسم اللوحات المعلقة."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {chapter.panels.length > targetPanelCount && (
                    <>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleGenerateStoryboard}
                        className="px-3 py-2 text-xs font-medium border border-accent bg-accent/15 text-ink rounded-md hover:bg-accent/25 disabled:opacity-55 cursor-pointer whitespace-nowrap"
                      >
                        إعادة توزيع الفصل على {targetPanelCount} لوحة (مع النهاية)
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleTrimPanelsToTarget}
                        className="px-3 py-2 text-xs font-medium border border-amber-600/50 bg-paper text-ink rounded-md hover:bg-subtle disabled:opacity-55 cursor-pointer whitespace-nowrap"
                      >
                        تقليص للـ {targetPanelCount} الأولى
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleBatchGenerateChapterPanels}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-55 cursor-pointer whitespace-nowrap"
                  >
                    {busyAction === "batch-images" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {batchStatus
                        ? `جارٍ رسم اللوحات (${batchStatus.current}/${batchStatus.total})`
                        : `ابدأ رسم كل اللوحات الآن (${chapter.panels.filter((p) => !p.imageUrl).length})`}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {chapter.panels.length === 0 ? (
              <div className="bg-sheet border border-line rounded-xl p-12 text-center text-sm text-muted">
                لا توجد لوحات بعد لهذا الفصل. ولّد لوحات Storyboard من المسودة المعتمدة أعلاه.
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Panel Thumbnails Strip (Vertical Manhwa Cards) */}
                <div className="xl:col-span-4 grid grid-cols-2 xl:grid-cols-2 gap-3">
                  {chapter.panels.map((p) => {
                    const isSel = selectedPanel?.id === p.id;
                    const thumbAspect =
                      p.panelFormat === "wide"
                        ? "aspect-[16/9]"
                        : p.panelFormat === "square"
                          ? "aspect-square"
                          : p.panelFormat === "portrait"
                            ? "aspect-[3/4]"
                            : p.panelFormat === "splash"
                              ? "aspect-[5/12]"
                              : p.panelFormat === "tall"
                                ? "aspect-[1/2]"
                                : resolveChapterSize(chapter.standardSize).aspectClass;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPanelId(p.id)}
                        className={`w-full text-right bg-sheet border rounded-xl overflow-hidden cursor-pointer transition-colors ${
                          isSel ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong"
                        }`}
                      >
                        <div className={`${thumbAspect} bg-subtle overflow-hidden`}>
                          <SafeImage
                            src={p.imageUrl}
                            alt={`اللوحة ${p.orderIndex}`}
                            className={`w-full h-full object-cover ${p.characterIds.length === 1 ? "object-top" : "object-center"}`}
                            fallbackTitle={`اللوحة ${p.orderIndex}`}
                            fallbackSubtitle="بانتظار الرسم"
                          />
                        </div>
                        <div className="p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-ink tabular-nums">
                              لوحة {p.orderIndex}
                            </span>
                            <span
                              className={
                                p.approvalStatus === "approved"
                                  ? "text-emerald-700 dark:text-emerald-400 font-medium"
                                  : "text-amber-700 dark:text-amber-400 font-medium"
                              }
                            >
                              {p.approvalStatus === "approved" ? "معتمدة" : "مرشحة"}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted line-clamp-2">{p.action}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Panel Interactive Composer */}
                {selectedPanel && compiledPrompt && (
                  <div className="xl:col-span-8 space-y-5">
                    {/* Live Preview with Separate Lettering Bubbles */}
                    <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-base font-semibold text-ink tabular-nums">
                            اللوحة {selectedPanel.orderIndex} · {selectedPanel.shotType}
                          </h3>
                          <p className="text-xs text-muted font-mono-tabular mt-0.5">
                            seed: {selectedPanel.seed} · {selectedPanel.workflowVersion} · {selectedPanel.modelUsed}
                            {selectedPanel.adapterUsed ? ` (${selectedPanel.adapterUsed})` : ""}
                            {selectedPanel.imageSha256 ? ` · sha256: ${selectedPanel.imageSha256.slice(0, 10)}…` : ""}
                            {selectedPanel.ragCitations && selectedPanel.ragCitations.length > 0
                              ? ` · RAG: ${selectedPanel.ragCitations.length}`
                              : ""}
                          </p>
                          {selectedPanel.imageUrl && typeof selectedPanel.identityLockKept === "boolean" && (
                            <p
                              className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border ${
                                selectedPanel.identityLockKept
                                  ? "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25"
                                  : "text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/25"
                              }`}
                            >
                              {selectedPanel.identityLockKept ? (
                                <>
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>
                                    مرجع بصري متصل ({selectedPanel.referenceCountUsed ?? 0} صور · {selectedPanel.referenceModeUsed || "ref"})
                                  </span>
                                </>
                              ) : (
                                <>
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>
                                    وصف نصي فقط — لم تُمرَّر صور مرجعية ({selectedPanel.referenceModeUsed || "text-only"})
                                  </span>
                                </>
                              )}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleRequestImagePreview(selectedPanel.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            {busyAction === "image-preview" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            <span>توليد عبر مزود الصور</span>
                          </button>
                          <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>رفع صورة</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadPanelImage(selectedPanel.id, f);
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? {
                                        ...p,
                                        approvalStatus:
                                          p.approvalStatus === "approved"
                                            ? "pending"
                                            : "approved",
                                      }
                                    : p,
                                ),
                              }))
                            }
                            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                              selectedPanel.approvalStatus === "approved"
                                ? "bg-emerald-700 text-white"
                                : "border border-line-strong text-ink hover:bg-subtle"
                            }`}
                          >
                            {selectedPanel.approvalStatus === "approved"
                              ? "معتمدة"
                              : "اعتماد اللوحة"}
                          </button>
                          <button
                            type="button"
                            aria-label="حذف اللوحة"
                            onClick={() => {
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.filter((p) => p.id !== selectedPanel.id),
                              }));
                              setSelectedPanelId("");
                              onNotify("حُذفت اللوحة من الفصل.");
                            }}
                            className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Image Stage + Rough.js FX + Perfect-Freehand Ink (Advanced Mode) */}
                      {!isQuickMode && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-paper px-3 py-2 rounded-lg border border-line">
                          <label className="flex items-center gap-2">
                            <span className="text-muted">مؤثر مانغا (Rough.js):</span>
                            <select
                              value={selectedPanel.mangaEffect || "none"}
                              onChange={(e) =>
                                updateChapter((ch) => ({
                                  ...ch,
                                  panels: ch.panels.map((p) =>
                                    p.id === selectedPanel.id
                                      ? { ...p, mangaEffect: e.target.value as MangaEffectKind }
                                      : p,
                                  ),
                                }))
                              }
                              className="px-2 py-1 bg-sheet border border-line rounded text-ink"
                            >
                              <option value="none">بدون مؤثر</option>
                              <option value="speed-radial">خطوط تركيز شعاعية</option>
                              <option value="speed-vertical">خطوط سرعة عمودية</option>
                              <option value="impact-burst">انفجار حركي</option>
                              <option value="dark-frame">إطار حبر درامي</option>
                              <option value="screentone">تظليل نقاط تون</option>
                            </select>
                          </label>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInkMode((v) => !v)}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded border cursor-pointer ${
                                inkMode
                                  ? "bg-accent text-white dark:text-slate-950 border-accent font-medium"
                                  : "border-line-strong text-ink hover:bg-subtle"
                              }`}
                            >
                              <PenTool className="w-3 h-3" />
                              <span>{inkMode ? "إيقاف فرشاة الحبر" : "فرشاة حبر حرة"}</span>
                            </button>
                            {inkMode && (
                              <div className="flex items-center gap-1 px-1">
                                {["#0b0f19", "#ffffff", "#e11d48", "#f59e0b"].map((hex) => (
                                  <button
                                    key={hex}
                                    type="button"
                                    aria-label={`لون الحبر ${hex}`}
                                    onClick={() => setInkColor(hex)}
                                    style={{ background: hex }}
                                    className={`w-4 h-4 rounded-full border cursor-pointer ${
                                      inkColor === hex ? "ring-2 ring-accent border-white" : "border-slate-500"
                                    }`}
                                  />
                                ))}
                              </div>
                            )}
                            {(selectedPanel.inkStrokes?.length || 0) > 0 && (
                              <>
                                <button
                                  type="button"
                                  title="تراجع عن آخر ضربة حبر"
                                  onClick={() =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? { ...p, inkStrokes: (p.inkStrokes || []).slice(0, -1) }
                                          : p,
                                      ),
                                    }))
                                  }
                                  className="flex items-center gap-1 px-2 py-1 border border-line-strong rounded text-ink hover:bg-subtle cursor-pointer"
                                >
                                  <Undo2 className="w-3 h-3" />
                                  <span>تراجع</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id ? { ...p, inkStrokes: [] } : p,
                                      ),
                                    }))
                                  }
                                  className="px-2 py-1 text-muted hover:text-red-700 cursor-pointer"
                                >
                                  مسح الحبر
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      <div
                        ref={stageRef}
                        onPointerMove={(e) => {
                          if (!dragRef.current || !stageRef.current) return;
                          const rect = stageRef.current.getBoundingClientRect();
                          if (dragRef.current.mode === "tail") {
                            const tx = Math.max(4, Math.min(96, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
                            const ty = Math.max(4, Math.min(96, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
                            updateBubble(selectedPanel.id, dragRef.current.bubbleId, {
                              tailTargetX: tx,
                              tailTargetY: ty,
                            });
                            return;
                          }
                          const dxPct = ((e.clientX - dragRef.current.startX) / rect.width) * 100;
                          const dyPct = ((e.clientY - dragRef.current.startY) / rect.height) * 100;
                          const nextX = Math.max(1, Math.min(82, Math.round(dragRef.current.origX + dxPct)));
                          const nextY = Math.max(1, Math.min(90, Math.round(dragRef.current.origY + dyPct)));
                          updateBubble(selectedPanel.id, dragRef.current.bubbleId, {
                            xPercent: nextX,
                            yPercent: nextY,
                          });
                        }}
                        onPointerUp={() => {
                          dragRef.current = null;
                        }}
                        onPointerLeave={() => {
                          dragRef.current = null;
                        }}
                        className={`relative rounded-lg overflow-hidden border border-line bg-subtle select-none mx-auto ${
                          selectedPanel.panelFormat === "portrait"
                            ? "aspect-[3/4] max-w-[460px]"
                            : selectedPanel.panelFormat === "square"
                              ? "aspect-square max-w-[480px]"
                              : selectedPanel.panelFormat === "wide"
                                ? "aspect-[16/9] w-full"
                                : selectedPanel.panelFormat === "splash"
                                  ? "aspect-[5/12] max-w-[430px]"
                                  : selectedPanel.panelFormat === "tall"
                                    ? "aspect-[1/2] max-w-[460px]"
                                    : `${resolveChapterSize(chapter.standardSize).aspectClass} max-w-[460px]`
                        }`}
                      >
                        <SafeImage
                          src={selectedPanel.imageUrl}
                          alt={`معاينة اللوحة ${selectedPanel.orderIndex}`}
                          className={`w-full h-full object-cover ${selectedPanel.characterIds.length === 1 ? "object-top" : "object-center"} pointer-events-none`}
                          fallbackTitle={`اللوحة ${selectedPanel.orderIndex} جاهزة للرسم`}
                          fallbackSubtitle={selectedPanel.action}
                        />
                        <MangaEffectsLayer
                          effect={selectedPanel.mangaEffect}
                          inkStrokes={selectedPanel.inkStrokes}
                          seed={selectedPanel.seed}
                        />
                        <ComicalPanelOverlay
                          bubbles={selectedPanel.bubbles}
                          theme="dark"
                          interactive={!inkMode}
                          onBubblePointerDown={(b, e) => {
                            if (inkMode) return;
                            e.stopPropagation();
                            dragRef.current = {
                              bubbleId: b.id,
                              mode: "move",
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: b.xPercent,
                              origY: b.yPercent,
                            };
                          }}
                          onBubbleTailPointerDown={(b, e) => {
                            if (inkMode) return;
                            e.stopPropagation();
                            dragRef.current = {
                              bubbleId: b.id,
                              mode: "tail",
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: b.tailTargetX ?? b.xPercent,
                              origY: b.tailTargetY ?? b.yPercent,
                            };
                          }}
                        />
                        {inkMode && (
                          <PanelInkPad
                            color={inkColor}
                            size={7}
                            onAddStroke={(stroke) => {
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? { ...p, inkStrokes: [...(p.inkStrokes || []), stroke] }
                                    : p,
                                ),
                              }));
                            }}
                          />
                        )}
                      </div>

                      {/* Identity & Reference Lock Controls for This Panel */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-paper p-3.5 rounded-lg border border-line">
                        <label className="block">
                          <span className="text-muted">الموقع المربوط (Environment Lock)</span>
                          <select
                            value={selectedPanel.environmentId}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? { ...p, environmentId: e.target.value }
                                    : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                          >
                            {project.environments.map((env) => (
                              <option key={env.id} value={env.id}>
                                {env.name} ({env.versionTag})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-muted">الزي المقفل (Outfit Lock)</span>
                          <select
                            value={selectedPanel.outfitId || ""}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? { ...p, outfitId: e.target.value || undefined }
                                    : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                          >
                            <option value="">تلقائي حسب الشخصيات</option>
                            {project.outfits.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label} ({o.versionTag})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-muted">شكل اللوحة (إيقاع المانهوا)</span>
                          <select
                            value={selectedPanel.panelFormat || "vertical"}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? {
                                        ...p,
                                        panelFormat: e.target.value as StoryboardPanel["panelFormat"],
                                      }
                                    : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                          >
                            <option value="vertical">حسب مقاس الفصل (عمودي)</option>
                            <option value="tall">شريط مانهوا طويل (1:2)</option>
                            <option value="splash">شريط مانهوا ممتد جدًا (5:12)</option>
                            <option value="portrait">صفحة مانهوا (3:4)</option>
                            <option value="square">مربع درامي (1:1)</option>
                            <option value="wide">عريض سينمائي (16:9)</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-muted">الفاصل بعد اللوحة (Gutter)</span>
                          <select
                            value={selectedPanel.gutterAfter || "normal"}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? {
                                        ...p,
                                        gutterAfter: e.target.value as StoryboardPanel["gutterAfter"],
                                      }
                                    : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                          >
                            <option value="none">متصل بلا فاصل</option>
                            <option value="tight">فاصل ضيق</option>
                            <option value="normal">إيقاع عادي</option>
                            <option value="dramatic">صمت درامي طويل</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-muted">حشود ومارة الخلفية (Background Extras)</span>
                          <select
                            value={selectedPanel.backgroundExtras ?? ""}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? {
                                        ...p,
                                        backgroundExtras: (e.target.value || undefined) as StoryboardPanel["backgroundExtras"],
                                      }
                                    : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                          >
                            <option value="">
                              حسب المكان الافتراضي (
                              {(() => {
                                const envDefault =
                                  project.environments.find((ev) => ev.id === selectedPanel.environmentId)
                                    ?.defaultExtras || "none";
                                if (envDefault === "silhouetted-pedestrians") return "مارة مظللون";
                                if (envDefault === "busy-street-market") return "سوق نشط";
                                if (envDefault === "patrolling-guards") return "دورية حراس";
                                if (envDefault === "tavern-guild-patrons") return "رواد نقابة/حانة";
                                if (envDefault === "scholars-alchemists") return "باحثون وعلماء";
                                if (envDefault === "distant-battle-troops") return "تشكيلات جنود";
                                return "خالٍ من المارة";
                              })()}
                              )
                            </option>
                            <option value="none">مشهد منعزل (دون مارة أو حشود)</option>
                            <option value="silhouetted-pedestrians">مارة مظللون يمشون في الشارع (مانهوا كورية)</option>
                            <option value="busy-street-market">سوق نشط وباعة ومتسوقون في العمق</option>
                            <option value="patrolling-guards">دورية حراس بالدروع والرماح</option>
                            <option value="tavern-guild-patrons">رواد نقابة / حانة في الظلال</option>
                            <option value="scholars-alchemists">مساعدو أبحاث وعلماء بمختبر</option>
                            <option value="distant-battle-troops">تشكيلات جنود ورايات قتال في الأفق</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-muted">حالة تآكل الزي (Outfit Wear)</span>
                          <select
                            value={selectedPanel.outfitWearCondition || "pristine"}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? {
                                        ...p,
                                        outfitWearCondition: e.target.value as StoryboardPanel["outfitWearCondition"],
                                      }
                                    : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                          >
                            <option value="pristine">نقي ومكوي وجديد (Pristine)</option>
                            <option value="battle-damaged">ممزق ومكافح بالقتال (Battle-Damaged)</option>
                            <option value="ash-stained">ملطخ بالرماد وغبار الفحم (Ash-Stained)</option>
                            <option value="stealth-hooded">رداء تسلل مقنع داكن (Stealth-Hooded)</option>
                          </select>
                        </label>
                        <label className="block md:col-span-2">
                          <span className="text-muted">القاعدة الدرامية أو قانون العالم المؤثر في اللوحة (اختياري)</span>
                          <input
                            type="text"
                            value={selectedPanel.scientificPrinciple || ""}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id
                                    ? { ...p, scientificPrinciple: e.target.value }
                                    : p,
                                ),
                              }))
                            }
                            placeholder="مثال: قانون ثمن القوة، قيد اجتماعي أو سياسي، أو قاعدة بيئية/علمية إن كان العمل خيالاً علمياً..."
                            className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink text-xs focus:outline-none focus:border-accent"
                          />
                        </label>
                        {(() => {
                          const envForAngle = project.environments.find(
                            (ev) => ev.id === selectedPanel.environmentId,
                          );
                          const activeAngle = resolveEnvironmentAngleForPanel(
                            selectedPanel.shotType,
                            selectedPanel.cameraAngle,
                            selectedPanel.blockingAxis,
                            selectedPanel.action,
                            selectedPanel.environmentAngle,
                          );
                          const angleLabel =
                            activeAngle === "reverse"
                              ? "عكسية (Reverse)"
                              : activeAngle === "depth"
                                ? "عمق (Depth)"
                                : "تأسيسية (Establishing)";
                          const hasCropped = Boolean(envForAngle?.referenceAngles?.[activeAngle]);
                          return (
                            <>
                              <label className="block">
                                <span className="text-muted">زاوية مرجع الموقع</span>
                                <select
                                  value={selectedPanel.environmentAngle || "auto"}
                                  onChange={(e) =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? {
                                              ...p,
                                              environmentAngle: e.target
                                                .value as StoryboardPanel["environmentAngle"],
                                            }
                                          : p,
                                      ),
                                    }))
                                  }
                                  className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                                >
                                  <option value="auto">تلقائي حسب اللقطة ({angleLabel})</option>
                                  <option value="establishing">تأسيسية رئيسية (Establishing)</option>
                                  <option value="reverse">زاوية عكسية (Reverse 180°)</option>
                                  <option value="depth">عمق / امتداد المكان (Depth)</option>
                                </select>
                                <span className="block mt-1 text-[11px] text-muted">
                                  الزاوية المستخدمة: {angleLabel} ·{" "}
                                  {hasCropped
                                    ? "نسخة مقسمة جاهزة"
                                    : envForAngle?.referenceUrl
                                      ? "سيتم القص تلقائيًا وقت التوليد"
                                      : "بدون صورة مرجعية"}
                                </span>
                              </label>
                              <label className="block">
                                <span className="text-muted">توجيه وضعية الجسد (Pose Directive)</span>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={selectedPanel.poseDirective || ""}
                                  onChange={(e) =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? { ...p, poseDirective: e.target.value }
                                          : p,
                                      ),
                                    }))
                                  }
                                  placeholder="e.g. Leaning forward over the cracked tile, weight on right knee"
                                  className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink text-xs font-mono-tabular focus:outline-none focus:border-accent"
                                />
                              </label>
                              <label className="block md:col-span-2">
                                <span className="text-muted">حركة اليدين والغرض (Hands & Props)</span>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={selectedPanel.handAndPropAction || ""}
                                  onChange={(e) =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? { ...p, handAndPropAction: e.target.value }
                                          : p,
                                      ),
                                    }))
                                  }
                                  placeholder="e.g. Right hand gripping brass lantern; left hand braced against iron railing"
                                  className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink text-xs font-mono-tabular focus:outline-none focus:border-accent"
                                />
                                {compiledPrompt?.repeatedPoseWarning && (
                                  <span className="block mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                                    تنبيه اتساق: {compiledPrompt.repeatedPoseWarning}
                                  </span>
                                )}
                              </label>
                            </>
                          );
                        })()}
                        <div className="md:col-span-2 flex flex-wrap items-center gap-3">
                          <span className="text-muted">الشخصيات المقفلة في اللوحة:</span>
                          {project.characters.map((c) => {
                            const checked = selectedPanel.characterIds.includes(c.id);
                            return (
                              <label key={c.id} className="inline-flex items-center gap-1.5 cursor-pointer text-ink">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? {
                                              ...p,
                                              characterIds: checked
                                                ? p.characterIds.filter((id) => id !== c.id)
                                                : [...p.characterIds, c.id],
                                            }
                                          : p,
                                      ),
                                    }))
                                  }
                                  className="accent-accent"
                                />
                                <span>{c.canonicalName}</span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="md:col-span-2 bg-sheet border border-line rounded-lg p-3 space-y-2.5">
                          {(() => {
                            const orderedPanels = chapter.panels
                              .slice()
                              .sort((a, b) => a.orderIndex - b.orderIndex);
                            const pIdx = orderedPanels.findIndex((p) => p.id === selectedPanel.id);
                            const prevPan = pIdx > 0 ? orderedPanels[pIdx - 1] : null;
                            const nextPan = pIdx >= 0 && pIdx < orderedPanels.length - 1 ? orderedPanels[pIdx + 1] : null;
                            const viewMatch = resolveTurnaroundAngleLabel(
                              selectedPanel.shotType,
                              selectedPanel.cameraAngle,
                              selectedPanel.blockingAxis,
                            );
                            return (
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line text-[11px] text-muted">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span>
                                    السابقة:{" "}
                                    <strong className="text-ink font-medium tabular-nums">
                                      {prevPan ? `لوحة ${prevPan.orderIndex}` : "بداية الفصل"}
                                    </strong>
                                  </span>
                                  <span aria-hidden="true">←</span>
                                  <span>
                                    الزاوية المرجعية المختارة:{" "}
                                    <strong className="text-accent font-semibold">
                                      {viewMatch.labelAr}
                                    </strong>
                                  </span>
                                  <span aria-hidden="true">→</span>
                                  <span>
                                    التالية:{" "}
                                    <strong className="text-ink font-medium tabular-nums">
                                      {nextPan ? `لوحة ${nextPan.orderIndex}` : "خاتمة مشوّقة"}
                                    </strong>
                                  </span>
                                </div>
                                {prevPan?.resultingState && (
                                  <span className="truncate max-w-xs text-muted">
                                    الموروث: {prevPan.resultingState}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              مراجع الصور المربوطة وقت توليد الصور (تُقص تلقائيًا للزاوية المناسبة)
                            </span>
                            <span className="text-[11px] text-muted">
                              تُرسل صور الشخصيات والموقع تلقائيًا عند التوليد
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {selectedPanel.characterIds.map((cid) => {
                              const chRef = project.characters.find((c) => c.id === cid);
                              if (!chRef) return null;
                              const entType = inferEntityType(
                                chRef.canonicalName,
                                chRef.role,
                                chRef.entityType,
                                chRef.visualFixed.ageLook,
                              );
                              const entLabel =
                                entType === "dragon"
                                  ? "تنين"
                                  : entType === "spirit"
                                    ? "طيف"
                                    : entType === "creature"
                                      ? "مخلوق"
                                      : null;
                              return (
                                <div
                                  key={chRef.id}
                                  className="flex items-center gap-2 px-2 py-1 rounded border border-line bg-paper"
                                >
                                  {chRef.portraitUrl && (
                                    <img
                                      src={chRef.portraitUrl}
                                      alt={chRef.canonicalName}
                                      className="w-6 h-6 rounded object-cover object-top border border-line"
                                    />
                                  )}
                                  <span className="font-medium text-ink">
                                    {chRef.canonicalName}
                                    {entLabel && (
                                      <span className="text-[10px] text-accent font-normal mr-1">
                                        ({entLabel})
                                      </span>
                                    )}
                                    :
                                  </span>
                                  <span className={chRef.portraitUrl ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}>
                                    {chRef.portraitUrl
                                      ? (chRef.sheetLayout || "turnaround-4") !== "portrait"
                                        ? "ورقة زوايا مربوطة"
                                        : "صورة مرجعية مربوطة"
                                      : "وصف نصي فقط"}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={generatingPortraitCharId !== null || generatingEnvRefId !== null || busyAction !== null}
                                    onClick={() => void handleGenerateCharacterPortrait(chRef.id)}
                                    className="px-1.5 py-0.5 text-[10px] font-medium border border-line-strong text-accent rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                                  >
                                    {generatingPortraitCharId === chRef.id
                                      ? "جاري..."
                                      : chRef.portraitUrl
                                        ? "إعادة توليد"
                                        : "توليد ورقة زوايا"}
                                  </button>
                                </div>
                              );
                            })}
                            {(() => {
                              const envRef = project.environments.find(
                                (e) => e.id === selectedPanel.environmentId,
                              );
                              if (!envRef) return null;
                              const activeEnvAngle = resolveEnvironmentAngleForPanel(
                                selectedPanel.shotType,
                                selectedPanel.cameraAngle,
                                selectedPanel.blockingAxis,
                                selectedPanel.action,
                                selectedPanel.environmentAngle,
                              );
                              const activeEnvAngleLabel =
                                activeEnvAngle === "reverse"
                                  ? "عكسية"
                                  : activeEnvAngle === "depth"
                                    ? "عمق"
                                    : "تأسيسية";
                              const envThumbUrl =
                                envRef.referenceAngles?.[activeEnvAngle] || envRef.referenceUrl;
                              return (
                                <div className="flex items-center gap-2 px-2 py-1 rounded border border-line bg-paper">
                                  {envThumbUrl && (
                                    <img
                                      src={envThumbUrl}
                                      alt={`${envRef.name} — ${activeEnvAngleLabel}`}
                                      className="w-6 h-6 rounded object-cover border border-line"
                                    />
                                  )}
                                  <span className="font-medium text-ink">{envRef.name}:</span>
                                  <span className={envRef.referenceUrl ? "text-emerald-700 dark:text-emerald-400" : "text-muted"}>
                                    {envRef.referenceUrl
                                      ? envRef.referenceAngles?.[activeEnvAngle]
                                        ? `زاوية ${activeEnvAngleLabel} مقسمة`
                                        : `مرجع الموقع (${activeEnvAngleLabel})`
                                      : "وصف معماري نصي"}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={generatingPortraitCharId !== null || generatingEnvRefId !== null || busyAction !== null}
                                    onClick={() => void handleGenerateEnvRef(envRef.id)}
                                    className="px-1.5 py-0.5 text-[10px] font-medium border border-line-strong text-accent rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                                  >
                                    {generatingEnvRefId === envRef.id
                                      ? "جاري..."
                                      : envRef.referenceUrl
                                        ? "إعادة توليد"
                                        : "توليد صورة الموقع"}
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        {!isQuickMode && (
                          <>
                            <label className="block">
                              <span className="text-muted">البذرة الثابتة (Seed Lock)</span>
                              <div className="flex items-center gap-1.5 mt-1">
                                <input
                                  type="number"
                                  value={selectedPanel.seed}
                                  onChange={(e) =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? { ...p, seed: Number(e.target.value) || 1 }
                                          : p,
                                      ),
                                    }))
                                  }
                                  className="w-full px-2 py-1 font-mono-tabular bg-sheet border border-line rounded text-ink"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? {
                                              ...p,
                                              seed: Math.floor(Math.random() * 900000) + 100000,
                                            }
                                          : p,
                                      ),
                                    }))
                                  }
                                  className="px-2 py-1 border border-line-strong rounded hover:bg-subtle whitespace-nowrap cursor-pointer"
                                >
                                  جديد
                                </button>
                              </div>
                            </label>
                            <label className="block">
                              <span className="text-muted">تطبيق قاعدة من موسوعة الحركة والكاميرا</span>
                              <select
                                value=""
                                onChange={(e) => {
                                  const rule = project.motionRules.find((r) => r.id === e.target.value);
                                  if (!rule) return;
                                  updateChapter((ch) => ({
                                    ...ch,
                                    panels: ch.panels.map((p) =>
                                      p.id === selectedPanel.id
                                        ? {
                                            ...p,
                                            shotType: `${rule.shotName} (${rule.framingCode})`,
                                            cameraAngle: rule.cameraAngle,
                                            blockingAxis: rule.axisRule,
                                          }
                                        : p,
                                    ),
                                  }));
                                  onNotify(`طُبقت قاعدة «${rule.shotName}» على اللوحة ${selectedPanel.orderIndex}.`);
                                }}
                                className="w-full mt-1 px-2 py-1.5 bg-sheet border border-line rounded text-ink"
                              >
                                <option value="">اختر قاعدة كاميرا/حركة لتطبيقها...</option>
                                {project.motionRules.map((rule) => (
                                  <option key={rule.id} value={rule.id}>
                                    [{rule.framingCode}] {rule.shotName} — {rule.cameraAngle}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block md:col-span-2">
                              <span className="text-muted">زاوية الكاميرا ومحور الحركة</span>
                              <input
                                type="text"
                                value={selectedPanel.cameraAngle}
                                onChange={(e) =>
                                  updateChapter((ch) => ({
                                    ...ch,
                                    panels: ch.panels.map((p) =>
                                      p.id === selectedPanel.id
                                        ? { ...p, cameraAngle: e.target.value }
                                        : p,
                                    ),
                                  }))
                                }
                                className="w-full mt-1 px-2 py-1 bg-sheet border border-line rounded text-ink"
                              />
                            </label>
                          </>
                        )}
                        <label className="block md:col-span-2">
                          <span className="text-muted">الفعل المرئي الواحد في اللوحة</span>
                          <input
                            type="text"
                            value={selectedPanel.action}
                            onChange={(e) =>
                              updateChapter((ch) => ({
                                ...ch,
                                panels: ch.panels.map((p) =>
                                  p.id === selectedPanel.id ? { ...p, action: e.target.value } : p,
                                ),
                              }))
                            }
                            className="w-full mt-1 px-2 py-1 bg-sheet border border-line rounded text-ink"
                          />
                        </label>
                      </div>

                      {/* Editable Bubble Controls */}
                      <div className="pt-3 border-t border-line space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold text-ink">
                            طبقة الحوار والفقاعات (اسحب مباشرة فوق اللوحة أو عدّل أدناه)
                          </h4>
                          <button
                            type="button"
                            onClick={() => {
                              triggerFileDownload(
                                `${project.id}-ch${chapter.number}-panel${selectedPanel.orderIndex}.svg`,
                                buildPanelSvg(selectedPanel, chapter),
                                "image/svg+xml;charset=utf-8",
                              );
                              onNotify("تم تنزيل اللوحة كاملة مع الفقاعات العربية كملف SVG.");
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>تنزيل اللوحة SVG</span>
                          </button>
                        </div>

                        <div className="space-y-2">
                          {selectedPanel.bubbles.map((b) => (
                            <div
                              key={b.id}
                              className="p-3 bg-paper border border-line rounded-lg space-y-2"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-accent">
                                  {BUBBLE_LABEL[b.kind]}
                                </span>
                                <input
                                  type="text"
                                  value={b.text}
                                  onChange={(e) =>
                                    updateBubble(selectedPanel.id, b.id, {
                                      text: e.target.value,
                                    })
                                  }
                                  className="flex-1 min-w-[180px] px-2.5 py-1 text-xs bg-sheet border border-line rounded text-ink"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateChapter((ch) => ({
                                      ...ch,
                                      panels: ch.panels.map((p) =>
                                        p.id === selectedPanel.id
                                          ? {
                                              ...p,
                                              bubbles: p.bubbles.filter(
                                                (x) => x.id !== b.id,
                                              ),
                                            }
                                          : p,
                                      ),
                                    }))
                                  }
                                  aria-label="حذف الفقاعة"
                                  className="p-1 text-muted hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-3 text-[11px] text-muted">
                                <label className="flex items-center gap-2">
                                  <span>أفقي</span>
                                  <input
                                    type="range"
                                    min={2}
                                    max={70}
                                    value={b.xPercent}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        xPercent: Number(e.target.value),
                                      })
                                    }
                                    className="w-full accent-accent"
                                  />
                                </label>
                                <label className="flex items-center gap-2">
                                  <span>رأسي</span>
                                  <input
                                    type="range"
                                    min={2}
                                    max={82}
                                    value={b.yPercent}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        yPercent: Number(e.target.value),
                                      })
                                    }
                                    className="w-full accent-accent"
                                  />
                                </label>
                                <label className="flex items-center gap-2">
                                  <span>العرض</span>
                                  <input
                                    type="range"
                                    min={18}
                                    max={84}
                                    value={b.widthPercent}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        widthPercent: Number(e.target.value),
                                      })
                                    }
                                    className="w-full accent-accent"
                                  />
                                </label>
                              </div>
                              <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted pt-2 border-t border-line/60">
                                {b.kind === "speech" && (
                                  <>
                                    <label className="flex items-center gap-1">
                                      <span>الشكل</span>
                                      <select
                                        value={b.bubbleStyle || "classic"}
                                        onChange={(e) =>
                                          updateBubble(selectedPanel.id, b.id, {
                                            bubbleStyle: e.target.value as DialogueBubble["bubbleStyle"],
                                          })
                                        }
                                        className="px-1.5 py-0.5 bg-sheet border border-line rounded text-ink"
                                      >
                                        <option value="classic">كلاسيكي ناعم</option>
                                        <option value="shout">صرخة / انفعال</option>
                                        <option value="whisper">همس متقطع</option>
                                        <option value="electronic">صدى / تقني</option>
                                        <option value="dark">داكن درامي</option>
                                      </select>
                                    </label>
                                    <label className="flex items-center gap-1">
                                      <span>الذيل</span>
                                      <select
                                        value={b.tail || "none"}
                                        onChange={(e) =>
                                          updateBubble(selectedPanel.id, b.id, {
                                            tail: e.target.value as DialogueBubble["tail"],
                                          })
                                        }
                                        className="px-1.5 py-0.5 bg-sheet border border-line rounded text-ink"
                                      >
                                        <option value="none">بدون</option>
                                        <option value="right">أسفل يمين</option>
                                        <option value="center">أسفل وسط</option>
                                        <option value="left">أسفل يسار</option>
                                        <option value="top-right">أعلى يمين</option>
                                        <option value="top-left">أعلى يسار</option>
                                      </select>
                                    </label>
                                  </>
                                )}
                                <label className="flex items-center gap-1">
                                  <span>اللون</span>
                                  <select
                                    value={b.palette || "auto"}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        palette: e.target.value as DialogueBubble["palette"],
                                      })
                                    }
                                    className="px-1.5 py-0.5 bg-sheet border border-line rounded text-ink"
                                  >
                                    <option value="auto">تلقائي</option>
                                    <option value="amber">عنبر ذهبي</option>
                                    <option value="crimson">قرمزي ناري</option>
                                    <option value="ice">جليدي أزرق</option>
                                    <option value="ink">حبر ليلي</option>
                                    <option value="parchment">رق دافئ</option>
                                  </select>
                                </label>
                                <label className="flex items-center gap-1">
                                  <span>الخط</span>
                                  <select
                                    value={
                                      b.fontFamily ||
                                      (b.kind === "sfx" ? "sfx" : b.kind === "narration" ? "serif" : "comic")
                                    }
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        fontFamily: e.target.value as DialogueBubble["fontFamily"],
                                      })
                                    }
                                    className="px-1.5 py-0.5 bg-sheet border border-line rounded text-ink"
                                  >
                                    <option value="comic">كوميكس (Alexandria)</option>
                                    <option value="serif">أدبي (Amiri)</option>
                                    <option value="sfx">مؤثر قوي (Lalezar)</option>
                                  </select>
                                </label>
                                <label className="flex items-center gap-1">
                                  <span>الحجم</span>
                                  <select
                                    value={b.fontSize || "md"}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        fontSize: e.target.value as DialogueBubble["fontSize"],
                                      })
                                    }
                                    className="px-1.5 py-0.5 bg-sheet border border-line rounded text-ink"
                                  >
                                    <option value="sm">صغير</option>
                                    <option value="md">متوسط</option>
                                    <option value="lg">كبير</option>
                                  </select>
                                </label>
                                <label className="flex items-center gap-1.5">
                                  <span className="tabular-nums">ميل {b.rotation ?? (b.kind === "sfx" ? -7 : 0)}°</span>
                                  <input
                                    type="range"
                                    min={-18}
                                    max={18}
                                    value={b.rotation ?? (b.kind === "sfx" ? -7 : 0)}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        rotation: Number(e.target.value),
                                      })
                                    }
                                    className="w-16 accent-accent"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(b.showSpeaker)}
                                    onChange={(e) =>
                                      updateBubble(selectedPanel.id, b.id, {
                                        showSpeaker: e.target.checked,
                                      })
                                    }
                                    className="accent-accent"
                                  />
                                  <span>إظهار المتحدث</span>
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>

                        <form onSubmit={handleAddBubble} className="flex flex-wrap gap-2">
                          <select
                            value={newBubbleKind}
                            onChange={(e) =>
                              setNewBubbleKind(
                                e.target.value as DialogueBubble["kind"],
                              )
                            }
                            className="px-2.5 py-1.5 text-xs bg-paper border border-line rounded text-ink"
                          >
                            <option value="speech">حوار</option>
                            <option value="narration">سرد</option>
                            <option value="thought">فكرة</option>
                            <option value="sfx">مؤثر صوتي</option>
                          </select>
                          <input
                            type="text"
                            value={newBubbleSpeaker}
                            onChange={(e) => setNewBubbleSpeaker(e.target.value)}
                            placeholder="المتحدث"
                            className="w-24 px-2.5 py-1.5 text-xs bg-paper border border-line rounded text-ink"
                          />
                          <input
                            type="text"
                            value={newBubbleText}
                            onChange={(e) => setNewBubbleText(e.target.value)}
                            placeholder="نص الفقاعة الجديدة..."
                            className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs bg-paper border border-line rounded text-ink"
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                          >
                            إضافة فقاعة
                          </button>
                        </form>
                      </div>
                    </div>

                    {/* Canonical Prompt Compiler (Advanced Mode) */}
                    {!isQuickMode && (
                      <div className="bg-sheet border border-line rounded-xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg">
                            <button
                              type="button"
                              onClick={() => setAdapterTab("text")}
                              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                                adapterTab === "text"
                                  ? "bg-sheet text-ink shadow-sm"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              المواصفة المعيارية
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdapterTab("comfy")}
                              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                                adapterTab === "comfy"
                                  ? "bg-sheet text-ink shadow-sm"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              ComfyUI JSON
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdapterTab("openai")}
                              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                                adapterTab === "openai"
                                  ? "bg-sheet text-ink shadow-sm"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              OpenAI Adapter
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                triggerFileDownload(
                                  `${project.id}-identity-pack.json`,
                                  buildModelSwitchPack(project),
                                  "application/json;charset=utf-8",
                                );
                                onNotify("تم تنزيل حزمة ثبات الهوية والسكربتات القابلة للنقل بين أي نموذج.");
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>حزمة ثبات الهوية</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  adapterTab === "text"
                                    ? compiledPrompt.structuredText
                                    : adapterTab === "comfy"
                                      ? compiledPrompt.comfyWorkflowJson
                                      : compiledPrompt.openaiPayloadJson,
                                )
                              }
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>نسخ الوصف</span>
                            </button>
                          </div>
                        </div>

                        {lockHash && (
                          <p className="text-[11px] text-muted">
                            بصمة ثبات الهوية والسكربت (SHA-256):{" "}
                            <span className="font-mono-tabular text-ink">{lockHash}…</span>
                            {" · "}تبقى مطابقة تمامًا مهما بدّلت نموذج النص أو الصورة طالما لم تعدّل الموسوعة أو اللوحة.
                          </p>
                        )}

                        <pre
                          dir="ltr"
                          className="p-4 text-[11px] leading-relaxed font-mono-tabular bg-paper border border-line rounded-lg text-ink overflow-x-auto max-h-64 whitespace-pre-wrap"
                        >
                          {adapterTab === "text"
                            ? compiledPrompt.structuredText
                            : adapterTab === "comfy"
                              ? compiledPrompt.comfyWorkflowJson
                              : compiledPrompt.openaiPayloadJson}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStageTab("draft")}
                className="px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
              >
                → الرجوع للمسودة والتدقيق
              </button>
              {onOpenReader && (
                <button
                  type="button"
                  onClick={onOpenReader}
                  className="px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer whitespace-nowrap"
                >
                  ← التالي: معاينة الفصل في القارئ
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
