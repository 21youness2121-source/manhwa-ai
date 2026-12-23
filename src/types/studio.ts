export type StudioTab = "overview" | "bible" | "workspace" | "automation" | "reader" | "library";

export type BibleSubTab = "story" | "characters" | "outfits" | "environments" | "motion";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export type FactStatus = "proposed" | "approved" | "locked" | "deprecated";

export type RightsStatus = "pending" | "approved" | "restricted" | "rejected" | "revoked";

export interface DiscoveryAnswers {
  format: string;
  primaryGenre: string;
  secondaryGenres: string;
  audience: string;
  rating: string;
  tone: string;
  centralQuestion: string;
  protagonistGoalAndFlaw: string;
  worldTwist: string;
  avoids: string;
  lengthPlan: string;
  endingPreference: string;
}

export interface OutlineBeat {
  id: string;
  stageLabel: string;
  summary: string;
  turningPoint: string;
  status: ApprovalStatus;
}

export interface Synopsis {
  logline: string;
  premise: string;
  dramaticPromise: string;
  emotionalCore: string;
  distinctivePoints: string[];
  openQuestions: string[];
  endingNote: string;
  status: ApprovalStatus;
}

export interface WorldFact {
  id: string;
  category: string;
  fact: string;
  validFromChapter: number;
  validToChapter: number | null;
  status: FactStatus;
  sourceNote: string;
}

export interface KnowledgeRule {
  id: string;
  secretOrFact: string;
  knownFromChapter: number | null; // null means character still does NOT know
  forbiddenPhraseHint?: string;
}

export type CharacterEntityType = "human" | "dragon" | "creature" | "spirit";

export type CharacterGender = "male" | "female";

export interface CharacterEntry {
  id: string;
  canonicalName: string;
  aliases: string[];
  entityType?: CharacterEntityType;
  gender?: CharacterGender;
  primaryGarment?: string;
  primaryColorHex?: string;
  role: string;
  externalGoal: string;
  internalNeed: string;
  flaw: string;
  voiceNotes: string;
  visualFixed: {
    ageLook: string;
    build: string;
    faceAndEyes: string;
    hair: string;
    marks: string;
    palette: string;
  };
  exclusions: string[];
  portraitUrl: string | null;
  portraitUpdatedAt?: string;
  sheetLayout?: "turnaround-4" | "turnaround-3-expr" | "portrait";
  referenceApproved: boolean;
  referenceVersion: string;
  knowledgeMatrix: KnowledgeRule[];
  currentInjuries: string;
  currentItems: string;
  lockedFields: string[];
}

export interface OutfitVersion {
  id: string;
  characterId: string;
  label: string;
  versionTag: string;
  validFromChapter: number;
  validToChapter: number | null;
  garmentCategory?: string;
  primaryColorHex?: string;
  frontDesc: string;
  backDesc: string;
  materialsAndColors: string;
  conditionState: string;
}

export interface EnvironmentSpatialZones {
  foreground: string;
  midground: string;
  background: string;
}

export type EnvironmentAngleKey = "establishing" | "reverse" | "depth";

export type EnvironmentAngleChoice = "auto" | EnvironmentAngleKey;

export interface EnvironmentReferenceAngles {
  establishing?: string | null;
  reverse?: string | null;
  depth?: string | null;
  splitAt?: string;
}

export interface EnvironmentEntry {
  id: string;
  name: string;
  versionTag: string;
  compassLayout: string;
  landmarks: string;
  lightingDefault: string;
  weatherAndTime: string;
  materialsAndPalette: string;
  stateChanges: string;
  spatialZones?: EnvironmentSpatialZones;
  movementPaths?: string;
  elevationAndScale?: string;
  sheetMode?: "single-establishing" | "multi-angle-sheet";
  sheetModeReason?: string;
  englishDesc?: string;
  defaultExtras?: BackgroundExtras;
  referenceUrl: string | null;
  referenceUpdatedAt?: string;
  referenceAngles?: EnvironmentReferenceAngles;
}

export interface ShotMotionRule {
  id: string;
  shotName: string;
  framingCode: string;
  cameraAngle: string;
  narrativeUse: string;
  axisRule: string;
  bodyMechanics?: string;
  lensAndDepth?: string;
  continuityRule?: string;
}

export interface ChapterScenePlan {
  id: string;
  title: string;
  locationName: string;
  timeOfDay: string;
  clockTime?: string;
  entryTransition?: string;
  requiredProps?: string[];
  causalLink?: string;
  charactersInScene: string[];
  conflict: string;
  outcomeShift: string;
  panelBudget?: number;
}

export interface ChapterPlan {
  version: number;
  objective: string;
  arcFunction: string;
  closingHook: string;
  allowedReveals: string[];
  continuityRequirements: string[];
  scenes: ChapterScenePlan[];
  approvalStatus: ApprovalStatus;
  updatedAt: string;
}

export interface ChapterRevision {
  id: string;
  revisionNumber: number;
  text: string;
  recapAfter: string;
  createdAt: string;
  updatedAt?: string;
  sourceLabel: string;
  providerRunId: string | null;
  approvalStatus: ApprovalStatus;
  note: string;
  ragCitations?: { workId: string; title: string; licenseName: string }[];
}

export interface DialogueBubble {
  id: string;
  kind: "speech" | "thought" | "narration" | "sfx";
  speaker: string;
  text: string;
  xPercent: number; // 0-100 from left
  yPercent: number; // 0-100 from top
  widthPercent: number;
  tail?: "none" | "left" | "right" | "center" | "top-left" | "top-right";
  tailTargetX?: number; // 0-100 panel-relative aim point for interactive Comical-JS tail
  tailTargetY?: number; // 0-100 panel-relative aim point for interactive Comical-JS tail
  fontSize?: "sm" | "md" | "lg";
  showSpeaker?: boolean;
  bubbleStyle?: "classic" | "shout" | "whisper" | "electronic" | "dark";
  palette?: "auto" | "amber" | "crimson" | "ice" | "ink" | "parchment";
  fontFamily?: "comic" | "serif" | "sfx";
  rotation?: number; // -20 to 20 degrees
}

export type MangaEffectKind =
  | "none"
  | "speed-radial"
  | "speed-vertical"
  | "dark-frame"
  | "impact-burst"
  | "screentone";

export interface FreehandInkStroke {
  id: string;
  path: string; // SVG path generated by perfect-freehand
  color: string;
  opacity?: number;
}

export type BackgroundExtras =
  | "none"
  | "silhouetted-pedestrians"
  | "busy-street-market"
  | "patrolling-guards"
  | "tavern-guild-patrons"
  | "scholars-alchemists"
  | "distant-battle-troops";

export type OutfitWearCondition =
  | "pristine"
  | "battle-damaged"
  | "ash-stained"
  | "stealth-hooded";

export interface ChapterPlanBeat {
  id: string;
  chapterNumber: number;
  title: string;
  plotBeat: string;
  worldRuleApplied?: string;
  transitionIn: string;
  transitionOut: string;
  locked?: boolean;
  editedLocally?: boolean;
}

export interface StoryArc {
  id: string;
  arcNumber: number;
  seasonNumber?: number;
  name: string;
  chapterRange: [number, number];
  scientificOrWorldRule: string;
  majorEvents: string[];
  climaxAndHook: string;
  transitionFromPrev?: string;
  transitionToNext?: string;
  locked?: boolean;
  chapters?: ChapterPlanBeat[];
}

export type PanelQualityAuditCategory =
  | "face"
  | "outfit"
  | "physics"
  | "landmarks"
  | "hands";

export interface PanelQualityAuditIssue {
  category: PanelQualityAuditCategory;
  severity: "high" | "medium" | "low";
  messageAr: string;
}

export interface PanelQualityAudit {
  verdict: "pass" | "warn" | "fail";
  score: number;
  checkedAt: string;
  summaryAr: string;
  issues: PanelQualityAuditIssue[];
  retryBoostHint?: string;
}

export interface StoryboardPanel {
  id: string;
  sceneIndex: number;
  orderIndex: number;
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
  imageUrl: string | null;
  imageUpdatedAt?: string;
  panelFormat?: "vertical" | "tall" | "splash" | "portrait" | "square" | "wide";
  gutterAfter?: "none" | "tight" | "normal" | "dramatic";
  mangaEffect?: MangaEffectKind;
  inkStrokes?: FreehandInkStroke[];
  seed: number;
  modelUsed: string;
  workflowVersion: string;
  approvalStatus: ApprovalStatus;
  imageSha256?: string;
  ragCitations?: string[];
  bubbles: DialogueBubble[];
  backgroundExtras?: BackgroundExtras;
  outfitWearCondition?: OutfitWearCondition;
  scientificPrinciple?: string;
  environmentAngle?: EnvironmentAngleChoice;
  poseDirective?: string;
  handAndPropAction?: string;
  qualityAudit?: PanelQualityAudit;
  retryBoostHint?: string;
  referenceModeUsed?: "multimodal-ref" | "multi-ref-edit" | "ipadapter" | "image-edit" | "prompt-fallback" | "text-only";
  referenceCountUsed?: number;
  identityLockKept?: boolean;
  adapterUsed?: string;
  focalYPercent?: number;
  youtubeLayoutOverride?: "ambient" | "spread-2" | "spread-3" | "focal-crop" | "scroll-pan";
}

export interface ChapterSnapshot {
  id: string;
  chapterId: string;
  revisionId: string;
  createdAt: string;
  factIdsLocked: string[];
  characterVersions: { id: string; ref: string }[];
  styleProfileId: string;
  note: string;
}

export interface ContinuityIssue {
  id: string;
  severity: "error" | "warning" | "note";
  category: string;
  excerpt: string;
  explanation: string;
  suggestion: string;
  source: "local" | "ai";
}

export type ChapterStandardSize =
  | "webtoon-long-800x1600"
  | "webtoon-tall-800x1920"
  | "vertical-1080x1920"
  | "webtoon-800x1280"
  | "webtoon-800x1422"
  | "manga-1200x1600"
  | "square-1080x1080";

export interface ChapterEntry {
  id: string;
  number: number;
  title: string;
  arcName: string;
  coverImageUrl?: string | null;
  coverUpdatedAt?: string;
  standardSize?: ChapterStandardSize;
  actionRefNote?: string;
  status: "planning" | "drafting" | "review" | "canon";
  plan: ChapterPlan;
  revisions: ChapterRevision[];
  activeRevisionId: string | null;
  panels: StoryboardPanel[];
  latestSnapshot: ChapterSnapshot | null;
  continuityIssues: ContinuityIssue[];
  editedAfterCanon: boolean;
}

export type RagDomain =
  | "style_guide"
  | "page_templates"
  | "success"
  | "horror"
  | "motion"
  | "lighting"
  | "combat"
  | "fantasy"
  | "scifi"
  | "study"
  | "science"
  | "deception"
  | "economics"
  | "literature"
  | "craft"
  | "fusion";

export interface FusionMetadata {
  sourceWorkIds: string[];
  sourceTitles: string[];
  domainLabels: string[];
  novelRule: string;
  lightingRule: string;
  chapterHook: string;
  visualSequence: string[];
  paletteMood?: string;
}

export type RagCollection =
  | "drawing"
  | "color_light"
  | "action"
  | "story"
  | "literature"
  | "series";

export type RagOriginType =
  | "internal_authored"
  | "external_source"
  | "series_bible";

export interface KnowledgeWork {
  id: string;
  title: string;
  creator: string;
  yearAndOrigin: string;
  language: string;
  sourceUrl: string;
  licenseName: string;
  licenseUrl: string;
  assetType: "text" | "metadata" | "image" | "reference" | "fusion";
  domain?: RagDomain;
  collection?: RagCollection;
  originType?: RagOriginType;
  rightsStatus: RightsStatus;
  permissions: {
    storeFull: boolean;
    analyze: boolean;
    retrieveInGeneration: boolean;
    derivatives: boolean;
    republish: boolean;
  };
  attributionNotice: string;
  /** Required attribution string for CC BY / attribution licenses */
  requiredAttribution?: string;
  /** Real SHA-256 hex computed from downloaded file bytes only; empty string if no file is stored */
  sha256: string;
  /** True only when the actual full work file is downloaded/stored locally */
  hasFullText?: boolean;
  /** Local server-confined file path for downloaded full text/media bytes */
  filePath?: string;
  /** Exact downloaded file byte size */
  byteSize?: number;
  /** True when PDF appears image-only/scanned and requires manual OCR review before chunking or retrieval */
  ocrNeedsReview?: boolean;
  ocrReviewedAt?: string | null;
  extractionMethod?: "utf8_text" | "pdf_text" | "pdf_ocr_pending" | "series_generated" | "manual";
  /** Indexed chunk stats */
  chunksCount?: number;
  indexedModel?: string;
  indexedAt?: string | null;
  seriesContentHash?: string;
  /** Separate legal review notes for original, translation, and illustrations */
  originalRightsNote?: string;
  translationRightsNote?: string;
  illustrationRightsNote?: string;
  excerptOrNotes: string;
  imageDataUrl?: string | null;
  imageBytes?: number;
  originalImageBytes?: number;
  publicationYear?: string;
  editionYear?: string;
  authorDeathYear?: string;
  translator?: string;
  translatorDeathYear?: string;
  illustrator?: string;
  illustratorDeathYear?: string;
  usPublicDomainStatus?: "likely_pd" | "uncertain" | "copyrighted" | "n_a";
  jordanPublicDomainStatus?: "likely_pd" | "uncertain" | "copyrighted" | "n_a";
  verificationStatus?: "verified" | "unverified" | "mismatch" | "copyrighted";
  verificationIssues?: string[];
  verifiedAt?: string;
  sourceKind?:
    | "gutendex"
    | "openverse"
    | "met"
    | "cleveland"
    | "archive"
    | "openlibrary"
    | "manual"
    | "fusion";
  tags?: string[];
  autoDiscovered?: boolean;
  fusionMeta?: FusionMetadata;
  reviewedAt: string;
  reviewerName: string;
  revokedAt: string | null;
}

export interface ModelProfile {
  id: string;
  label: string;
  textProvider: string;
  textModel: string;
  imageAdapter: string;
  costPolicy: string;
  licenseCheckedAt: string;
  isDefault: boolean;
}

export interface ModelRun {
  id: string;
  stage: string;
  chapterLabel: string;
  provider: string;
  model: string;
  promptVersion: string;
  snapshotId: string | null;
  branchLabel: string;
  status: "completed" | "failed" | "cancelled";
  durationMs: number;
  costDisplay: string;
  createdAt: string;
  note: string;
  ragCitations?: string[];
}

export interface TakedownReport {
  id: string;
  workId: string;
  workTitle: string;
  reporter: string;
  reason: string;
  status: "open" | "suspended_and_purged" | "dismissed";
  createdAt: string;
}

export interface ProviderDescriptor {
  id: string;
  kind: "text" | "image";
  label: string;
  configured: boolean;
  model: string;
  availableModels?: string[];
  envVarsRequired: string[];
  commercialUseSummary: string;
  trainingPolicy: string;
  termsWarning: string;
  termsUrl: string;
}

export interface DependencyLicenseEntry {
  name: string;
  scope: "runtime" | "dev";
  version: string;
  license: string;
}

export interface RoadmapItem {
  id: string;
  phase: string;
  title: string;
  done: boolean;
}

export interface ContentGuardrails {
  enabled: boolean;
  modestClothing: boolean;
  noShirkOrOccult: boolean;
  noAlcoholGambling: boolean;
  noRomanceIntimacy: boolean;
  noProfanityOrGore: boolean;
  preferHijabForWomen: boolean;
  customForbidden: string;
}

export interface AdvancedStyleConfig {
  signatureInking: "razor-sharp-pen" | "heavy-brush-action" | "delicate-fine-webtoon" | "dark-noir-hatching";
  celShadingDepth: "dynamic-2step-crisp" | "soft-painterly-gradient" | "high-contrast-chiaroscuro" | "anime-clean-flat";
  lightingGrading: "cinematic-volumetric" | "neon-cyber-glow" | "golden-hour-warm" | "ash-bleached-grim" | "dramatic-rim-lighting";
  architecturalFidelity: "detailed-gothic-manhwa" | "futuristic-laboratory" | "historical-oriental-citadel" | "bustling-urban-streets";
  costumeAdherence: "strict-pattern-fidelity" | "weathered-fabric-texture" | "ceremonial-layered-folds" | "tactical-combat-gear";
  antiAiArtifactFilter: boolean;
}

export interface StyleProfile {
  id: string;
  name: string;
  version: string;
  locked?: boolean;
  lineworkAndTone: string;
  colorPaletteDesc: string;
  negativeGlobal: string;
  advanced?: AdvancedStyleConfig;
}

export interface SeasonRoadmapItem {
  seasonNumber: number;
  title: string;
  chapterCount: number;
  focusSummary: string;
}

export interface AudienceMarketPlan {
  recommendedSeasons: number;
  season1Chapters: number;
  chaptersPerArc: number;
  arcCount: number;
  hookCadenceChapters: number;
  bingeThresholdChapters: number;
  readerRetentionReason: string;
  genreAppealFactors: string[];
  guardrailComplianceNote: string;
  seasonsRoadmap: SeasonRoadmapItem[];
  updatedAt: string;
}

export interface StudioProject {
  id: string;
  title: string;
  language: "ar" | "en";
  format: string;
  seriesCoverUrl?: string | null;
  seriesCoverUpdatedAt?: string;
  styleProfile: StyleProfile;
  discovery: DiscoveryAnswers;
  synopsis: Synopsis;
  outline: OutlineBeat[];
  seasonArcs?: StoryArc[];
  marketPlan?: AudienceMarketPlan;
  worldFacts: WorldFact[];
  characters: CharacterEntry[];
  outfits: OutfitVersion[];
  environments: EnvironmentEntry[];
  motionRules: ShotMotionRule[];
  chapters: ChapterEntry[];
  activeModelProfileId: string;
  modelProfiles: ModelProfile[];
  modelRuns: ModelRun[];
  knowledgeLibrary: KnowledgeWork[];
  takedownReports?: TakedownReport[];
  selectedTextProviderId?: string;
  selectedTextModel?: string;
  selectedImageProviderId?: string;
  selectedImageModel?: string;
  strictReferenceLock?: boolean;
  youtubeDefaultLayout?: "ambient" | "spread-2" | "spread-3" | "focal-crop" | "scroll-pan";
  contentGuardrails?: ContentGuardrails;
  roadmap: RoadmapItem[];
  updatedAt: string;
}
