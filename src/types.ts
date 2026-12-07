export type SourceName = 'CoachingTFT' | 'MetaTFT' | 'OP.GG' | 'TFTactics' | 'LoLChess';

export interface ItemIconRef {
  name: string;
  imageUrl?: string;
}

export interface BoardItem {
  id: string;
  name: string;
  imageUrl?: string;
}

export interface BoardUnit {
  championId: string;
  name: string;
  starLevel: number;
  cost: number;
  row: number;
  col: number;
  imageUrl?: string;
  items: BoardItem[];
}

export interface CompAugment {
  id: string;
  name: string;
  tier?: string;
  rank?: string;
  round?: string;
  imageUrl?: string;
}

export interface CarryBuild {
  champion: string;
  championImageUrl?: string;
  championCost?: number;
  role: string;
  items: string[];
  itemIcons?: ItemIconRef[];
}

export interface UnlockRule {
  champion: string;
  imageUrl?: string;
  cost?: number;
  vi: string;
  en?: string;
}

export interface UnitTopBuild {
  champion: string;
  avg: number;
  count: number;
  items: ItemIconRef[];
}

export interface AugmentScanSlot {
  slot: number;
  detectedText: string;
  matchedName: string | null;
  rank: string | null;
  source: string | null;
}

export interface UnifiedComp {
  id: string;
  source: SourceName;
  name: string;
  patch: string;
  tier: string;
  playstyle: string;
  levelPlan: string;
  difficulty: string;
  damageType: string;
  avgPlace: number | null;
  top4Rate: number | null;
  winRate: number | null;
  pickRate: number | null;
  style: string;
  guide: string;
  conditions: string;
  champions: string[];
  carries: string[];
  traits: string[];
  items: string[];
  itemPriorities: string[];
  itemPriorityIcons?: ItemIconRef[];
  carryBuilds?: CarryBuild[];
  unlockRules?: UnlockRule[];
  board: BoardUnit[];
  augments: CompAugment[];
  clusterId?: string;
  metaClusterGroup?: string;
  placementDist?: number[];
  teamCode?: string;
}

export interface CompDetailUnit {
  id: string;
  name: string;
  imageUrl?: string;
  cost?: number;
  unlockable?: boolean;
}

export interface CompEarlyOption {
  level: number;
  units: CompDetailUnit[];
  count: number;
  avg: number;
  winRate: number;
}

export interface CompLevelOption {
  units: CompDetailUnit[];
  traits?: string[];
  count: number;
  avg: number;
  playRate: number;
}

export interface CompLevelStage {
  level: number;
  stage: string;
  round: string;
  count: number;
}

export interface CompUnitPosition {
  unit: string;
  row: number;
  col: number;
  count: number;
}

export interface CompUnitTierStat {
  tier: number;
  avg: number;
  count: number;
  pcnt: number;
}

export interface CompUnitItemCountStat {
  numItems: number;
  avg: number;
  count: number;
  pcnt: number;
}

export interface CompUnitStat {
  id: string;
  name: string;
  imageUrl?: string;
  cost?: number;
  unlockable?: boolean;
  count: number;
  avg: number;
  pcnt: number;
  tiers: CompUnitTierStat[];
  numItems: CompUnitItemCountStat[];
}

export interface CompItemHolderStat {
  id: string;
  name: string;
  imageUrl?: string;
  cost?: number;
  unlockable?: boolean;
  count: number;
  avg: number;
  placeChange: number;
  unitPick: number;
  itemPick: number;
}

export interface CompItemStat {
  id: string;
  name: string;
  imageUrl?: string;
  count: number;
  avg: number;
  pcnt: number;
  units: CompItemHolderStat[];
}

export interface CompBuildStat {
  unitId: string;
  unitName: string;
  unitImageUrl?: string;
  unitCost?: number;
  unitUnlockable?: boolean;
  items: ItemIconRef[];
  count: number;
  avg: number;
  placeChange: number;
  playRate: number;
}

export interface CompTraitLevelStat {
  level: number;
  count: number;
  avg: number;
  pcnt: number;
  unitCount?: number;
  style?: string;
}

export interface CompTraitStat {
  id: string;
  name: string;
  imageUrl?: string;
  count: number;
  avg: number;
  pcnt: number;
  levels: CompTraitLevelStat[];
}

export interface CompPlayerCountStat {
  players: number;
  count: number;
  pcnt: number;
}

export interface CompTrendPoint {
  day: string;
  count: number;
  avg: number;
  pick: number;
}

export interface CompRankPoint {
  rank: string;
  count: number;
  avg: number;
  pick: number;
}

export interface CompProAugmentTier {
  tier: string;
  augments: Array<{ id: string; name: string; imageUrl?: string; desc?: string }>;
}

export interface CompProGuide {
  title: string;
  author: string;
  notes: string[];
  augmentTiers: CompProAugmentTier[];
}

export interface CompCounterRow {
  clusterId: string;
  compName: string;
  units: CompDetailUnit[];
  similarity: number;
  placeChange: number;
}

export interface CompCounters {
  favorable: CompCounterRow[];
  unfavorable: CompCounterRow[];
}

export interface CompDetails {
  cluster: string;
  overallCount?: number;
  overallAvg?: number;
  earlyOptions: CompEarlyOption[];
  levelOptions: Record<string, CompLevelOption[]>;
  levelShares: Record<string, number>;
  levels: CompLevelStage[];
  rerolls: Record<string, number>;
  positioning: CompUnitPosition[];
  augments: CompAugment[];
  firstCarousel: ItemIconRef[];
  carouselCounts?: Array<{ name: string; imageUrl?: string; count: number }>;
  unitStats?: CompUnitStat[];
  itemStats?: CompItemStat[];
  builds?: CompBuildStat[];
  traitStats?: CompTraitStat[];
  playerCounts?: CompPlayerCountStat[];
  trends?: CompTrendPoint[];
  ranks?: CompRankPoint[];
  proGuide?: CompProGuide | null;
  counters?: CompCounters;
}

export interface UnifiedAugment {
  id: string;
  name: string;
  enName?: string;
  aliases?: string[];
  source: SourceName;
  rank: string;
  augmentTier: string;
  imageUrl?: string;
  desc?: string;
  statsHiddenForCompliance?: boolean;
}

export interface UnifiedItem {
  id: string;
  name: string;
  source: SourceName;
  rank: string;
  avgPlace?: number;
  games?: number;
  imageUrl?: string;
  desc?: string;
}

export interface SourceStatus {
  ok: boolean;
  count: number;
  augments: number;
  items: number;
  patch: string;
  fetchedAt: string | null;
  error: string | null;
}

export interface ChampionSkill {
  name: string;
  imageUrl?: string;
  desc: string;
  stats: string[];
}

export interface ChampionStats {
  hp: number[];
  ad: number[];
  armor: number;
  mr: number;
  attackSpeed: number;
  range: number;
  startingMana: number;
  maxMana: number;
}

export interface ChampionInfo {
  id: string;
  key: string;
  name: string;
  imageUrl?: string;
  cost: number;
  role: string;
  traits: string[];
  stats: ChampionStats;
  skill: ChampionSkill;
  recommendItems: ItemIconRef[];
  unlockRule: { vi: string; en?: string } | null;
  plannerCode?: string;
}

export interface TraitLevel {
  count: number;
  style: string;
  desc: string;
}

export interface TraitChampionRef {
  name: string;
  cost: number;
  imageUrl?: string;
  unlockable?: boolean;
}

export interface TraitInfo {
  id: string;
  key: string;
  name: string;
  type: 'ORIGIN' | 'CLASS';
  isUnique: boolean;
  imageUrl?: string;
  desc: string;
  levels: TraitLevel[];
  champions: TraitChampionRef[];
}

export interface MetaSnapshot {
  syncedAt: string;
  autoSyncMinutes: number;
  setName: string;
  sources: Record<string, SourceStatus>;
  cdragon: {
    ok: boolean;
    setName: string;
    counts: Record<string, number>;
    error: string | null;
  };
  comps: UnifiedComp[];
  augments: UnifiedAugment[];
  items: UnifiedItem[];
  champions?: ChampionInfo[];
  traits?: TraitInfo[];
  unitTopBuilds?: Record<string, UnitTopBuild[]>;
  catalog: {
    champions: Record<string, { name: string; icon: string; cost: number; traits: string[] }>;
    items: Record<string, { name: string; icon: string; composition: string[] }>;
  };
}

export interface LiveGameState {
  checkedAt: string;
  clientRunning: boolean;
  inGame: boolean;
  gameMode: string | null;
  gameTime: number;
  activePlayerName: string | null;
  clientRiotId?: string | null;
  players: Array<{
    summonerName: string;
    team: string;
    isDead: boolean;
    level: number;
  }>;
  mode: string;
}

export interface SavedRiotAccount {
  region: string;
  gameName: string;
  tagLine: string;
}

export interface MetaTftMatchUnit {
  character_id: string;
  tier: number;
  itemNames: string[];
}

export interface MetaTftMatchSummary {
  level?: number;
  little_legend?: string;
  time_eliminated?: number;
  last_round?: number;
  total_damage_to_players?: number;
  players_eliminated?: number;
  gold_left?: number;
  units?: MetaTftMatchUnit[];
  augments?: string[];
  traits?: string[];
  player_rating?: string;
  player_rating_numeric?: number;
}

export interface MetaTftProfileMatch {
  placement: number;
  riot_match_id: string;
  match_timestamp: number;
  queue_id: number;
  rating_queue_id?: number;
  tft_set?: string;
  avg_rating?: string;
  avg_rating_numeric?: number;
  patch?: string;
  game_duration?: number;
  match_data_url?: string;
  summary: MetaTftMatchSummary;
}

export interface MetaTftProfileData {
  summoner: {
    id?: number;
    puuid?: string;
    summoner_region?: string;
    profile_icon_id?: number;
    summoner_level?: number;
    riot_id?: string;
    last_refreshed?: number;
    last_name_fetch?: string;
  };
  ranked?: {
    num_games?: number;
    rating_text?: string;
    rating_numeric?: number;
    peak_rating?: string;
    peak_rating_numeric?: number;
    timestamp?: string;
  };
  rating_history?: Record<string, Record<string, {
    num_games?: number;
    rating_text?: string;
    rating_numeric?: number;
    peak_rating?: string;
    peak_rating_numeric?: number;
    timestamp?: string;
  }>>;
  ranked_season_stats?: Record<string, { total?: number; placements?: number[] }>;
  matches?: MetaTftProfileMatch[];
}

export interface EarnedBrickTitle {
  id: string;
  group: 'economy' | 'mason' | 'combat';
  tone: 'gold' | 'danger' | 'cyan' | 'pink' | 'purple';
  badge: string;
  name: string;
  quote: string;
  hint: string;
  count: number;
}

export interface EarnedMetaTag {
  id: string;
  tone: string;
  name: string;
  desc: string;
}

export interface AnalyzedMatchUnit {
  id: string;
  name: string;
  cost: number;
  star: number;
  imageUrl?: string;
  unlockable?: boolean;
  items: Array<{ id: string; name: string; imageUrl?: string }>;
}

export interface AnalyzedMatchTrait {
  name: string;
  count: number;
  imageUrl?: string;
  style: string;
}

export interface AnalyzedMatch {
  id: string;
  placement: number;
  queueId: number;
  queueLabel: string;
  timestamp: number;
  relativeTime: string;
  durationSec: number;
  durationLabel: string;
  stageLabel: string;
  lastRound: number;
  level: number;
  goldLeft: number | null;
  playersEliminated: number;
  totalDamageToPlayers: number;
  playerRating: string;
  playerRatingNumeric: number | null;
  lpDelta: number | null;
  units: AnalyzedMatchUnit[];
  traits: AnalyzedMatchTrait[];
  matchTitles: EarnedBrickTitle[];
  brickScore: number;
}

export interface LpHistoryPoint {
  label: string;
  ratingNumeric: number;
  ratingText: string;
  timestamp: number;
}

export interface PlayerAnalyticsSummary {
  riotId: string;
  region: string;
  profileIconId: number;
  rankText: string;
  ratingNumeric: number;
  peakRankText: string;
  totalGames: number;
  avgPlace: number;
  top4Count: number;
  top4Rate: number;
  wins: number;
  winRate: number;
  placementHist: number[];
  last20Placements: number[];
  last10Placements: number[];
  lpHistory: LpHistoryPoint[];
  playstyle: {
    flexVsForcer: number;
    tankVsDamage: number;
    adVsAp: number;
  };
  brickScore: number;
  brickTier: { label: string; verdict: string };
  brickTitles: EarnedBrickTitle[];
  metaTags: EarnedMetaTag[];
  matches: AnalyzedMatch[];
}

export interface JournalEntry {
  id: string;
  createdAt: string;
  placement: number;
  compName: string;
  patch: string;
  lpDelta: number;
  notes: string;
}

export interface ComplianceAudit {
  compliant: boolean;
  verifiedAt: string;
  guarantees: Array<{
    id: string;
    label: string;
    status: string;
    detail: string;
  }>;
}

export interface OverlayState {
  visible: boolean;
  clickThrough: boolean;
  opacity: number;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  releaseNotes?: string;
  installerUrl?: string;
  assetName?: string;
  error?: string;
}
