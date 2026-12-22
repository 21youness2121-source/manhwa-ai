import {
  Check,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { isEligibleForRag } from "../lib/knowledgeRag";
import { RAG_DOMAIN_META } from "../lib/megaLegalCorpus";
import {
  buildHybridFusionBlueprint,
  buildStarterFusionSections,
  pickSurpriseFusionCombination,
} from "../lib/ragFusionEngine";
import type { KnowledgeWork, RagDomain, StudioProject } from "../types/studio";

interface RagFusionLabProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  onCreateChapterFromFusion?: (fusion: KnowledgeWork) => void;
}

export function RagFusionLab({
  project,
  onUpdateProject,
  onNotify,
  onCreateChapterFromFusion,
}: RagFusionLabProps) {
  const [selectedTextIds, setSelectedTextIds] = useState<string[]>([]);
  const [selectedVisualIds, setSelectedVisualIds] = useState<string[]>([]);
  const [domainFilter, setDomainFilter] = useState<RagDomain | "all">("all");
  const [customGoal, setCustomGoal] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [useAiEnhance, setUseAiEnhance] = useState(true);
  const [isFusing, setIsFusing] = useState(false);
  const [previewFusion, setPreviewFusion] = useState<KnowledgeWork | null>(null);

  const approvedLibrary = useMemo(
    () => project.knowledgeLibrary.filter((w) => isEligibleForRag(w)),
    [project.knowledgeLibrary],
  );

  const textPool = useMemo(() => {
    return approvedLibrary.filter((w) => {
      if (w.assetType === "fusion" || w.assetType === "image") return false;
      if (domainFilter === "all") return true;
      return w.domain === domainFilter;
    });
  }, [approvedLibrary, domainFilter]);

  const visualPool = useMemo(
    () =>
      approvedLibrary.filter(
        (w) => w.assetType === "image" || (w.assetType !== "fusion" && Boolean(w.imageDataUrl)),
      ),
    [approvedLibrary],
  );

  const savedFusions = useMemo(
    () => project.knowledgeLibrary.filter((w) => w.assetType === "fusion" && !w.revokedAt),
    [project.knowledgeLibrary],
  );

  const toggleText = (id: string) => {
    setSelectedTextIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-4),
    );
  };

  const toggleVisual = (id: string) => {
    setSelectedVisualIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-3),
    );
  };

  const handleSurpriseCombo = () => {
    const { textSources, visualSources } = pickSurpriseFusionCombination(approvedLibrary);
    setSelectedTextIds(textSources.map((t) => t.id));
    setSelectedVisualIds(visualSources.map((v) => v.id));
    if (textSources.length === 0 && visualSources.length === 0) {
      onNotify("فعّل موسوعة الـ RAG الشاملة أو اجلب صورًا أولًا لتجربة الدمج الذكي.", true);
      return;
    }
    const local = buildHybridFusionBlueprint({
      textSources,
      visualSources,
      customGoal: "ابتكار مزيج غير متوقع يجمع بين مجالين متباعدين",
    });
    setPreviewFusion(local.work);
    onNotify("تم اختيار مزيج متباين غير متوقع وتوليد مسودة قسم هجين جديد!");
  };

  const handleGenerateFusion = async () => {
    const textSources = approvedLibrary.filter((w) => selectedTextIds.includes(w.id));
    const visualSources = approvedLibrary.filter((w) => selectedVisualIds.includes(w.id));
    if (textSources.length === 0 && visualSources.length === 0) {
      onNotify("اختر مصدرًا نصيًا أو صورة مرجعية واحدة على الأقل للدمج.", true);
      return;
    }

    setIsFusing(true);
    try {
      let aiEnhanced:
        | {
            title?: string;
            novelRule?: string;
            lightingRule?: string;
            paletteMood?: string;
            chapterHook?: string;
            visualSequence?: string[];
          }
        | undefined;

      if (useAiEnhance) {
        try {
          const resp = await fetch("/api/knowledge/fuse", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              textSources: textSources.map((s) => ({
                title: s.title,
                excerptOrNotes: s.excerptOrNotes,
                domain: s.domain,
              })),
              visualSources: visualSources.map((s) => ({
                title: s.title,
                excerptOrNotes: s.excerptOrNotes,
                domain: s.domain,
              })),
              customGoal,
              providerId: project.selectedTextProviderId || "gemini-server",
            }),
          });
          if (resp.ok) {
            const json = await resp.json();
            if (json.fusion && typeof json.fusion === "object") {
              aiEnhanced = json.fusion;
            }
          }
        } catch {
          // Graceful deterministic fallback below
        }
      }

      const built = buildHybridFusionBlueprint({
        textSources,
        visualSources,
        customTitle,
        customGoal,
        aiEnhanced,
      });
      setPreviewFusion(built.work);
      onNotify(
        aiEnhanced
          ? "تم ابتكار القسم الهجين الجديد بمساعدة الذكاء الاصطناعي — جاهز للحفظ في الـ RAG."
          : "تم تركيب القسم الهجين الجديد محليًا بنجاح — جاهز للحفظ في الـ RAG.",
      );
    } finally {
      setIsFusing(false);
    }
  };

  const handleSavePreviewToRag = () => {
    if (!previewFusion) return;
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: [previewFusion, ...prev.knowledgeLibrary],
    }));
    onNotify(`تم حفظ القسم الهجين «${previewFusion.title}» وتفعيله فورًا داخل RAG الفصول والصور.`);
    setPreviewFusion(null);
    setSelectedTextIds([]);
    setSelectedVisualIds([]);
    setCustomGoal("");
    setCustomTitle("");
  };

  const handleSeedStarterFusions = () => {
    const starters = buildStarterFusionSections(project.knowledgeLibrary);
    if (starters.length === 0) {
      onNotify("فعّل الموسوعة الشاملة أولًا لتوليد الأقسام الهجينة التلقائية.", true);
      return;
    }
    const existingIds = new Set(project.knowledgeLibrary.map((k) => k.id));
    const fresh = starters.filter((s) => !existingIds.has(s.id));
    if (fresh.length === 0) {
      onNotify("الأقسام الهجينة الافتتاحية مضافة لديك بالفعل — جرّب «مزيج عبقري عشوائي»!");
      return;
    }
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: [...fresh, ...prev.knowledgeLibrary],
    }));
    onNotify(`تم توليد وإضافة ${fresh.length} أقسام هجينة مبتكرة مباشرة إلى مكتبة RAG.`);
  };

  const handleDeleteFusion = (id: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.filter((k) => k.id !== id),
    }));
    onNotify("تم حذف القسم الهجين من المكتبة.");
  };

  return (
    <div className="space-y-6">
      {/* Intro Hero */}
      <div className="bg-sheet border border-accent/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              مختبر الدمج الإبداعي (RAG Fusion Lab) — أقسام هجينة جديدة من القصص والصور
            </h2>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            اجمع بين كتب وقوانين من مجالات متباعدة (مثل <strong className="text-ink">المال × القتال</strong> أو{" "}
            <strong className="text-ink">العلم × التنانين</strong> أو{" "}
            <strong className="text-ink">الخداع × الإضاءة</strong>) مع صور CC0 حقيقية من مكتبتك، ليبتكر لك
            النظام <strong className="text-ink">قسمًا سرديًا وبصريًا جديدًا كليًا</strong> يُحفظ داخل RAG
            ويُغذّي كتابة الفصول وتوليد اللوحات تلقائيًا.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSurpriseCombo}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-line-strong bg-paper text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-accent" />
            <span>مزيج عبقري عشوائي</span>
          </button>
          <button
            type="button"
            onClick={handleSeedStarterFusions}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>توليد 3 أقسام مبتكرة فورًا</span>
          </button>
        </div>
      </div>

      {/* Combinator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Column 1: Story / Book / Domain Picker */}
        <div className="lg:col-span-6 bg-sheet border border-line rounded-xl p-4 space-y-3 flex flex-col max-h-[470px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              1) اختر مصادر القصص والمجالات ({selectedTextIds.length}/4)
            </h3>
            {selectedTextIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTextIds([])}
                className="text-[11px] text-muted hover:text-ink cursor-pointer"
              >
                مسح الاختيار
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 pb-1 border-b border-line">
            <button
              type="button"
              onClick={() => setDomainFilter("all")}
              className={`px-2 py-1 text-[11px] rounded border cursor-pointer whitespace-nowrap ${
                domainFilter === "all"
                  ? "bg-ink text-paper border-ink"
                  : "bg-paper text-muted border-line hover:text-ink"
              }`}
            >
              الكل
            </button>
            {(
              [
                "style_guide",
                "page_templates",
                "success",
                "horror",
                "craft",
                "motion",
                "lighting",
                "combat",
                "fantasy",
                "scifi",
                "study",
                "science",
                "deception",
                "economics",
              ] as RagDomain[]
            ).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDomainFilter(d)}
                className={`px-2 py-1 text-[11px] rounded border cursor-pointer whitespace-nowrap ${
                  domainFilter === d
                    ? "bg-ink text-paper border-ink"
                    : "bg-paper text-muted border-line hover:text-ink"
                }`}
              >
                {RAG_DOMAIN_META[d].shortLabel}
              </button>
            ))}
          </div>

          <div className="overflow-y-auto space-y-2 pr-1 flex-1">
            {textPool.length === 0 ? (
              <p className="text-xs text-muted py-8 text-center">
                لا توجد مصادر نصية معتمدة في هذا المجال بعد — اضغط «تعبئة شاملة للـ RAG» في التبويب الأول.
              </p>
            ) : (
              textPool.map((item) => {
                const active = selectedTextIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleText(item.id)}
                    className={`w-full text-right p-2.5 rounded-lg border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? "border-accent bg-accent/10 text-ink"
                        : "border-line bg-paper hover:bg-subtle/60 text-ink"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold line-clamp-1">{item.title}</p>
                      <p className="text-[11px] text-muted line-clamp-1">
                        {item.domain ? RAG_DOMAIN_META[item.domain]?.shortLabel : "مرجع"} ·{" "}
                        {item.creator}
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                        active ? "bg-accent border-accent text-white dark:text-slate-950" : "border-line-strong"
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Column 2: Visual / Image References Picker */}
        <div className="lg:col-span-6 bg-sheet border border-line rounded-xl p-4 space-y-3 flex flex-col max-h-[470px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              2) اختر مراجع الصور والإضاءة ({selectedVisualIds.length}/3)
            </h3>
            {selectedVisualIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedVisualIds([])}
                className="text-[11px] text-muted hover:text-ink cursor-pointer"
              >
                مسح الاختيار
              </button>
            )}
          </div>

          <div className="overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5 pr-1 flex-1">
            {visualPool.length === 0 ? (
              <div className="col-span-full flex flex-col items-center justify-center py-10 text-center space-y-2">
                <ImageIcon className="w-7 h-7 text-muted" />
                <p className="text-xs text-muted max-w-xs">
                  لا توجد صور CC0 في المكتبة بعد — ارجع لتبويب «المكتبة الشاملة» واضغط «تعبئة شاملة (كتب + صور CC0 حقيقية)».
                </p>
              </div>
            ) : (
              visualPool.map((item) => {
                const active = selectedVisualIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleVisual(item.id)}
                    className={`group text-right rounded-lg border overflow-hidden transition-all cursor-pointer flex flex-col ${
                      active
                        ? "border-accent ring-1 ring-accent bg-accent/10"
                        : "border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <div className="h-24 w-full bg-subtle relative overflow-hidden">
                      {item.imageDataUrl ? (
                        <img
                          src={item.imageDataUrl}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted">
                          <ImageIcon className="w-5 h-5" />
                        </div>
                      )}
                      {active && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-accent text-white dark:text-slate-950 flex items-center justify-center shadow">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="p-2 space-y-0.5">
                      <p className="text-[11px] font-medium text-ink line-clamp-1">{item.title}</p>
                      <p className="text-[10px] text-muted line-clamp-1">
                        {item.domain ? RAG_DOMAIN_META[item.domain]?.shortLabel : "صورة"} ·{" "}
                        {item.sourceKind === "met" ? "Met CC0" : item.sourceKind === "cleveland" ? "Cleveland CC0" : "مرجع"}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Fusion Controls */}
      <div className="bg-sheet border border-line rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-muted mb-1">اسم مقترح للقسم الهجين (اختياري)</label>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="اتركه فارغًا ليبتكره النظام..."
            className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          />
        </div>
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-muted mb-1">هدف الدمج الإبداعي (اختياري)</label>
          <input
            type="text"
            value={customGoal}
            onChange={(e) => setCustomGoal(e.target.value)}
            placeholder="مثال: معركة تنين تُحسم بديون النقابة وبانكسار الضوء..."
            className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          />
        </div>
        <div className="md:col-span-4 flex flex-wrap items-center justify-end gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-muted cursor-pointer px-2.5 py-2 border border-line rounded-md bg-paper">
            <input
              type="checkbox"
              checked={useAiEnhance}
              onChange={(e) => setUseAiEnhance(e.target.checked)}
              className="accent-accent"
            />
            <span>تحسين ذكي بالـ AI</span>
          </label>
          <button
            type="button"
            disabled={isFusing}
            onClick={() => void handleGenerateFusion()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {isFusing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
            <span>ابتكار قسم هجين جديد</span>
          </button>
        </div>
      </div>

      {/* Live Preview of Newly Synthesized Hybrid Section */}
      {previewFusion && previewFusion.fusionMeta && (
        <div className="bg-sheet border-2 border-accent rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              {previewFusion.imageDataUrl && (
                <img
                  src={previewFusion.imageDataUrl}
                  alt={previewFusion.title}
                  className="w-24 h-24 rounded-lg object-cover border border-line shrink-0"
                />
              )}
              <div className="space-y-1.5 min-w-0">
                <p className="text-[11px] font-semibold text-accent">
                  مسودة قسم هجين جديد جاهز للدمج ({previewFusion.fusionMeta.domainLabels.join(" × ")})
                </p>
                <h3 className="font-display text-xl font-bold text-ink">{previewFusion.title}</h3>
                <p className="text-xs text-muted">
                  المصادر المُدمجة: {previewFusion.fusionMeta.sourceTitles.slice(0, 4).join(" + ")}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSavePreviewToRag}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>اعتماد وحفظ في RAG</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewFusion(null)}
                className="px-3 py-2 text-xs border border-line-strong text-muted hover:text-ink rounded-md cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-paper border border-line rounded-lg p-3.5 space-y-1">
              <p className="font-semibold text-ink">قانون العالم والسرد الجديد</p>
              <p className="text-muted leading-relaxed">{previewFusion.fusionMeta.novelRule}</p>
            </div>
            <div className="bg-paper border border-line rounded-lg p-3.5 space-y-1">
              <p className="font-semibold text-ink">لغة الإضاءة والتكوين</p>
              <p className="text-muted leading-relaxed">{previewFusion.fusionMeta.lightingRule}</p>
              {previewFusion.fusionMeta.paletteMood && (
                <p className="text-[11px] text-accent pt-1">الألوان: {previewFusion.fusionMeta.paletteMood}</p>
              )}
            </div>
            <div className="bg-paper border border-line rounded-lg p-3.5 space-y-1 md:col-span-2">
              <p className="font-semibold text-ink">خطاف افتتاحي جاهز (Cold Open)</p>
              <p className="text-ink/90 leading-relaxed">{previewFusion.fusionMeta.chapterHook}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink">تسلسل 3 نبضات بصرية جاهزة للوحات</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {previewFusion.fusionMeta.visualSequence.map((beat, i) => (
                <div key={i} className="bg-paper border border-line rounded-lg p-3 text-[11px] text-muted leading-relaxed">
                  {beat}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Saved Hybrid Sections Gallery */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">
            أقسامك الهجينة المبتكرة والمفعّلة داخل الـ RAG ({savedFusions.length})
          </h3>
        </div>
        {savedFusions.length === 0 ? (
          <div className="bg-sheet border border-dashed border-line-strong rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-ink">لم تحفظ أي قسم هجين بعد</p>
            <p className="text-xs text-muted">
              اضغط «توليد 3 أقسام مبتكرة فورًا» أو «مزيج عبقري عشوائي» لتبتكر أول قسم هجين خاص بك.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedFusions.map((f) => (
              <article
                key={f.id}
                className="bg-sheet border border-line rounded-xl overflow-hidden flex flex-col justify-between"
              >
                {f.imageDataUrl && (
                  <div className="h-32 bg-subtle overflow-hidden">
                    <img
                      src={f.imageDataUrl}
                      alt={f.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold text-accent">
                      {f.fusionMeta?.domainLabels?.join(" × ") || "قسم هجين"}
                    </p>
                    <h4 className="text-sm font-bold text-ink leading-snug">{f.title}</h4>
                    <p className="text-xs text-muted leading-relaxed line-clamp-3">
                      {f.fusionMeta?.novelRule || f.excerptOrNotes}
                    </p>
                    {f.fusionMeta?.chapterHook && (
                      <p className="text-[11px] text-ink/90 bg-paper border border-line rounded-md p-2 line-clamp-2">
                        {f.fusionMeta.chapterHook}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                    {onCreateChapterFromFusion ? (
                      <button
                        type="button"
                        onClick={() => onCreateChapterFromFusion(f)}
                        className="px-2.5 py-1 text-[11px] font-medium bg-ink text-paper rounded hover:opacity-90 cursor-pointer"
                      >
                        استخدام في فصل جديد
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-400">مفعّل في RAG</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteFusion(f.id)}
                      className="p-1.5 text-muted hover:text-rose-600 cursor-pointer"
                      aria-label="حذف القسم الهجين"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
