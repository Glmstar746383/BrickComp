// electron/services/viTranslator.cjs
'use strict';

function stripViDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd');
}

function normalizeLookupKey(str) {
  return stripViDiacritics(str)
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_item_|tft_augment_|tft_trait_|tft_|component_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Complete Set 19 official Vietnamese dictionary (145 entries: components,
 * 36 standard completed items, emblems, artifacts, radiants, support, tactician).
 */
const VI_ITEM_EXACT = {
  // Base components
  bfsword: 'Kiếm B.F.',
  componentbfsword: 'Kiếm B.F.',
  recurvebow: 'Cung Gỗ',
  componentrecurvebow: 'Cung Gỗ',
  needlesslylargerod: 'Gậy Quá Khổ',
  componentneedlesslylargerod: 'Gậy Quá Khổ',
  tearofthegoddess: 'Nước Mắt Nữ Thần',
  componenttearofthegoddess: 'Nước Mắt Nữ Thần',
  chainvest: 'Giáp Lưới',
  componentchainvest: 'Giáp Lưới',
  negatroncloak: 'Áo Choàng Bạc',
  componentnegatroncloak: 'Áo Choàng Bạc',
  giantsbelt: 'Đai Khổng Lồ',
  componentgiantsbelt: 'Đai Khổng Lồ',
  sparringgloves: 'Găng Đấu Tập',
  componentsparringgloves: 'Găng Đấu Tập',
  spatula: 'Xẻng Vàng',
  componentspatula: 'Xẻng Vàng',
  fryingpan: 'Chảo Vàng',
  componentfryingpan: 'Chảo Vàng',

  // 36 Standard Completed Items (Official Set 19 names)
  gargoylestoneplate: 'Thú Tượng Thạch Giáp',
  guinsoosrageblade: 'Cuồng Đao Guinsoo',
  jeweledgauntlet: 'Găng Bảo Thạch',
  arcanegauntlet: 'Găng Bảo Thạch',
  warmogsarmor: 'Giáp Máu Warmog',
  spearofshojin: 'Ngọn Giáo Shojin',
  infinityedge: 'Vô Cực Kiếm',
  spiritvisage: 'Giáp Tâm Linh',
  redemption: 'Giáp Tâm Linh',
  lastwhisper: 'Cung Xanh',
  voidstaff: 'Trượng Hư Vô',
  thiefsgloves: 'Găng Đạo Tặc',
  bloodthirster: 'Huyết Kiếm',
  handofjustice: 'Bàn Tay Công Lý',
  bluebuff: 'Bùa Xanh',
  morellonomicon: 'Quỷ Thư Morello',
  sunfirecape: 'Áo Choàng Lửa',
  crownguard: 'Vương Miện Hoàng Gia',
  strikersflail: 'Chùy Đoản Côn',
  guardbreaker: 'Chùy Đoản Côn',
  giantslayer: 'Diệt Khổng Lồ',
  rabadonsdeathcap: 'Mũ Phù Thủy Rabadon',
  edgeofnight: 'Áo Choàng Bóng Tối',
  steraksgage: 'Móng Vuốt Sterak',
  titansresolve: 'Quyền Năng Khổng Lồ',
  hextechgunblade: 'Kiếm Súng Hextech',
  protectorsvow: 'Lời Thề Hộ Vệ',
  frozenheart: 'Lời Thề Hộ Vệ',
  redbuff: 'Bùa Đỏ',
  adaptivehelm: 'Mũ Thích Nghi',
  deathblade: 'Kiếm Tử Thần',
  archangelsstaff: 'Quyền Trượng Thiên Thần',
  dragonsclaw: 'Vuốt Rồng',
  krakensfury: 'Thịnh Nộ Thủy Quái',
  runaanshurricane: 'Thịnh Nộ Thủy Quái',
  evenshroud: 'Giáp Vai Nguyệt Thần',
  steadfastheart: 'Trái Tim Kiên Định',
  nightharvester: 'Trái Tim Kiên Định',
  ionicspark: 'Nỏ Sét',
  nashorstooth: 'Nanh Nashor',
  bramblevest: 'Áo Choàng Gai',
  ironwill: 'Áo Choàng Gai',
  quicksilver: 'Áo Choàng Thủy Ngân',
  fimbulwinter: 'Băng Giáp Vĩnh Cửu',

  // Set 19 Emblems
  mosher19emblem: 'Ấn Đồ Tể',
  slayeremblem: 'Ấn Đồ Tể',
  kda19emblem: 'Ấn K/DA',
  kdaemblem: 'Ấn K/DA',
  pentakill19emblem: 'Ấn Pentakill',
  pentakillemblem: 'Ấn Pentakill',
  oceansong19emblem: 'Ấn Beach Pop',
  beachpopemblem: 'Ấn Beach Pop',
  manager19emblem: 'Ấn Quản Lý',
  manageremblem: 'Ấn Quản Lý',
  demonvision19emblem: 'Ấn Rock',
  rockemblem: 'Ấn Rock',
  swiftstriker19emblem: 'Ấn Tốc Kích',
  swiftstrikeremblem: 'Ấn Tốc Kích',
  hitmaker19emblem: 'Ấn Hitmaker',
  hitmakeremblem: 'Ấn Hitmaker',
  heartsteel19emblem: 'Ấn Heartsteel',
  heartsteelemblem: 'Ấn Heartsteel',
  ionicspark19emblem: 'Ấn Ionic Spark',
  ionicsparkemblem: 'Ấn Ionic Spark',
  emblemchangeme: 'Ấn Phi Thường',
  prodigyemblem: 'Ấn Phi Thường',
  virtuosos19emblem: 'Ấn Cổ Điển',
  classicalemblem: 'Ấn Cổ Điển',
  renegade19emblem: 'Ấn Ngoại Đạo',
  renegadeemblem: 'Ấn Ngoại Đạo',
  frontman19emblem: 'Ấn Hát Chính',
  frontmanemblem: 'Ấn Hát Chính',
  bodyguard19emblem: 'Ấn Vệ Sĩ',
  bodyguardemblem: 'Ấn Vệ Sĩ',
  choreographer19emblem: 'Ấn Biên Đạo',
  choreographeremblem: 'Ấn Biên Đạo',
  arcanist19emblem: 'Ấn Pháp Sư',
  arcanistemblem: 'Ấn Pháp Sư',
  illbeats19emblem: 'Ấn IllBeats',
  illbeatsemblem: 'Ấn IllBeats',
  juggernaut19emblem: 'Ấn Dũng Sĩ',
  juggernautemblem: 'Ấn Dũng Sĩ',
  jazz19emblem: 'Ấn Jazz',
  jazzemblem: 'Ấn Jazz',
  truedamage19emblem: 'Ấn True Damage',
  truedamageemblem: 'Ấn True Damage',
  glitterbomb19emblem: 'Ấn Hyperpop',
  hyperpopemblem: 'Ấn Hyperpop',

  // Set 19 Unique & Tactician & Support
  bard19uniqueitem: 'Tù Và Lữ Khách Của Bard',
  bardshornofthetraveler: 'Tù Và Lữ Khách Của Bard',
  heavenscale19dangerousitem: 'Cuộn Quái Thú',
  scrollofthebeast: 'Cuộn Quái Thú',
  heavenscale19heavenlyprayer: 'Cuộn Thỉnh Nguyện Thiên Giới',
  scrollofheavenlyprayer: 'Cuộn Thỉnh Nguyện Thiên Giới',
  tacticianscrown: 'Vương Miện Chiến Thuật',
  tacticianscape: 'Áo Choàng Chiến Thuật',
  tacticiansshield: 'Lá Chắn Chiến Thuật',
  zzrotportal: "Thông Đạo Zz'rot",
  randuinsomen: 'Khiên Băng Randuin',
  chaliceofpower: 'Cốc Sức Mạnh',
  zekesherald: 'Tụ Bão Zeke',

  // Artifacts
  artifactmogulsmail: 'Giáp Đại Hãn',
  mogulsmail: 'Giáp Đại Hãn',
  artifactgoldcollector: 'Đại Bác Hải Tặc',
  goldcollector: 'Đại Bác Hải Tặc',
  artifactgamblersblade: 'Kiếm Của Tay Bạc',
  gamblersblade: 'Kiếm Của Tay Bạc',
  artifactnavoriflickerblade: 'Đao Chớp',
  flickerblades: 'Đao Chớp',
  artifactinfinityforce: 'Tam Luyện Kiếm',
  infinityforce: 'Tam Luyện Kiếm',
  artifactdawncore: 'Lõi Bình Minh',
  dawncore: 'Lõi Bình Minh',
  artifacttheindomitable: 'Bất Khuất',
  theindomitable: 'Bất Khuất',
  artifactmanazane: 'Thánh Kiếm Manazane',
  manazane: 'Thánh Kiếm Manazane',
  artifactlightshieldcrest: 'Huy Hiệu Thánh Khiên',
  lightshieldcrest: 'Huy Hiệu Thánh Khiên',
  artifactaegisofdawn: 'Khiên Hừng Đông',
  aegisofdawn: 'Khiên Hừng Đông',
  artifactfishbones: 'Pháo Xương Cá',
  fishbones: 'Pháo Xương Cá',
  artifactblightingjewel: 'Đá Hắc Hóa',
  blightingjewel: 'Đá Hắc Hóa',
  artifactludenstempest: 'Bão Tố Luden',
  ludenstempest: 'Bão Tố Luden',
  artifactrapidfirecannon: 'Đại Bác Liên Thanh',
  rapidfirecannon: 'Đại Bác Liên Thanh',
  artifactaegisofdusk: 'Khiên Hoàng Hôn',
  aegisofdusk: 'Khiên Hoàng Hôn',
  artifactseekersarmguard: 'Giáp Tay Seeker',
  seekersarmguard: 'Giáp Tay Seeker',
  artifactlichbane: 'Kiếm Tai Ương',
  lichbane: 'Kiếm Tai Ương',
  artifactdeathsdefiance: 'Vũ Khúc Tử Thần',
  deathsdefiance: 'Vũ Khúc Tử Thần',
  artifactstatikkshiv: 'Dao Điện Statikk',
  statikkshiv: 'Dao Điện Statikk',
  artifacthullcrusher: 'Thần Búa Tiến Công',
  hullcrusher: 'Thần Búa Tiến Công',
  artifacteternalpact: 'Khế Ước Vĩnh Hằng',
  eternalpact: 'Khế Ước Vĩnh Hằng',
  artifactmittens: 'Găng Đấu Sĩ',
  mittens: 'Găng Đấu Sĩ',
  itemartifacttalismanofascension: 'Bùa Thăng Hoa',
  talismanofascension: 'Bùa Thăng Hoa',
  artifactvoidgauntlet: 'Găng Hư Không',
  voidgauntlet: 'Găng Hư Không',
  artifactwitsend: 'Đao Tím',
  witsend: 'Đao Tím',
  artifactzhonyasparadox: 'Lưỡng Cực Zhonya',
  zhonyasparadox: 'Lưỡng Cực Zhonya',
  artifacthellfirehatchet: 'Rìu Hỏa Ngục',
  hellfirehatchet: 'Rìu Hỏa Ngục',
  artifacttitanichydra: 'Rìu Đại Mãng Xà',
  titanichydra: 'Rìu Đại Mãng Xà',
  artifactforbiddenidol: 'Dị Vật Tai Ương',
  forbiddenidol: 'Dị Vật Tai Ương',
  artifactsilvermeredawn: 'Chùy Bạch Ngân',
  silvermeredawn: 'Chùy Bạch Ngân',
  artifactcappajuice: 'Nước Cappa',
  cappajuice: 'Nước Cappa',
  artifacthorizonfocus: 'Kính Nhắm Ma Pháp',
  horizonfocus: 'Kính Nhắm Ma Pháp',

  // Radiant Items
  thiefsglovesradiant: 'Găng Đạo Tặc Ánh Sáng',
  radiantthiefsgloves: 'Găng Đạo Tặc Ánh Sáng',
  guinsoosragebladeradiant: 'Cuồng Đao Guinsoo Ánh Sáng',
  radiantguinsoosrageblade: 'Cuồng Đao Guinsoo Ánh Sáng',
  jeweledgauntletradiant: 'Găng Bảo Thạch Ánh Sáng',
  radiantjeweledgauntlet: 'Găng Bảo Thạch Ánh Sáng',
  infinityedgeradiant: 'Vô Cực Kiếm Ánh Sáng',
  radiantinfinityedge: 'Vô Cực Kiếm Ánh Sáng',
  gargoylestoneplateradiant: 'Thú Tượng Thạch Giáp Ánh Sáng',
  radiantgargoylestoneplate: 'Thú Tượng Thạch Giáp Ánh Sáng',
  warmogsarmorradiant: 'Giáp Máu Warmog Ánh Sáng',
  radiantwarmogsarmor: 'Giáp Máu Warmog Ánh Sáng',
  rabadonsdeathcapradiant: 'Mũ Phù Thủy Rabadon Ánh Sáng',
  radiantrabadonsdeathcap: 'Mũ Phù Thủy Rabadon Ánh Sáng',
  bluebuffradiant: 'Bùa Xanh Ánh Sáng',
  radiantbluebuff: 'Bùa Xanh Ánh Sáng',
  spearofshojinradiant: 'Ngọn Giáo Shojin Ánh Sáng',
  radiantspearofshojin: 'Ngọn Giáo Shojin Ánh Sáng',
  spiritvisageradiant: 'Giáp Tâm Linh Ánh Sáng',
  radiantspiritvisage: 'Giáp Tâm Linh Ánh Sáng',
  handofjusticeradiant: 'Bàn Tay Công Lý Ánh Sáng',
  randianthandofjustice: 'Bàn Tay Công Lý Ánh Sáng',
  radianthandofjustice: 'Bàn Tay Công Lý Ánh Sáng',
  strikersflailradiant: 'Chùy Đoản Côn Ánh Sáng',
  radiantstrikersflail: 'Chùy Đoản Côn Ánh Sáng',
  deathbladeradiant: 'Kiếm Tử Thần Ánh Sáng',
  radiantdeathblade: 'Kiếm Tử Thần Ánh Sáng',
  giantslayerradiant: 'Diệt Khổng Lồ Ánh Sáng',
  radiantgiantslayer: 'Diệt Khổng Lồ Ánh Sáng',
  lastwhisperradiant: 'Cung Xanh Ánh Sáng',
  radiantlastwhisper: 'Cung Xanh Ánh Sáng',
  bloodthirsterradiant: 'Huyết Kiếm Ánh Sáng',
  radiantbloodthirster: 'Huyết Kiếm Ánh Sáng',
  voidstaffradiant: 'Trượng Hư Vô Ánh Sáng',
  radiantvoidstaff: 'Trượng Hư Vô Ánh Sáng',
  hextechgunbladeradiant: 'Kiếm Súng Hextech Ánh Sáng',
  radianthextechgunblade: 'Kiếm Súng Hextech Ánh Sáng',
  edgeofnightradiant: 'Áo Choàng Bóng Tối Ánh Sáng',
  radiantedgeofnight: 'Áo Choàng Bóng Tối Ánh Sáng',
  krakensfuryradiant: 'Thịnh Nộ Thủy Quái Ánh Sáng',
  radiantkrakensfury: 'Thịnh Nộ Thủy Quái Ánh Sáng',
  steraksgageradiant: 'Móng Vuốt Sterak Ánh Sáng',
  radiantsteraksgage: 'Móng Vuốt Sterak Ánh Sáng',
  archangelsstaffradiant: 'Quyền Trượng Thiên Thần Ánh Sáng',
  radiantarchangelsstaff: 'Quyền Trượng Thiên Thần Ánh Sáng',
  titansresolveradiant: 'Quyền Năng Khổng Lồ Ánh Sáng',
  radianttitansresolve: 'Quyền Năng Khổng Lồ Ánh Sáng',
  morellonomiconradiant: 'Quỷ Thư Morello Ánh Sáng',
  radiantmorellonomicon: 'Quỷ Thư Morello Ánh Sáng',
  adaptivehelmradiant: 'Mũ Thích Nghi Ánh Sáng',
  radiantadaptivehelm: 'Mũ Thích Nghi Ánh Sáng',
  redbuffradiant: 'Bùa Đỏ Ánh Sáng',
  radiantredbuff: 'Bùa Đỏ Ánh Sáng',
  nashorstoothradiant: 'Nanh Nashor Ánh Sáng',
  radiantnashorstooth: 'Nanh Nashor Ánh Sáng',
  dragonsclawradiant: 'Vuốt Rồng Ánh Sáng',
  radiantdragonsclaw: 'Vuốt Rồng Ánh Sáng',
  crownguardradiant: 'Vương Miện Hoàng Gia Kim Cương',
  prismaticcrownguard: 'Vương Miện Hoàng Gia Kim Cương',
  protectorsvowradiant: 'Lời Thề Hộ Vệ Ánh Sáng',
  radiantprotectorsvow: 'Lời Thề Hộ Vệ Ánh Sáng',
  sunfirecaperadiant: 'Áo Choàng Lửa Ánh Sáng',
  radiantsunfirecape: 'Áo Choàng Lửa Ánh Sáng',
  bramblevestradiant: 'Áo Choàng Gai Ánh Sáng',
  radiantbramblevest: 'Áo Choàng Gai Ánh Sáng',
  steadfastheartradiant: 'Trái Tim Kiên Định Ánh Sáng',
  radiantsteadfastheart: 'Trái Tim Kiên Định Ánh Sáng',
  ionicsparkradiant: 'Nỏ Sét Ánh Sáng',
  radiantionicspark: 'Nỏ Sét Ánh Sáng',
  quicksilverradiant: 'Áo Choàng Thủy Ngân Ánh Sáng',
  radiantquicksilver: 'Áo Choàng Thủy Ngân Ánh Sáng',
  evenshroudradiant: 'Giáp Vai Nguyệt Thần Ánh Sáng',
  radiantevenshroud: 'Giáp Vai Nguyệt Thần Ánh Sáng',
};

const TANK_KEYWORDS = [
  'giáp',
  'thú tượng',
  'vuốt rồng',
  'áo choàng gai',
  'áo choàng lửa',
  'vương miện hoàng gia',
  'lời thề hộ vệ',
  'trái tim kiên định',
  'nỏ sét',
  'băng giáp',
  'khiên',
  'warmog',
  'gargoyle',
  'bramble',
  'dragon',
  'sunfire',
  'spirit visage',
  'evenshroud',
  'crownguard',
  'protector',
  'steadfast',
  'ironwill',
  'fimbulwinter',
];

function translateItemName(rawName, dynamicViMap) {
  const raw = String(rawName || '').trim();
  if (!raw) return '';
  const key = normalizeLookupKey(raw);
  if (VI_ITEM_EXACT[key]) {
    return VI_ITEM_EXACT[key];
  }
  if (dynamicViMap && dynamicViMap[key]?.name) {
    return dynamicViMap[key].name;
  }
  return raw;
}

function translateRole(role, items = []) {
  const r = String(role || '').trim();
  if (/chống chịu|chủ lực|phụ sát thương|tướng cầm tạo tác/i.test(r)) {
    return r;
  }
  const joined = (items || []).join(' ').toLowerCase();
  const tankHits = TANK_KEYWORDS.filter((kw) => joined.includes(kw)).length;
  if (tankHits >= 2 || (items.length > 0 && tankHits === items.length)) {
    return 'Chống chịu';
  }
  if (r.toLowerCase().includes('tank')) return 'Chống chịu';
  return 'Chủ lực';
}

function translateDifficulty(diff) {
  const d = String(diff || '').trim().toLowerCase();
  if (d === 'easy') return 'Dễ';
  if (d === 'medium') return 'Trung bình';
  if (d === 'hard') return 'Khó';
  return diff || '';
}

const VI_TRAIT_EXACT = {
  oceansong: 'Beach Pop',
  beachpop: 'Beach Pop',
  mosher: 'Đồ Tể',
  slayer: 'Đồ Tể',
  demonvision: 'Rock',
  rock: 'Rock',
  glitterbomb: 'Hyperpop',
  hyperpop: 'Hyperpop',
  bodyguard: 'Vệ Sĩ',
  virtuosos: 'Cổ Điển',
  classical: 'Cổ Điển',
  choreographer: 'Biên Đạo',
  choreographers: 'Biên Đạo',
  swiftstriker: 'Tốc Kích',
  trickshot: 'Xạ Thuật Sư',
  trickshots: 'Xạ Thuật Sư',
  renegade: 'Ngoại Đạo',
  renegades: 'Ngoại Đạo',
  frontman: 'Hát Chính',
  juggernaut: 'Dũng Sĩ',
  juggernauts: 'Dũng Sĩ',
  arcanist: 'Pháp Sư',
  arcanists: 'Pháp Sư',
  manager: 'Quản Lý',
  prodigy: 'Phi Thường',
  prodigies: 'Phi Thường',
  kda: 'K/DA',
  pentakill: 'Pentakill',
  heartsteel: 'Heartsteel',
  truedamage: 'True Damage',
  jazz: 'Jazz',
  encore: 'Encore',
  hitmaker: 'Hitmaker',
  hitmakers: 'Hitmaker',
  illbeats: 'Illbeats',
  synthwave: 'Synthwave',
  composer: 'Nhạc Sĩ',
  heavenscale: 'Cổ Phong',
  gufeng: 'Cổ Phong',
  edm: 'EDM',
  rnb: 'R&B',
  windblessed: 'Ân Phong',
  melodicheart: 'Du Dương',
  country: 'Đồng Quê',
  recordmogul: 'Hãng Đĩa',
  hypeman: 'Khuấy Động',
  producer: 'Nhà Sản Xuất',
  beatmaster: 'Phối Nhịp',
  onemonsterband: 'Quái Vật Solo',
  superstar: 'Siêu Sao',
  risingstar: 'Tân Binh',
  mysticalinstrument: 'Nhạc Cụ',
  '8bit': '8-Bit',
  boyband: 'Boy Band',
  disco: 'Disco',
  collab: 'Collab',
  emo: 'Emo',
  freestyle: 'Freestyle',
  goth: 'Goth',
  indie: 'Indie',
  mariachi: 'Mariachi',
  tango: 'Tango',
  ionicspark: 'Ionic Spark',
};

const HERO_AUG_COMP_VI = {
  axecrescendo: 'Rìu Khúc Tột Đỉnh',
  renektonheroaugment: 'Lõi Anh Hùng Renekton',
  renekton19heroaugment: 'Lõi Anh Hùng Renekton',
  olafheroaugment: 'Rìu Khúc Tột Đỉnh',
  olaf19heroaugment: 'Rìu Khúc Tột Đỉnh',
  kennenheroaugment: 'Lõi Anh Hùng Kennen',
  kennen19heroaugment: 'Lõi Anh Hùng Kennen',
  eliseheroaugment: 'Lõi Anh Hùng Elise',
  elise19heroaugment: 'Lõi Anh Hùng Elise',
  settheroaugment: 'Lõi Anh Hùng Sett',
  sett19heroaugment: 'Lõi Anh Hùng Sett',
  annieheroaugment: 'Lõi Anh Hùng Annie',
  annie19heroaugment: 'Lõi Anh Hùng Annie',
  lilliaheroaugment: 'Lõi Anh Hùng Lillia',
  lillia19heroaugment: 'Lõi Anh Hùng Lillia',
  lifeguardonduty: 'Renekton Cứu Hộ',
  punchline: 'Cú Đấm Hài Hước',
};

function cleanUnitDisplayName(raw) {
  return String(raw || '')
    .replace(/\bDA_\w+/gi, (m) => m.replace(/^DA_(\d+_)?/i, ''))
    .replace(/\bDA\b/gi, '')
    .replace(/\b19\b/g, '')
    .replace(/19$|18$|17$/g, '')
    .replace(/\bIndie\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function translateTraitName(raw, dynamicTraitMap) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const k = normalizeLookupKey(clean).replace(/(19|18|17)$/, '');
  if (VI_TRAIT_EXACT[k]) return VI_TRAIT_EXACT[k];
  if (dynamicTraitMap && dynamicTraitMap[k]) return dynamicTraitMap[k];
  return clean;
}

function formatVietnameseCompName(comp, traitMap, augViMap) {
  if (!comp || comp.source === 'CoachingTFT') return comp?.name || '';

  const origName = String(comp.name || '');
  const normOrig = normalizeLookupKey(origName).replace(/19/g, '');

  const carries = [];
  for (const cb of comp.carryBuilds || []) {
    const n = cleanUnitDisplayName(cb.champion);
    if (n && !carries.includes(n)) carries.push(n);
  }
  for (const c of comp.carries || []) {
    const n = cleanUnitDisplayName(c);
    if (n && !carries.includes(n)) carries.push(n);
  }
  for (const u of [...(comp.board || [])].sort((a, b) => (b.cost || 0) - (a.cost || 0))) {
    const n = cleanUnitDisplayName(u.name);
    if (n && !carries.includes(n)) carries.push(n);
  }
  const mainCarry = carries[0] || cleanUnitDisplayName(comp.champions?.[0] || 'Flex');
  const secondCarry = carries[1] || cleanUnitDisplayName(comp.champions?.[1] || '');

  // Hero augment / named comp translation
  const heroMatch =
    HERO_AUG_COMP_VI[normalizeLookupKey(origName)] ||
    HERO_AUG_COMP_VI[normOrig];
  if (heroMatch) {
    return heroMatch.toLowerCase().includes(mainCarry.toLowerCase())
      ? heroMatch
      : `${heroMatch} (${mainCarry})`;
  }
  if (augViMap) {
    for (const word of origName.split(/\s+/)) {
      const k = normalizeLookupKey(word);
      if (augViMap[k]?.name && /heroaugment/i.test(origName)) {
        return augViMap[k].name;
      }
    }
  }

  // Pick main trait from comp.traits (skip 1-piece filler if higher count exists)
  let mainTrait = '';
  let bestCount = -1;
  for (const tr of comp.traits || []) {
    const m = String(tr).match(/^(.*?)\s+(\d+)$/);
    const tName = translateTraitName(m ? m[1] : tr, traitMap);
    const cnt = m ? Number(m[2]) : 1;
    if (tName && cnt > bestCount) {
      bestCount = cnt;
      mainTrait = tName;
    }
  }

  // Fallback: translate trait token from original English comp name (e.g. "Rock Trickshots")
  if (!mainTrait) {
    for (const token of origName.split(/[\s,]+/)) {
      const k = normalizeLookupKey(token);
      if (VI_TRAIT_EXACT[k]) {
        mainTrait = VI_TRAIT_EXACT[k];
        break;
      }
    }
  }

  if (mainCarry && mainTrait) {
    const cNorm = mainCarry.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const tNorm = mainTrait.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (cNorm.endsWith(tNorm)) {
      const strippedCarry = mainCarry.replace(new RegExp(`\\s*${mainTrait.replace(/[^a-z0-9]/gi, '')}$`, 'i'), '').trim();
      return strippedCarry ? `${strippedCarry} ${mainTrait}` : mainCarry;
    }
    if (!cNorm.includes(tNorm)) {
      return `${mainCarry} ${mainTrait}`;
    }
  }
  if (mainCarry && secondCarry) {
    return `${mainCarry} ${secondCarry}`;
  }
  return mainCarry || origName;
}

function cleanTftDescription(raw) {
  let s = String(raw || '');
  if (!s) return '';
  s = s.replace(/<br\s*\/?>/gi, '\n');
  const iconTokens = {
    scaleap: 'SMPT',
    scalead: 'SMCK',
    scalehealth: 'Máu',
    scaleas: 'Tốc Đánh',
    scalearmor: 'Giáp',
    scalemr: 'Kháng Phép',
    mana: 'Năng Lượng',
    scalemana: 'Năng Lượng',
    scaleda: 'Khuếch Đại ST',
    scalecrit: 'Tỉ Lệ Chí Mạng',
    scalecritmult: 'ST Chí Mạng',
    scalesv: 'Hút Máu Toàn Phần',
    scaledr: 'Chống Chịu',
    goldcoins: 'vàng',
    star: '★',
  };
  s = s.replace(/\(?%i:([a-zA-Z0-9_]+)%\)?/g, (_, token) => {
    const label = iconTokens[token.toLowerCase()];
    return label ? ` ${label}` : '';
  });
  s = s.replace(/<TFTCurveTable[^>]*\/>/gi, '');
  s = s.replace(/<[^>]+>/g, '');
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').replace(/\s+([.,:;!?)])/g, '$1').replace(/\(\s+/g, '(').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s;
}

const VI_CHAMP_ROLES = {
  apcaster: 'Pháp Sư Phép',
  apcarry: 'Chủ Lực Phép',
  apfighter: 'Đấu Sĩ Phép',
  aptank: 'Đỡ Đòn Phép',
  apreaper: 'Sát Thủ Phép',
  apspecialist: 'Chuyên Gia Phép',
  adcarry: 'Chủ Lực Vật Lý',
  adcaster: 'Đánh Chiêu Vật Lý',
  adfighter: 'Đấu Sĩ Vật Lý',
  adtank: 'Đỡ Đòn Vật Lý',
  adreaper: 'Sát Thủ Vật Lý',
  adspecialist: 'Chuyên Gia Vật Lý',
  htank: 'Đỡ Đòn Hỗn Hợp',
  hspecialist: 'Chuyên Gia Hỗn Hợp',
};

function translateChampRole(role) {
  const s = String(role || '').trim();
  if (!s) return '';
  const k = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return VI_CHAMP_ROLES[k] || s;
}

module.exports = {
  stripViDiacritics,
  normalizeLookupKey,
  VI_ITEM_EXACT,
  VI_TRAIT_EXACT,
  translateItemName,
  translateRole,
  translateDifficulty,
  cleanUnitDisplayName,
  translateTraitName,
  formatVietnameseCompName,
  cleanTftDescription,
  translateChampRole,
};
