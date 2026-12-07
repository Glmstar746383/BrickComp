export interface ComponentDef {
  id: string;
  name: string;
  vi: string;
  short: string;
  color: string;
}

export const BASE_COMPONENTS: ComponentDef[] = [
  { id: 'BFSword', name: 'B.F. Sword', vi: 'Kiếm BF', short: 'BF', color: '#E07A5F' },
  { id: 'RecurveBow', name: 'Recurve Bow', vi: 'Cung Gỗ', short: 'Bow', color: '#F2CC8F' },
  { id: 'NeedlesslyLargeRod', name: 'Needlessly Large Rod', vi: 'Gậy Quá Khổ', short: 'Rod', color: '#9B72CF' },
  { id: 'TearoftheGoddess', name: 'Tear of the Goddess', vi: 'Nước Mắt', short: 'Tear', color: '#4EA8DE' },
  { id: 'ChainVest', name: 'Chain Vest', vi: 'Giáp Lưới', short: 'Vest', color: '#94A3B8' },
  { id: 'NegatronCloak', name: 'Negatron Cloak', vi: 'Áo Choàng Bạc', short: 'Cloak', color: '#64DFDF' },
  { id: 'GiantsBelt', name: "Giant's Belt", vi: 'Đai Khổng Lồ', short: 'Belt', color: '#EF476F' },
  { id: 'SparringGloves', name: 'Sparring Gloves', vi: 'Găng Đấu Tập', short: 'Glove', color: '#F59E0B' },
];

export const ITEM_MATRIX: Record<string, Record<string, string>> = {
  BFSword: {
    BFSword: 'Deathblade',
    RecurveBow: 'Giant Slayer',
    NeedlesslyLargeRod: 'Hextech Gunblade',
    TearoftheGoddess: 'Spear of Shojin',
    ChainVest: 'Edge of Night',
    NegatronCloak: 'Bloodthirster',
    GiantsBelt: "Sterak's Gage",
    SparringGloves: 'Infinity Edge',
  },
  RecurveBow: {
    BFSword: 'Giant Slayer',
    RecurveBow: 'Red Buff',
    NeedlesslyLargeRod: "Guinsoo's Rageblade",
    TearoftheGoddess: 'Void Staff',
    ChainVest: "Titan's Resolve",
    NegatronCloak: "Kraken's Fury",
    GiantsBelt: "Nashor's Tooth",
    SparringGloves: 'Last Whisper',
  },
  NeedlesslyLargeRod: {
    BFSword: 'Hextech Gunblade',
    RecurveBow: "Guinsoo's Rageblade",
    NeedlesslyLargeRod: "Rabadon's Deathcap",
    TearoftheGoddess: "Archangel's Staff",
    ChainVest: 'Crownguard',
    NegatronCloak: 'Ionic Spark',
    GiantsBelt: 'Morellonomicon',
    SparringGloves: 'Jeweled Gauntlet',
  },
  TearoftheGoddess: {
    BFSword: 'Spear of Shojin',
    RecurveBow: 'Void Staff',
    NeedlesslyLargeRod: "Archangel's Staff",
    TearoftheGoddess: 'Blue Buff',
    ChainVest: "Protector's Vow",
    NegatronCloak: 'Adaptive Helm',
    GiantsBelt: 'Spirit Visage',
    SparringGloves: 'Hand of Justice',
  },
  ChainVest: {
    BFSword: 'Edge of Night',
    RecurveBow: "Titan's Resolve",
    NeedlesslyLargeRod: 'Crownguard',
    TearoftheGoddess: "Protector's Vow",
    ChainVest: 'Bramble Vest',
    NegatronCloak: 'Gargoyle Stoneplate',
    GiantsBelt: 'Sunfire Cape',
    SparringGloves: 'Steadfast Heart',
  },
  NegatronCloak: {
    BFSword: 'Bloodthirster',
    RecurveBow: "Kraken's Fury",
    NeedlesslyLargeRod: 'Ionic Spark',
    TearoftheGoddess: 'Adaptive Helm',
    ChainVest: 'Gargoyle Stoneplate',
    NegatronCloak: "Dragon's Claw",
    GiantsBelt: 'Evenshroud',
    SparringGloves: 'Quicksilver',
  },
  GiantsBelt: {
    BFSword: "Sterak's Gage",
    RecurveBow: "Nashor's Tooth",
    NeedlesslyLargeRod: 'Morellonomicon',
    TearoftheGoddess: 'Spirit Visage',
    ChainVest: 'Sunfire Cape',
    NegatronCloak: 'Evenshroud',
    GiantsBelt: "Warmog's Armor",
    SparringGloves: "Striker's Flail",
  },
  SparringGloves: {
    BFSword: 'Infinity Edge',
    RecurveBow: 'Last Whisper',
    NeedlesslyLargeRod: 'Jeweled Gauntlet',
    TearoftheGoddess: 'Hand of Justice',
    ChainVest: 'Steadfast Heart',
    NegatronCloak: 'Quicksilver',
    GiantsBelt: "Striker's Flail",
    SparringGloves: "Thief's Gloves",
  },
};

export const ITEM_VI_NAMES: Record<string, string> = {
  Deathblade: 'Kiếm Tử Thần',
  'Giant Slayer': 'Diệt Khổng Lồ',
  'Hextech Gunblade': 'Kiếm Súng Hextech',
  'Spear of Shojin': 'Ngọn Giáo Shojin',
  'Edge of Night': 'Áo Choàng Bóng Tối',
  Bloodthirster: 'Huyết Kiếm',
  "Sterak's Gage": 'Móng Vuốt Sterak',
  'Infinity Edge': 'Vô Cực Kiếm',
  'Red Buff': 'Bùa Đỏ',
  "Guinsoo's Rageblade": 'Cuồng Đao Guinsoo',
  'Void Staff': 'Trượng Hư Vô',
  "Titan's Resolve": 'Quyền Năng Khổng Lồ',
  "Kraken's Fury": 'Thịnh Nộ Thủy Quái',
  "Nashor's Tooth": 'Nanh Nashor',
  'Last Whisper': 'Cung Xanh',
  "Rabadon's Deathcap": 'Mũ Phù Thủy Rabadon',
  "Archangel's Staff": 'Quyền Trượng Thiên Thần',
  Crownguard: 'Vương Miện Hoàng Gia',
  'Ionic Spark': 'Nỏ Sét',
  Morellonomicon: 'Quỷ Thư Morello',
  'Jeweled Gauntlet': 'Găng Bảo Thạch',
  'Blue Buff': 'Bùa Xanh',
  "Protector's Vow": 'Lời Thề Hộ Vệ',
  'Adaptive Helm': 'Mũ Thích Nghi',
  'Spirit Visage': 'Giáp Tâm Linh',
  'Hand of Justice': 'Bàn Tay Công Lý',
  'Bramble Vest': 'Áo Choàng Gai',
  'Gargoyle Stoneplate': 'Thú Tượng Thạch Giáp',
  'Sunfire Cape': 'Áo Choàng Lửa',
  'Steadfast Heart': 'Trái Tim Kiên Định',
  "Dragon's Claw": 'Vuốt Rồng',
  Evenshroud: 'Giáp Vai Nguyệt Thần',
  Quicksilver: 'Áo Choàng Thủy Ngân',
  "Warmog's Armor": 'Giáp Máu Warmog',
  "Striker's Flail": 'Chùy Đoản Côn',
  "Thief's Gloves": 'Găng Đạo Tặc',
};

export function localizeItem(enName: string, lang: 'vi' | 'en'): string {
  return lang === 'vi' ? ITEM_VI_NAMES[enName] || enName : enName;
}

export const COMPLETED_ITEMS_VI: string[] = Array.from(new Set(Object.values(ITEM_VI_NAMES)));

export const SET19_EMBLEMS: Array<{ name: string; trait: string }> = [
  { name: 'Ấn Đồ Tể', trait: 'Đồ Tể' },
  { name: 'Ấn K/DA', trait: 'K/DA' },
  { name: 'Ấn Pentakill', trait: 'Pentakill' },
  { name: 'Ấn Beach Pop', trait: 'Beach Pop' },
  { name: 'Ấn Quản Lý', trait: 'Quản Lý' },
  { name: 'Ấn Rock', trait: 'Rock' },
  { name: 'Ấn Tốc Kích', trait: 'Tốc Kích' },
  { name: 'Ấn Hitmaker', trait: 'Hitmaker' },
  { name: 'Ấn Heartsteel', trait: 'Heartsteel' },
  { name: 'Ấn Phi Thường', trait: 'Phi Thường' },
  { name: 'Ấn Cổ Điển', trait: 'Cổ Điển' },
  { name: 'Ấn Ngoại Đạo', trait: 'Ngoại Đạo' },
  { name: 'Ấn Hát Chính', trait: 'Hát Chính' },
  { name: 'Ấn Vệ Sĩ', trait: 'Vệ Sĩ' },
  { name: 'Ấn Biên Đạo', trait: 'Biên Đạo' },
  { name: 'Ấn Pháp Sư', trait: 'Pháp Sư' },
  { name: 'Ấn IllBeats', trait: 'IllBeats' },
  { name: 'Ấn Dũng Sĩ', trait: 'Dũng Sĩ' },
  { name: 'Ấn Jazz', trait: 'Jazz' },
  { name: 'Ấn True Damage', trait: 'True Damage' },
  { name: 'Ấn Hyperpop', trait: 'Hyperpop' },
  { name: 'Ấn Ionic Spark', trait: 'Nỏ Sét' },
];

export const SET19_ARTIFACTS: string[] = [
  'Giáp Đại Hãn',
  'Đại Bác Hải Tặc',
  'Kiếm Của Tay Bạc',
  'Đao Chớp',
  'Tam Luyện Kiếm',
  'Lõi Bình Minh',
  'Bất Khuất',
  'Thánh Kiếm Manazane',
  'Huy Hiệu Thánh Khiên',
  'Khiên Hừng Đông',
  'Pháo Xương Cá',
  'Đá Hắc Hóa',
  'Bão Tố Luden',
  'Đại Bác Liên Thanh',
  'Khiên Hoàng Hôn',
  'Giáp Tay Seeker',
  'Kiếm Tai Ương',
  'Vũ Khúc Tử Thần',
  'Dao Điện Statikk',
  'Thần Búa Tiến Công',
  'Khế Ước Vĩnh Hằng',
  'Găng Đấu Sĩ',
  'Bùa Thăng Hoa',
  'Găng Hư Không',
  'Đao Tím',
  'Lưỡng Cực Zhonya',
  'Rìu Hỏa Ngục',
  'Rìu Đại Mãng Xà',
  'Dị Vật Tai Ương',
  'Chùy Bạch Ngân',
  'Nước Cappa',
  'Kính Nhắm Ma Pháp',
];

export const SET19_RADIANTS: Array<{ name: string; base: string }> = [
  { name: 'Thú Tượng Thạch Giáp Ánh Sáng', base: 'Thú Tượng Thạch Giáp' },
  { name: 'Cuồng Đao Guinsoo Ánh Sáng', base: 'Cuồng Đao Guinsoo' },
  { name: 'Găng Bảo Thạch Ánh Sáng', base: 'Găng Bảo Thạch' },
  { name: 'Giáp Máu Warmog Ánh Sáng', base: 'Giáp Máu Warmog' },
  { name: 'Ngọn Giáo Shojin Ánh Sáng', base: 'Ngọn Giáo Shojin' },
  { name: 'Vô Cực Kiếm Ánh Sáng', base: 'Vô Cực Kiếm' },
  { name: 'Giáp Tâm Linh Ánh Sáng', base: 'Giáp Tâm Linh' },
  { name: 'Cung Xanh Ánh Sáng', base: 'Cung Xanh' },
  { name: 'Trượng Hư Vô Ánh Sáng', base: 'Trượng Hư Vô' },
  { name: 'Găng Đạo Tặc Ánh Sáng', base: 'Găng Đạo Tặc' },
  { name: 'Huyết Kiếm Ánh Sáng', base: 'Huyết Kiếm' },
  { name: 'Bàn Tay Công Lý Ánh Sáng', base: 'Bàn Tay Công Lý' },
  { name: 'Bùa Xanh Ánh Sáng', base: 'Bùa Xanh' },
  { name: 'Quỷ Thư Morello Ánh Sáng', base: 'Quỷ Thư Morello' },
  { name: 'Áo Choàng Lửa Ánh Sáng', base: 'Áo Choàng Lửa' },
  { name: 'Vương Miện Hoàng Gia Kim Cương', base: 'Vương Miện Hoàng Gia' },
  { name: 'Chùy Đoản Côn Ánh Sáng', base: 'Chùy Đoản Côn' },
  { name: 'Diệt Khổng Lồ Ánh Sáng', base: 'Diệt Khổng Lồ' },
  { name: 'Mũ Phù Thủy Rabadon Ánh Sáng', base: 'Mũ Phù Thủy Rabadon' },
  { name: 'Áo Choàng Bóng Tối Ánh Sáng', base: 'Áo Choàng Bóng Tối' },
  { name: 'Móng Vuốt Sterak Ánh Sáng', base: 'Móng Vuốt Sterak' },
  { name: 'Quyền Năng Khổng Lồ Ánh Sáng', base: 'Quyền Năng Khổng Lồ' },
  { name: 'Kiếm Súng Hextech Ánh Sáng', base: 'Kiếm Súng Hextech' },
  { name: 'Lời Thề Hộ Vệ Ánh Sáng', base: 'Lời Thề Hộ Vệ' },
  { name: 'Bùa Đỏ Ánh Sáng', base: 'Bùa Đỏ' },
  { name: 'Mũ Thích Nghi Ánh Sáng', base: 'Mũ Thích Nghi' },
  { name: 'Kiếm Tử Thần Ánh Sáng', base: 'Kiếm Tử Thần' },
  { name: 'Quyền Trượng Thiên Thần Ánh Sáng', base: 'Quyền Trượng Thiên Thần' },
  { name: 'Vuốt Rồng Ánh Sáng', base: 'Vuốt Rồng' },
  { name: 'Thịnh Nộ Thủy Quái Ánh Sáng', base: 'Thịnh Nộ Thủy Quái' },
  { name: 'Giáp Vai Nguyệt Thần Ánh Sáng', base: 'Giáp Vai Nguyệt Thần' },
  { name: 'Trái Tim Kiên Định Ánh Sáng', base: 'Trái Tim Kiên Định' },
  { name: 'Nỏ Sét Ánh Sáng', base: 'Nỏ Sét' },
  { name: 'Nanh Nashor Ánh Sáng', base: 'Nanh Nashor' },
  { name: 'Áo Choàng Gai Ánh Sáng', base: 'Áo Choàng Gai' },
  { name: 'Áo Choàng Thủy Ngân Ánh Sáng', base: 'Áo Choàng Thủy Ngân' },
];

export const SHOP_ODDS = [
  { level: 2, odds: [100, 0, 0, 0, 0] },
  { level: 3, odds: [75, 25, 0, 0, 0] },
  { level: 4, odds: [55, 30, 15, 0, 0] },
  { level: 5, odds: [45, 33, 20, 2, 0] },
  { level: 6, odds: [30, 40, 25, 5, 0] },
  { level: 7, odds: [16, 30, 43, 10, 1] },
  { level: 8, odds: [15, 20, 32, 30, 3] },
  { level: 9, odds: [10, 17, 25, 33, 15] },
  { level: 10, odds: [5, 10, 20, 40, 25] },
];

export const BAG_SIZES = [
  { cost: 1, copies: 30, uniqueUnits: 15, totalPool: 450, color: '#94A3B8' },
  { cost: 2, copies: 25, uniqueUnits: 18, totalPool: 450, color: '#22C55E' },
  { cost: 3, copies: 18, uniqueUnits: 16, totalPool: 288, color: '#3B82F6' },
  { cost: 4, copies: 10, uniqueUnits: 22, totalPool: 220, color: '#A855F7' },
  { cost: 5, copies: 9, uniqueUnits: 23, totalPool: 207, color: '#F59E0B' },
];

export interface LevelingCurveStage {
  stage: string;
  level: number | string;
  note: string;
  noteEn: string;
}

export interface LevelingCurve {
  name: string;
  nameEn: string;
  stages: LevelingCurveStage[];
}

export const LEVELING_CURVES: LevelingCurve[] = [
  {
    name: 'Fast 8 (Chuẩn Chủ Lực 4 Vàng)',
    nameEn: 'Fast 8 (Standard 4-Cost Carry)',
    stages: [
      { stage: '2-1', level: 4, note: 'Lên cấp 4 sớm hoặc giữ chuỗi thắng', noteEn: 'Pre-level or push 4 if winstreaking' },
      { stage: '2-5', level: 5, note: 'Lên cấp 5 giữ chuỗi và ôm các cặp 2★', noteEn: 'Maintain streak & hold pairs' },
      { stage: '3-2', level: 6, note: 'Lên cấp 6, ổn định dàn chắn 2★, giữ 30–50 vàng', noteEn: 'Stabilize 2-star frontline, keep 30-50g' },
      { stage: '4-1 / 4-2', level: 8, note: 'Lên cấp 8, roll xuống 10–20 vàng tìm chủ lực 4 vàng', noteEn: 'Roll down to 10-20g for 4-cost carries' },
      { stage: '5-2+', level: 9, note: 'Lên cấp 9 kẹp tướng 5 vàng hoàn thiện đội hình', noteEn: 'Cap board with 5-costs' },
    ],
  },
  {
    name: 'Slow Roll 5 (Tướng 1 Vàng 3★)',
    nameEn: 'Slow Roll 5 (1-Cost 3-Star)',
    stages: [
      { stage: '2-1 -> 2-6', level: 4, note: 'Không mua XP; roll tự nhiên và tích lên 50 vàng', noteEn: 'Never buy XP; natural roll + econ to 50g' },
      { stage: '3-1', level: '4 / 5', note: 'Slow roll trên mốc 50 vàng ở Cấp 5 tìm tướng 1 vàng 3★', noteEn: 'Roll above 50g at Level 5 for 1-costs' },
      { stage: '4-1', level: 6, note: 'All-in nếu sát mốc 3★, sau đó đẩy cấp bù', noteEn: 'All-in if close to 3-star, then push levels' },
    ],
  },
  {
    name: 'Slow Roll 6 (Tướng 2 Vàng 3★)',
    nameEn: 'Slow Roll 6 (2-Cost 3-Star)',
    stages: [
      { stage: '2-1', level: 4, note: 'Khởi đầu chuẩn hoặc đánh chuỗi thua lấy đồ đi chợ', noteEn: 'Standard opener or lose-streak for carousel' },
      { stage: '3-2', level: 6, note: 'Lên cấp 6, ổn định khung bài, tích về mốc 50 vàng', noteEn: 'Level 6, stabilize board, stay at 50g' },
      { stage: '3-5 -> 4-5', level: 6, note: 'Slow roll lợi tức trên 50 vàng đến khi carry 2 vàng lên 3★', noteEn: 'Slow roll above 50g until 2-cost carry is 3★' },
      { stage: '5-1', level: 8, note: 'Đẩy cấp 7/8 bổ sung mốc tộc/hệ kích hoạt tối đa', noteEn: 'Push 7/8 to add cap traits' },
    ],
  },
  {
    name: 'Slow Roll 7 (Tướng 3 Vàng 3★)',
    nameEn: 'Slow Roll 7 (3-Cost 3-Star)',
    stages: [
      { stage: '3-2', level: 6, note: 'Giữ kinh tế khỏe và dùng tướng cầm đồ mạnh ở Cấp 6', noteEn: 'Healthy economy & strong item holder' },
      { stage: '4-1', level: 7, note: 'Lên cấp 7 với 50 vàng+, roll tiền dư tìm carry 3 vàng 3★', noteEn: 'Level 7 with 50g+, roll excess gold for 3-cost 3★' },
      { stage: '5-1', level: 8, note: 'Đẩy cấp 8 sau khi hoàn thành chủ lực 3★', noteEn: 'Push 8 after hitting 3-star carry' },
    ],
  },
];
