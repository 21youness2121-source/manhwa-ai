import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Monitor,
  Smartphone,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ASSET_COVER_CH1 } from "../data/seedProject";
import { resolveChapterSize } from "../lib/promptCompiler";
import type { ChapterStandardSize, StoryboardPanel, StudioProject } from "../types/studio";
import { ComicalPanelOverlay } from "./ComicalPanelOverlay";
import { MangaEffectsLayer } from "./MangaEffectsLayer";
import { SafeImage } from "./SafeImage";

interface ReaderViewProps {
  project: StudioProject;
}

type ReadMode = "vertical" | "paged";
type DirectionMode = "rtl" | "ltr";
type CanvasTheme = "white" | "dark" | "sepia";
type InkFinish = "native" | "naver-cool" | "dramatic-ink" | "manga-halftone";

function getArtFilterClass(finish: InkFinish): string {
  switch (finish) {
    case "naver-cool":
      return "contrast-[1.06] saturate-[0.9] brightness-[0.97]";
    case "dramatic-ink":
      return "contrast-[1.2] saturate-[0.82] brightness-[0.94]";
    case "manga-halftone":
      return "grayscale contrast-[1.32] brightness-[1.04]";
    case "native":
    default:
      return "";
  }
}

type StripHeightPreset = "auto" | "tall-1-2" | "splash-5-12" | "standard-9-16";

function getPanelAspectClass(
  format?: StoryboardPanel["panelFormat"],
  chapterSize?: ChapterStandardSize,
  heightPreset: StripHeightPreset = "auto",
): string {
  if (heightPreset === "tall-1-2" && (!format || format === "vertical" || format === "tall" || format === "splash")) {
    return "aspect-[1/2]";
  }
  if (heightPreset === "splash-5-12" && (!format || format === "vertical" || format === "tall" || format === "splash")) {
    return "aspect-[5/12]";
  }
  if (heightPreset === "standard-9-16" && (!format || format === "vertical" || format === "tall" || format === "splash")) {
    return "aspect-[9/16]";
  }
  switch (format) {
    case "tall":
      return "aspect-[1/2]";
    case "splash":
      return "aspect-[5/12]";
    case "portrait":
      return "aspect-[3/4]";
    case "square":
      return "aspect-square";
    case "wide":
      return "aspect-[16/9]";
    case "vertical":
    default:
      return resolveChapterSize(chapterSize).aspectClass;
  }
}

function getGutterClass(gutter?: StoryboardPanel["gutterAfter"]): string {
  switch (gutter) {
    case "none":
      return "mt-0";
    case "tight":
      return "mt-2";
    case "dramatic":
      return "mt-20";
    case "normal":
    default:
      return "mt-8";
  }
}

function getCanvasColors(theme: CanvasTheme) {
  if (theme === "dark") {
    return {
      bg: "bg-[#0a0d12]",
      text: "text-slate-100",
      muted: "text-slate-400",
      frameBorder: "border-slate-800",
      dividerVia: "via-slate-700/70",
    };
  }
  if (theme === "sepia") {
    return {
      bg: "bg-[#f7f1e3]",
      text: "text-[#2c2218]",
      muted: "text-[#6b5a45]",
      frameBorder: "border-[#dfd3bc]",
      dividerVia: "via-[#b8a58a]/60",
    };
  }
  return {
    bg: "bg-white",
    text: "text-slate-900",
    muted: "text-slate-500",
    frameBorder: "border-slate-200",
    dividerVia: "via-slate-300",
  };
}

function renderPanelBubbles(panel: StoryboardPanel, theme: CanvasTheme) {
  return <ComicalPanelOverlay bubbles={panel.bubbles} theme={theme} />;
}

export function ReaderView({ project }: ReaderViewProps) {
  const chaptersWithPanels = project.chapters.filter((c) => c.panels.length > 0);
  const [selectedChapterId, setSelectedChapterId] = useState(
    chaptersWithPanels[0]?.id || project.chapters[0]?.id || "",
  );

  useEffect(() => {
    const firstWithPanels = project.chapters.find((c) => c.panels.length > 0);
    setSelectedChapterId(firstWithPanels?.id || project.chapters[0]?.id || "");
  }, [project.id]);
  const [mode, setMode] = useState<ReadMode>("vertical");
  const [dirMode, setDirMode] = useState<DirectionMode>("rtl");
  const [canvasTheme, setCanvasTheme] = useState<CanvasTheme>("dark");
  const [inkFinish, setInkFinish] = useState<InkFinish>("naver-cool");
  const [stripHeight, setStripHeight] = useState<StripHeightPreset>("auto");
  const [mobileFrame, setMobileFrame] = useState(false);
  const [showDrafts, setShowDrafts] = useState(true);
  const [publicPreview, setPublicPreview] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);

  const chapterIndex = project.chapters.findIndex((c) => c.id === selectedChapterId);
  const chapter =
    (chapterIndex >= 0 ? project.chapters[chapterIndex] : project.chapters[0]) || null;
  const effectiveChapterCover =
    chapter?.coverImageUrl &&
    !(project.seriesCoverUrl && chapter.coverImageUrl === ASSET_COVER_CH1)
      ? chapter.coverImageUrl
      : project.seriesCoverUrl || chapter?.coverImageUrl || null;
  const nextChapter =
    chapter && chapterIndex >= 0 && chapterIndex < project.chapters.length - 1
      ? project.chapters[chapterIndex + 1]
      : null;

  const panels = chapter
    ? chapter.panels.filter(
        (p) => (publicPreview ? true : showDrafts) || p.approvalStatus === "approved",
      )
    : [];

  const storageKey = `sifr-read-pos-${project.id}-${chapter?.id}`;

  useEffect(() => {
    if (!chapter) return;
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const idx = Number(saved);
      if (!Number.isNaN(idx) && idx >= 0 && idx < panels.length) {
        setPageIdx(idx);
        return;
      }
    }
    setPageIdx(0);
  }, [storageKey, chapter, panels.length]);

  useEffect(() => {
    if (!chapter) return;
    localStorage.setItem(storageKey, String(pageIdx));
  }, [pageIdx, storageKey, chapter]);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      if (max <= 0) {
        setScrollPct(100);
        return;
      }
      setScrollPct(Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100))));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mode, selectedChapterId, panels.length]);

  const activePanel = panels[pageIdx] || panels[0];
  const theme = getCanvasColors(canvasTheme);

  const handleNextPage = () => setPageIdx((i) => Math.min(panels.length - 1, i + 1));
  const handlePrevPage = () => setPageIdx((i) => Math.max(0, i - 1));

  const handleJumpChapter = (chId: string) => {
    setSelectedChapterId(chId);
    setPageIdx(0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-[calc(100vh-120px)]">
      {/* Thin Sticky Reading Progress Bar */}
      <div className="sticky top-0 z-30 h-1 w-full bg-subtle/60 backdrop-blur-sm">
        <div
          className="h-full bg-accent transition-[width] duration-150"
          style={{
            width: `${
              mode === "paged" && panels.length > 0
                ? Math.round(((pageIdx + 1) / panels.length) * 100)
                : scrollPct
            }%`,
          }}
        />
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6 pb-4">
        {/* Compact Reader Bar */}
        <div className="bg-sheet border border-line rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-5 h-5 text-accent shrink-0" />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold text-ink leading-tight truncate">
                {publicPreview
                  ? `${project.title} — قراءة الفصل`
                  : "القارئ الداخلي"}
              </h1>
              {!publicPreview && (
                <p className="text-[11px] text-muted truncate tabular-nums">
                  {panels.length} لوحة متسلسلة · يحفظ موضع القراءة
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={chapter?.id || ""}
              onChange={(e) => handleJumpChapter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-paper border border-line-strong rounded-md text-ink"
            >
              {project.chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  الفصل {c.number}: {c.title}
                  {!publicPreview ? ` (${c.status === "canon" ? "معتمد" : "مسودة"})` : ""}
                </option>
              ))}
            </select>

            {/* Reading Mode */}
            <div className="flex items-center gap-0.5 p-0.5 bg-subtle rounded-lg">
              <button
                type="button"
                onClick={() => setMode("vertical")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  mode === "vertical"
                    ? "bg-sheet text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                ويب تون عمودي
              </button>
              <button
                type="button"
                onClick={() => setMode("paged")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  mode === "paged"
                    ? "bg-sheet text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                صفحات مانهوا
              </button>
            </div>

            {/* Canvas Background Theme */}
            <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg" title="خلفية صفحة القراءة">
              {(
                [
                  { id: "dark", label: "ليلي", swatch: "bg-[#0a0d12] border-slate-500" },
                  { id: "white", label: "أبيض", swatch: "bg-white border-slate-300" },
                  { id: "sepia", label: "ورقي", swatch: "bg-[#f7f1e3] border-[#c4b192]" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCanvasTheme(t.id)}
                  aria-label={`خلفية ${t.label}`}
                  className={`flex items-center gap-1 px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    canvasTheme === t.id
                      ? "bg-sheet text-ink shadow-sm font-medium"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full border ${t.swatch}`} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* Unified Artist Color Grade & Halftone Ink Finish */}
            <select
              value={inkFinish}
              onChange={(e) => setInkFinish(e.target.value as InkFinish)}
              title="فلتر توحيد الألوان والحبر عبر كل اللوحات"
              aria-label="توحيد نمط الألوان والحبر"
              className="px-2 py-1.5 text-[11px] bg-paper border border-line-strong rounded-md text-ink cursor-pointer"
            >
              <option value="naver-cool">مانهوا موحّدة (Naver Tone)</option>
              <option value="native">أصلي بدون فلتر</option>
              <option value="dramatic-ink">حبر درامي عالي التباين</option>
              <option value="manga-halftone">مانغا حبر + هالفتون</option>
            </select>

            {mode === "vertical" && (
              <select
                value={stripHeight}
                onChange={(e) => setStripHeight(e.target.value as StripHeightPreset)}
                title="طول لوحة المانهوا العمودية"
                aria-label="طول لوحة المانهوا"
                className="px-2 py-1.5 text-[11px] bg-paper border border-line-strong rounded-md text-ink cursor-pointer"
              >
                <option value="auto">ارتفاع الفصل ({resolveChapterSize(chapter?.standardSize).width}×{resolveChapterSize(chapter?.standardSize).height})</option>
                <option value="tall-1-2">طول مانهوا طويل (1:2)</option>
                <option value="splash-5-12">طول مانهوا ممتد جدًا (5:12)</option>
                <option value="standard-9-16">عمودي قياسي (9:16)</option>
              </select>
            )}

            {/* Direction (for paged mode) */}
            {mode === "paged" && (
              <div className="flex items-center gap-0.5 p-0.5 bg-subtle rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirMode("rtl")}
                  className={`px-2 py-1 text-xs font-medium rounded cursor-pointer ${
                    dirMode === "rtl" ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
                  }`}
                >
                  RTL
                </button>
                <button
                  type="button"
                  onClick={() => setDirMode("ltr")}
                  className={`px-2 py-1 text-xs font-medium rounded cursor-pointer ${
                    dirMode === "ltr" ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
                  }`}
                >
                  LTR
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileFrame((m) => !m)}
              title={mobileFrame ? "عرض سطح المكتب" : "معاينة شاشة الهاتف"}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
            >
              {mobileFrame ? (
                <Monitor className="w-3.5 h-3.5" />
              ) : (
                <Smartphone className="w-3.5 h-3.5" />
              )}
              <span>{mobileFrame ? "حاسوب" : "هاتف"}</span>
            </button>

            <button
              type="button"
              onClick={() => setPublicPreview((p) => !p)}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                publicPreview
                  ? "bg-accent text-white dark:text-slate-950 border-accent"
                  : "border-line-strong text-ink hover:bg-subtle"
              }`}
            >
              {publicPreview ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>{publicPreview ? "إنهاء معاينة النشر" : "وضع القارئ العام"}</span>
            </button>

            {!publicPreview && (
              <label className="flex items-center gap-1.5 text-xs text-muted cursor-pointer whitespace-nowrap px-1">
                <input
                  type="checkbox"
                  checked={showDrafts}
                  onChange={(e) => setShowDrafts(e.target.checked)}
                  className="accent-accent"
                />
                <span>المسودات</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Full-Bleed Reading Canvas */}
      <div className={`${theme.bg} ${theme.text} transition-colors duration-200 py-8 px-3`}>
        <div
          dir={dirMode}
          className={`mx-auto transition-all duration-200 ${
            mobileFrame
              ? `max-w-[390px] border-x border-y ${theme.frameBorder} rounded-[28px] overflow-hidden shadow-2xl ${theme.bg}`
              : mode === "vertical"
                ? "max-w-[720px]"
                : "max-w-[600px]"
          }`}
        >
          {/* Full-Bleed 2:3 Episode Cover Banner */}
          {chapter && effectiveChapterCover && (
            <div className="relative w-full aspect-[2/3] overflow-hidden mb-10">
              <SafeImage
                src={effectiveChapterCover}
                alt={`غلاف الفصل ${chapter.number}: ${chapter.title}`}
                className="w-full h-full object-cover scale-[1.02]"
                fallbackTitle={`الفصل ${chapter.number}`}
                fallbackSubtitle={chapter.title}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-black/85 pointer-events-none" />
              <div dir="rtl" className="absolute top-6 inset-x-6 text-center text-white space-y-1.5 drop-shadow">
                <p className="text-xs tracking-wide opacity-90">{project.title}</p>
                <p className="font-display text-4xl md:text-5xl font-bold leading-tight">
                  {chapter.title}
                </p>
                <p className="text-xs opacity-85 tabular-nums">
                  الفصل {chapter.number} · {chapter.arcName}
                </p>
              </div>
              <div dir="rtl" className="absolute bottom-6 inset-x-6 text-center text-white/90 space-y-1">
                <p className="text-xs leading-relaxed">
                  {mode === "vertical"
                    ? "مرّر للأسفل لقراءة الحلقة كاملة"
                    : "انتقل بين الصفحات بالأسهم"}
                </p>
              </div>
            </div>
          )}

          {/* Header if chapter has no cover */}
          {chapter && !effectiveChapterCover && (
            <div dir="rtl" className={`text-center py-8 px-4 mb-6 border-b ${theme.frameBorder}`}>
              <p className={`text-xs ${theme.muted}`}>{project.title} · {chapter.arcName}</p>
              <h2 className="font-display text-3xl font-bold mt-1">
                الفصل {chapter.number}: {chapter.title}
              </h2>
            </div>
          )}

          {panels.length === 0 ? (
            <div
              dir="rtl"
              className={`border ${theme.frameBorder} rounded-xl p-12 text-center space-y-2 mx-2`}
            >
              <p className="text-sm font-medium">لا توجد لوحات جاهزة للعرض في هذا الفصل.</p>
              <p className={`text-xs ${theme.muted}`}>
                {publicPreview
                  ? "لم تُعتمد لوحات منشورة لهذا الفصل بعد."
                  : "تأكد من تفعيل «المسودات» أو إنشاء لوحات Storyboard من تبويب «الفصول واللوحات»."}
              </p>
            </div>
          ) : mode === "vertical" ? (
            /* Authentic Seamless Vertical Webtoon Strip */
            <div>
              {panels.map((p, idx) => {
                const isFirst = idx === 0;
                const prevGutter = idx > 0 ? panels[idx - 1].gutterAfter : "none";
                const gutterClass = isFirst ? "" : getGutterClass(prevGutter);
                const aspectClass = getPanelAspectClass(p.panelFormat, chapter?.standardSize, stripHeight);
                const objectPos = p.characterIds.length === 1 ? "object-top" : "object-center";
                return (
                  <div key={p.id} className={gutterClass}>
                    {!isFirst && prevGutter === "dramatic" && (
                      <div className="flex items-center justify-center pb-5">
                        <div className={`w-px h-8 bg-gradient-to-b from-transparent ${theme.dividerVia} to-transparent`} />
                      </div>
                    )}
                    <div className={`relative w-full overflow-hidden ${aspectClass}`}>
                      <SafeImage
                        src={p.imageUrl}
                        alt={`لوحة ${p.orderIndex}`}
                        className={`w-full h-full object-cover ${objectPos} transition-all duration-200 ${getArtFilterClass(inkFinish)}`}
                        fallbackTitle={`اللوحة ${p.orderIndex}`}
                        fallbackSubtitle={p.action}
                      />
                      {inkFinish === "manga-halftone" && (
                        <div
                          className="absolute inset-0 pointer-events-none opacity-25 mix-blend-multiply"
                          style={{
                            backgroundImage:
                              "radial-gradient(circle, rgba(10,12,18,0.9) 1px, transparent 1.25px)",
                            backgroundSize: "5px 5px",
                          }}
                        />
                      )}
                      {/* Subtle webtoon edge blend without clipping artwork height */}
                      {canvasTheme === "dark" && (
                        <>
                          <div className="absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-[#0a0d12]/45 to-transparent pointer-events-none" />
                          <div className="absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-[#0a0d12]/55 to-transparent pointer-events-none" />
                        </>
                      )}
                      <MangaEffectsLayer
                        effect={p.mangaEffect}
                        inkStrokes={p.inkStrokes}
                        seed={p.seed}
                      />
                      {renderPanelBubbles(p, canvasTheme)}
                      {!publicPreview && p.approvalStatus !== "approved" && (
                        <span
                          dir="rtl"
                          className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-medium bg-black/65 text-amber-200 rounded"
                        >
                          مسودة · لوحة {p.orderIndex}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Tall Framed Portrait Comic Page Mode */
            activePanel && (
              <div className="space-y-5 px-2">
                <div
                  className={`relative w-full overflow-hidden border-2 ${
                    canvasTheme === "dark" ? "border-slate-700" : "border-slate-900"
                  } shadow-xl ${getPanelAspectClass(activePanel.panelFormat, chapter?.standardSize, stripHeight)}`}
                >
                  <SafeImage
                    src={activePanel.imageUrl}
                    alt={`صفحة ${pageIdx + 1}`}
                    className={`w-full h-full object-cover scale-[1.01] transition-all duration-200 ${getArtFilterClass(inkFinish)}`}
                    fallbackTitle={`اللوحة ${activePanel.orderIndex}`}
                    fallbackSubtitle={activePanel.action}
                  />
                  {inkFinish === "manga-halftone" && (
                    <div
                      className="absolute inset-0 pointer-events-none opacity-25 mix-blend-multiply"
                      style={{
                        backgroundImage:
                          "radial-gradient(circle, rgba(10,12,18,0.9) 1px, transparent 1.25px)",
                        backgroundSize: "5px 5px",
                      }}
                    />
                  )}
                  <MangaEffectsLayer
                    effect={activePanel.mangaEffect}
                    inkStrokes={activePanel.inkStrokes}
                    seed={activePanel.seed}
                  />
                  {renderPanelBubbles(activePanel, canvasTheme)}
                  {!publicPreview && (
                    <span
                      dir="rtl"
                      className="absolute bottom-2 left-2 px-2 py-0.5 text-[10px] font-medium bg-black/65 text-white rounded tabular-nums"
                    >
                      صفحة {pageIdx + 1} / {panels.length}
                      {activePanel.approvalStatus !== "approved" ? " · مسودة" : ""}
                    </span>
                  )}
                </div>

                <div
                  className={`flex items-center justify-between gap-4 border ${theme.frameBorder} rounded-lg px-4 py-3`}
                >
                  <button
                    type="button"
                    disabled={pageIdx === 0}
                    onClick={handlePrevPage}
                    className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium border ${theme.frameBorder} rounded hover:opacity-80 disabled:opacity-35 cursor-pointer`}
                  >
                    {dirMode === "rtl" ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronLeft className="w-4 h-4" />
                    )}
                    <span>السابقة</span>
                  </button>
                  <span className={`text-xs tabular-nums ${theme.muted}`}>
                    {pageIdx + 1} / {panels.length}
                  </span>
                  <button
                    type="button"
                    disabled={pageIdx >= panels.length - 1}
                    onClick={handleNextPage}
                    className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium border ${theme.frameBorder} rounded hover:opacity-80 disabled:opacity-35 cursor-pointer`}
                  >
                    <span>التالية</span>
                    {dirMode === "rtl" ? (
                      <ChevronLeft className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )
          )}

          {/* Cliffhanger Episode Footer */}
          {panels.length > 0 && (
            <div
              dir="rtl"
              className={`mt-14 pt-10 pb-8 px-4 border-t ${theme.frameBorder} text-center space-y-4`}
            >
              {nextChapter ? (
                <>
                  <p className={`text-xs ${theme.muted}`}>نهاية الفصل {chapter?.number}</p>
                  <p className="font-display text-2xl font-bold">
                    يتبع في الفصل {nextChapter.number}: {nextChapter.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleJumpChapter(nextChapter.id)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
                  >
                    <span>الانتقال إلى الفصل التالي</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <>
                  <p className="font-display text-2xl font-bold">انتهت العيّنة المنشورة</p>
                  <p className={`text-xs leading-relaxed ${theme.muted}`}>
                    {publicPreview
                      ? `شكرًا لقراءتك «${project.title}».`
                      : "يمكنك إضافة لوحات جديدة أو فصل جديد من تبويب «الفصول واللوحات»."}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
