use regex::Regex;
use std::collections::HashMap;
use std::sync::OnceLock;

use crate::models::UnifiedComp;

#[derive(Debug, Clone, Default)]
pub struct AugViEntry {
    pub id: String,
    pub name: String,
    pub aliases: Vec<String>,
}

#[derive(Debug, Clone, Default)]
pub struct AugmentLookupRef {
    pub api_name: String,
    pub name: String,
    pub en_name: String,
    pub image_url: String,
    pub desc: String,
    pub tier: String,
}

#[derive(Debug, Clone, Default)]
pub struct ItemLookupRef {
    pub name: String,
    pub image_url: String,
    pub desc: String,
}

#[derive(Debug, Clone, Default)]
pub struct ChampLookupRef {
    pub name: String,
    pub image_url: String,
    pub cost: i32,
}

pub fn strip_vi_diacritics(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        let mapped = match ch {
            'à' | 'á' | 'ạ' | 'ả' | 'ã' | 'â' | 'ầ' | 'ấ' | 'ậ' | 'ẩ' | 'ẫ' | 'ă' | 'ằ' | 'ắ' | 'ặ' | 'ẳ' | 'ẵ' => 'a',
            'À' | 'Á' | 'Ạ' | 'Ả' | 'Ã' | 'Â' | 'Ầ' | 'Ấ' | 'Ậ' | 'Ẩ' | 'Ẫ' | 'Ă' | 'Ằ' | 'Ắ' | 'Ặ' | 'Ẳ' | 'Ẵ' => 'A',
            'è' | 'é' | 'ẹ' | 'ẻ' | 'ẽ' | 'ê' | 'ề' | 'ế' | 'ệ' | 'ể' | 'ễ' => 'e',
            'È' | 'É' | 'Ẹ' | 'Ẻ' | 'Ẽ' | 'Ê' | 'Ề' | 'Ế' | 'Ệ' | 'Ể' | 'Ễ' => 'E',
            'ì' | 'í' | 'ị' | 'ỉ' | 'ĩ' => 'i',
            'Ì' | 'Í' | 'Ị' | 'Ỉ' | 'Ĩ' => 'I',
            'ò' | 'ó' | 'ọ' | 'ỏ' | 'õ' | 'ô' | 'ồ' | 'ố' | 'ộ' | 'ổ' | 'ỗ' | 'ơ' | 'ờ' | 'ớ' | 'ợ' | 'ở' | 'ỡ' => 'o',
            'Ò' | 'Ó' | 'Ọ' | 'Ỏ' | 'Õ' | 'Ô' | 'Ồ' | 'Ố' | 'Ộ' | 'Ổ' | 'Ỗ' | 'Ơ' | 'Ờ' | 'Ớ' | 'Ợ' | 'Ở' | 'Ỡ' => 'O',
            'ù' | 'ú' | 'ụ' | 'ủ' | 'ũ' | 'ư' | 'ừ' | 'ứ' | 'ự' | 'ử' | 'ữ' => 'u',
            'Ù' | 'Ú' | 'Ụ' | 'Ủ' | 'Ũ' | 'Ư' | 'Ừ' | 'Ứ' | 'Ự' | 'Ử' | 'Ữ' => 'U',
            'ỳ' | 'ý' | 'ỵ' | 'ỷ' | 'ỹ' => 'y',
            'Ỳ' | 'Ý' | 'Ỵ' | 'Ỷ' | 'Ỹ' => 'Y',
            'đ' => 'd',
            'Đ' => 'D',
            'ñ' => 'n',
            'Ñ' => 'N',
            _ => {
                // Skip Unicode combining diacritical marks
                if ('\u{0300}'..='\u{036f}').contains(&ch) {
                    continue;
                }
                ch
            }
        };
        out.push(mapped);
    }
    out
}

pub fn normalize_lookup_key(s: &str) -> String {
    let mut lower = strip_vi_diacritics(s).trim().to_ascii_lowercase();
    for prefix in [
        "da_",
        "tft19_",
        "tft18_",
        "tft17_",
        "tft16_",
        "tft_item_",
        "tft_augment_",
        "tft_trait_",
        "tft_",
        "component_",
    ] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            lower = rest.to_string();
            break;
        }
    }
    lower.chars().filter(|c| c.is_ascii_alphanumeric()).collect()
}

pub fn normalize_key_simple(s: &str) -> String {
    let mut lower = strip_vi_diacritics(s).trim().to_ascii_lowercase();
    for prefix in [
        "da_",
        "tft19_",
        "tft18_",
        "tft17_",
        "tft_item_",
        "tft_augment_",
        "tft_trait_",
        "tft_",
    ] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            lower = rest.to_string();
            break;
        }
    }
    lower.chars().filter(|c| c.is_ascii_alphanumeric()).collect()
}

fn vi_item_exact() -> &'static HashMap<&'static str, &'static str> {
    static MAP: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();
    MAP.get_or_init(|| {
        HashMap::from([
            // Base components
            ("bfsword", "Kiếm B.F."),
            ("componentbfsword", "Kiếm B.F."),
            ("recurvebow", "Cung Gỗ"),
            ("componentrecurvebow", "Cung Gỗ"),
            ("needlesslylargerod", "Gậy Quá Khổ"),
            ("componentneedlesslylargerod", "Gậy Quá Khổ"),
            ("tearofthegoddess", "Nước Mắt Nữ Thần"),
            ("componenttearofthegoddess", "Nước Mắt Nữ Thần"),
            ("chainvest", "Giáp Lưới"),
            ("componentchainvest", "Giáp Lưới"),
            ("negatroncloak", "Áo Choàng Bạc"),
            ("componentnegatroncloak", "Áo Choàng Bạc"),
            ("giantsbelt", "Đai Khổng Lồ"),
            ("componentgiantsbelt", "Đai Khổng Lồ"),
            ("sparringgloves", "Găng Đấu Tập"),
            ("componentsparringgloves", "Găng Đấu Tập"),
            ("spatula", "Xẻng Vàng"),
            ("componentspatula", "Xẻng Vàng"),
            ("fryingpan", "Chảo Vàng"),
            ("componentfryingpan", "Chảo Vàng"),
            // 36 Standard Completed Items
            ("gargoylestoneplate", "Thú Tượng Thạch Giáp"),
            ("guinsoosrageblade", "Cuồng Đao Guinsoo"),
            ("jeweledgauntlet", "Găng Bảo Thạch"),
            ("arcanegauntlet", "Găng Bảo Thạch"),
            ("warmogsarmor", "Giáp Máu Warmog"),
            ("spearofshojin", "Ngọn Giáo Shojin"),
            ("infinityedge", "Vô Cực Kiếm"),
            ("spiritvisage", "Giáp Tâm Linh"),
            ("redemption", "Giáp Tâm Linh"),
            ("lastwhisper", "Cung Xanh"),
            ("voidstaff", "Trượng Hư Vô"),
            ("thiefsgloves", "Găng Đạo Tặc"),
            ("bloodthirster", "Huyết Kiếm"),
            ("handofjustice", "Bàn Tay Công Lý"),
            ("bluebuff", "Bùa Xanh"),
            ("morellonomicon", "Quỷ Thư Morello"),
            ("sunfirecape", "Áo Choàng Lửa"),
            ("crownguard", "Vương Miện Hoàng Gia"),
            ("strikersflail", "Chùy Đoản Côn"),
            ("guardbreaker", "Chùy Đoản Côn"),
            ("giantslayer", "Diệt Khổng Lồ"),
            ("rabadonsdeathcap", "Mũ Phù Thủy Rabadon"),
            ("edgeofnight", "Áo Choàng Bóng Tối"),
            ("steraksgage", "Móng Vuốt Sterak"),
            ("titansresolve", "Quyền Năng Khổng Lồ"),
            ("hextechgunblade", "Kiếm Súng Hextech"),
            ("protectorsvow", "Lời Thề Hộ Vệ"),
            ("frozenheart", "Lời Thề Hộ Vệ"),
            ("redbuff", "Bùa Đỏ"),
            ("adaptivehelm", "Mũ Thích Nghi"),
            ("deathblade", "Kiếm Tử Thần"),
            ("archangelsstaff", "Quyền Trượng Thiên Thần"),
            ("dragonsclaw", "Vuốt Rồng"),
            ("krakensfury", "Thịnh Nộ Thủy Quái"),
            ("runaanshurricane", "Thịnh Nộ Thủy Quái"),
            ("evenshroud", "Giáp Vai Nguyệt Thần"),
            ("steadfastheart", "Trái Tim Kiên Định"),
            ("nightharvester", "Trái Tim Kiên Định"),
            ("ionicspark", "Nỏ Sét"),
            ("nashorstooth", "Nanh Nashor"),
            ("bramblevest", "Áo Choàng Gai"),
            ("ironwill", "Áo Choàng Gai"),
            ("quicksilver", "Áo Choàng Thủy Ngân"),
            ("fimbulwinter", "Băng Giáp Vĩnh Cửu"),
            // Set 19 Emblems
            ("mosher19emblem", "Ấn Đồ Tể"),
            ("slayeremblem", "Ấn Đồ Tể"),
            ("kda19emblem", "Ấn K/DA"),
            ("kdaemblem", "Ấn K/DA"),
            ("pentakill19emblem", "Ấn Pentakill"),
            ("pentakillemblem", "Ấn Pentakill"),
            ("oceansong19emblem", "Ấn Beach Pop"),
            ("beachpopemblem", "Ấn Beach Pop"),
            ("manager19emblem", "Ấn Quản Lý"),
            ("manageremblem", "Ấn Quản Lý"),
            ("demonvision19emblem", "Ấn Rock"),
            ("rockemblem", "Ấn Rock"),
            ("swiftstriker19emblem", "Ấn Tốc Kích"),
            ("swiftstrikeremblem", "Ấn Tốc Kích"),
            ("hitmaker19emblem", "Ấn Hitmaker"),
            ("hitmakeremblem", "Ấn Hitmaker"),
            ("heartsteel19emblem", "Ấn Heartsteel"),
            ("heartsteelemblem", "Ấn Heartsteel"),
            ("ionicspark19emblem", "Ấn Ionic Spark"),
            ("ionicsparkemblem", "Ấn Ionic Spark"),
            ("emblemchangeme", "Ấn Phi Thường"),
            ("prodigyemblem", "Ấn Phi Thường"),
            ("virtuosos19emblem", "Ấn Cổ Điển"),
            ("classicalemblem", "Ấn Cổ Điển"),
            ("renegade19emblem", "Ấn Ngoại Đạo"),
            ("renegadeemblem", "Ấn Ngoại Đạo"),
            ("frontman19emblem", "Ấn Hát Chính"),
            ("frontmanemblem", "Ấn Hát Chính"),
            ("bodyguard19emblem", "Ấn Vệ Sĩ"),
            ("bodyguardemblem", "Ấn Vệ Sĩ"),
            ("choreographer19emblem", "Ấn Biên Đạo"),
            ("choreographeremblem", "Ấn Biên Đạo"),
            ("arcanist19emblem", "Ấn Pháp Sư"),
            ("arcanistemblem", "Ấn Pháp Sư"),
            ("illbeats19emblem", "Ấn IllBeats"),
            ("illbeatsemblem", "Ấn IllBeats"),
            ("juggernaut19emblem", "Ấn Dũng Sĩ"),
            ("juggernautemblem", "Ấn Dũng Sĩ"),
            ("jazz19emblem", "Ấn Jazz"),
            ("jazzemblem", "Ấn Jazz"),
            ("truedamage19emblem", "Ấn True Damage"),
            ("truedamageemblem", "Ấn True Damage"),
            ("glitterbomb19emblem", "Ấn Hyperpop"),
            ("hyperpopemblem", "Ấn Hyperpop"),
            // Unique & Tactician & Support
            ("bard19uniqueitem", "Tù Và Lữ Khách Của Bard"),
            ("bardshornofthetraveler", "Tù Và Lữ Khách Của Bard"),
            ("heavenscale19dangerousitem", "Cuộn Quái Thú"),
            ("scrollofthebeast", "Cuộn Quái Thú"),
            ("heavenscale19heavenlyprayer", "Cuộn Thỉnh Nguyện Thiên Giới"),
            ("scrollofheavenlyprayer", "Cuộn Thỉnh Nguyện Thiên Giới"),
            ("tacticianscrown", "Vương Miện Chiến Thuật"),
            ("tacticianscape", "Áo Choàng Chiến Thuật"),
            ("tacticiansshield", "Lá Chắn Chiến Thuật"),
            ("zzrotportal", "Thông Đạo Zz'rot"),
            ("randuinsomen", "Khiên Băng Randuin"),
            ("chaliceofpower", "Cốc Sức Mạnh"),
            ("zekesherald", "Tụ Bão Zeke"),
            // Artifacts
            ("artifactmogulsmail", "Giáp Đại Hãn"),
            ("mogulsmail", "Giáp Đại Hãn"),
            ("artifactgoldcollector", "Đại Bác Hải Tặc"),
            ("goldcollector", "Đại Bác Hải Tặc"),
            ("artifactgamblersblade", "Kiếm Của Tay Bạc"),
            ("gamblersblade", "Kiếm Của Tay Bạc"),
            ("artifactnavoriflickerblade", "Đao Chớp"),
            ("flickerblades", "Đao Chớp"),
            ("artifactinfinityforce", "Tam Luyện Kiếm"),
            ("infinityforce", "Tam Luyện Kiếm"),
            ("artifactdawncore", "Lõi Bình Minh"),
            ("dawncore", "Lõi Bình Minh"),
            ("artifacttheindomitable", "Bất Khuất"),
            ("theindomitable", "Bất Khuất"),
            ("artifactmanazane", "Thánh Kiếm Manazane"),
            ("manazane", "Thánh Kiếm Manazane"),
            ("artifactlightshieldcrest", "Huy Hiệu Thánh Khiên"),
            ("lightshieldcrest", "Huy Hiệu Thánh Khiên"),
            ("artifactaegisofdawn", "Khiên Hừng Đông"),
            ("aegisofdawn", "Khiên Hừng Đông"),
            ("artifactfishbones", "Pháo Xương Cá"),
            ("fishbones", "Pháo Xương Cá"),
            ("artifactblightingjewel", "Đá Hắc Hóa"),
            ("blightingjewel", "Đá Hắc Hóa"),
            ("artifactludenstempest", "Bão Tố Luden"),
            ("ludenstempest", "Bão Tố Luden"),
            ("artifactrapidfirecannon", "Đại Bác Liên Thanh"),
            ("rapidfirecannon", "Đại Bác Liên Thanh"),
            ("artifactaegisofdusk", "Khiên Hoàng Hôn"),
            ("aegisofdusk", "Khiên Hoàng Hôn"),
            ("artifactseekersarmguard", "Giáp Tay Seeker"),
            ("seekersarmguard", "Giáp Tay Seeker"),
            ("artifactlichbane", "Kiếm Tai Ương"),
            ("lichbane", "Kiếm Tai Ương"),
            ("artifactdeathsdefiance", "Vũ Khúc Tử Thần"),
            ("deathsdefiance", "Vũ Khúc Tử Thần"),
            ("artifactstatikkshiv", "Dao Điện Statikk"),
            ("statikkshiv", "Dao Điện Statikk"),
            ("artifacthullcrusher", "Thần Búa Tiến Công"),
            ("hullcrusher", "Thần Búa Tiến Công"),
            ("artifacteternalpact", "Khế Ước Vĩnh Hằng"),
            ("eternalpact", "Khế Ước Vĩnh Hằng"),
            ("artifactmittens", "Găng Đấu Sĩ"),
            ("mittens", "Găng Đấu Sĩ"),
            ("itemartifacttalismanofascension", "Bùa Thăng Hoa"),
            ("talismanofascension", "Bùa Thăng Hoa"),
            ("artifactvoidgauntlet", "Găng Hư Không"),
            ("voidgauntlet", "Găng Hư Không"),
            ("artifactwitsend", "Đao Tím"),
            ("witsend", "Đao Tím"),
            ("artifactzhonyasparadox", "Lưỡng Cực Zhonya"),
            ("zhonyasparadox", "Lưỡng Cực Zhonya"),
            ("artifacthellfirehatchet", "Rìu Hỏa Ngục"),
            ("hellfirehatchet", "Rìu Hỏa Ngục"),
            ("artifacttitanichydra", "Rìu Đại Mãng Xà"),
            ("titanichydra", "Rìu Đại Mãng Xà"),
            ("artifactforbiddenidol", "Dị Vật Tai Ương"),
            ("forbiddenidol", "Dị Vật Tai Ương"),
            ("artifactsilvermeredawn", "Chùy Bạch Ngân"),
            ("silvermeredawn", "Chùy Bạch Ngân"),
            ("artifactcappajuice", "Nước Cappa"),
            ("cappajuice", "Nước Cappa"),
            ("artifacthorizonfocus", "Kính Nhắm Ma Pháp"),
            ("horizonfocus", "Kính Nhắm Ma Pháp"),
            // Radiant Items
            ("thiefsglovesradiant", "Găng Đạo Tặc Ánh Sáng"),
            ("radiantthiefsgloves", "Găng Đạo Tặc Ánh Sáng"),
            ("guinsoosragebladeradiant", "Cuồng Đao Guinsoo Ánh Sáng"),
            ("radiantguinsoosrageblade", "Cuồng Đao Guinsoo Ánh Sáng"),
            ("jeweledgauntletradiant", "Găng Bảo Thạch Ánh Sáng"),
            ("radiantjeweledgauntlet", "Găng Bảo Thạch Ánh Sáng"),
            ("infinityedgeradiant", "Vô Cực Kiếm Ánh Sáng"),
            ("radiantinfinityedge", "Vô Cực Kiếm Ánh Sáng"),
            ("gargoylestoneplateradiant", "Thú Tượng Thạch Giáp Ánh Sáng"),
            ("radiantgargoylestoneplate", "Thú Tượng Thạch Giáp Ánh Sáng"),
            ("warmogsarmorradiant", "Giáp Máu Warmog Ánh Sáng"),
            ("radiantwarmogsarmor", "Giáp Máu Warmog Ánh Sáng"),
            ("rabadonsdeathcapradiant", "Mũ Phù Thủy Rabadon Ánh Sáng"),
            ("radiantrabadonsdeathcap", "Mũ Phù Thủy Rabadon Ánh Sáng"),
            ("bluebuffradiant", "Bùa Xanh Ánh Sáng"),
            ("radiantbluebuff", "Bùa Xanh Ánh Sáng"),
            ("spearofshojinradiant", "Ngọn Giáo Shojin Ánh Sáng"),
            ("radiantspearofshojin", "Ngọn Giáo Shojin Ánh Sáng"),
            ("spiritvisageradiant", "Giáp Tâm Linh Ánh Sáng"),
            ("radiantspiritvisage", "Giáp Tâm Linh Ánh Sáng"),
            ("handofjusticeradiant", "Bàn Tay Công Lý Ánh Sáng"),
            ("randianthandofjustice", "Bàn Tay Công Lý Ánh Sáng"),
            ("radianthandofjustice", "Bàn Tay Công Lý Ánh Sáng"),
            ("strikersflailradiant", "Chùy Đoản Côn Ánh Sáng"),
            ("radiantstrikersflail", "Chùy Đoản Côn Ánh Sáng"),
            ("deathbladeradiant", "Kiếm Tử Thần Ánh Sáng"),
            ("radiantdeathblade", "Kiếm Tử Thần Ánh Sáng"),
            ("giantslayerradiant", "Diệt Khổng Lồ Ánh Sáng"),
            ("radiantgiantslayer", "Diệt Khổng Lồ Ánh Sáng"),
            ("lastwhisperradiant", "Cung Xanh Ánh Sáng"),
            ("radiantlastwhisper", "Cung Xanh Ánh Sáng"),
            ("bloodthirsterradiant", "Huyết Kiếm Ánh Sáng"),
            ("radiantbloodthirster", "Huyết Kiếm Ánh Sáng"),
            ("voidstaffradiant", "Trượng Hư Vô Ánh Sáng"),
            ("radiantvoidstaff", "Trượng Hư Vô Ánh Sáng"),
            ("hextechgunbladeradiant", "Kiếm Súng Hextech Ánh Sáng"),
            ("radianthextechgunblade", "Kiếm Súng Hextech Ánh Sáng"),
            ("edgeofnightradiant", "Áo Choàng Bóng Tối Ánh Sáng"),
            ("radiantedgeofnight", "Áo Choàng Bóng Tối Ánh Sáng"),
            ("krakensfuryradiant", "Thịnh Nộ Thủy Quái Ánh Sáng"),
            ("radiantkrakensfury", "Thịnh Nộ Thủy Quái Ánh Sáng"),
            ("steraksgageradiant", "Móng Vuốt Sterak Ánh Sáng"),
            ("radiantsteraksgage", "Móng Vuốt Sterak Ánh Sáng"),
            ("archangelsstaffradiant", "Quyền Trượng Thiên Thần Ánh Sáng"),
            ("radiantarchangelsstaff", "Quyền Trượng Thiên Thần Ánh Sáng"),
            ("titansresolveradiant", "Quyền Năng Khổng Lồ Ánh Sáng"),
            ("radianttitansresolve", "Quyền Năng Khổng Lồ Ánh Sáng"),
            ("morellonomiconradiant", "Quỷ Thư Morello Ánh Sáng"),
            ("radiantmorellonomicon", "Quỷ Thư Morello Ánh Sáng"),
            ("adaptivehelmradiant", "Mũ Thích Nghi Ánh Sáng"),
            ("radiantadaptivehelm", "Mũ Thích Nghi Ánh Sáng"),
            ("redbuffradiant", "Bùa Đỏ Ánh Sáng"),
            ("radiantredbuff", "Bùa Đỏ Ánh Sáng"),
            ("nashorstoothradiant", "Nanh Nashor Ánh Sáng"),
            ("radiantnashorstooth", "Nanh Nashor Ánh Sáng"),
            ("dragonsclawradiant", "Vuốt Rồng Ánh Sáng"),
            ("radiantdragonsclaw", "Vuốt Rồng Ánh Sáng"),
            ("crownguardradiant", "Vương Miện Hoàng Gia Kim Cương"),
            ("prismaticcrownguard", "Vương Miện Hoàng Gia Kim Cương"),
            ("protectorsvowradiant", "Lời Thề Hộ Vệ Ánh Sáng"),
            ("radiantprotectorsvow", "Lời Thề Hộ Vệ Ánh Sáng"),
            ("sunfirecaperadiant", "Áo Choàng Lửa Ánh Sáng"),
            ("radiantsunfirecape", "Áo Choàng Lửa Ánh Sáng"),
            ("bramblevestradiant", "Áo Choàng Gai Ánh Sáng"),
            ("radiantbramblevest", "Áo Choàng Gai Ánh Sáng"),
            ("steadfastheartradiant", "Trái Tim Kiên Định Ánh Sáng"),
            ("radiantsteadfastheart", "Trái Tim Kiên Định Ánh Sáng"),
            ("ionicsparkradiant", "Nỏ Sét Ánh Sáng"),
            ("radiantionicspark", "Nỏ Sét Ánh Sáng"),
            ("quicksilverradiant", "Áo Choàng Thủy Ngân Ánh Sáng"),
            ("radiantquicksilver", "Áo Choàng Thủy Ngân Ánh Sáng"),
            ("evenshroudradiant", "Giáp Vai Nguyệt Thần Ánh Sáng"),
            ("radiantevenshroud", "Giáp Vai Nguyệt Thần Ánh Sáng"),
        ])
    })
}

fn vi_trait_exact() -> &'static HashMap<&'static str, &'static str> {
    static MAP: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();
    MAP.get_or_init(|| {
        HashMap::from([
            ("oceansong", "Beach Pop"),
            ("beachpop", "Beach Pop"),
            ("mosher", "Đồ Tể"),
            ("slayer", "Đồ Tể"),
            ("demonvision", "Rock"),
            ("rock", "Rock"),
            ("glitterbomb", "Hyperpop"),
            ("hyperpop", "Hyperpop"),
            ("bodyguard", "Vệ Sĩ"),
            ("virtuosos", "Cổ Điển"),
            ("classical", "Cổ Điển"),
            ("choreographer", "Biên Đạo"),
            ("choreographers", "Biên Đạo"),
            ("swiftstriker", "Tốc Kích"),
            ("trickshot", "Xạ Thuật Sư"),
            ("trickshots", "Xạ Thuật Sư"),
            ("renegade", "Ngoại Đạo"),
            ("renegades", "Ngoại Đạo"),
            ("frontman", "Hát Chính"),
            ("juggernaut", "Dũng Sĩ"),
            ("juggernauts", "Dũng Sĩ"),
            ("arcanist", "Pháp Sư"),
            ("arcanists", "Pháp Sư"),
            ("manager", "Quản Lý"),
            ("prodigy", "Phi Thường"),
            ("prodigies", "Phi Thường"),
            ("kda", "K/DA"),
            ("pentakill", "Pentakill"),
            ("heartsteel", "Heartsteel"),
            ("truedamage", "True Damage"),
            ("jazz", "Jazz"),
            ("encore", "Encore"),
            ("hitmaker", "Hitmaker"),
            ("hitmakers", "Hitmaker"),
            ("illbeats", "Illbeats"),
            ("synthwave", "Synthwave"),
            ("composer", "Nhạc Sĩ"),
            ("heavenscale", "Cổ Phong"),
            ("gufeng", "Cổ Phong"),
            ("edm", "EDM"),
            ("rnb", "R&B"),
            ("windblessed", "Ân Phong"),
            ("melodicheart", "Du Dương"),
            ("country", "Đồng Quê"),
            ("recordmogul", "Hãng Đĩa"),
            ("hypeman", "Khuấy Động"),
            ("producer", "Nhà Sản Xuất"),
            ("beatmaster", "Phối Nhịp"),
            ("onemonsterband", "Quái Vật Solo"),
            ("superstar", "Siêu Sao"),
            ("risingstar", "Tân Binh"),
            ("mysticalinstrument", "Nhạc Cụ"),
            ("8bit", "8-Bit"),
            ("boyband", "Boy Band"),
            ("disco", "Disco"),
            ("collab", "Collab"),
            ("emo", "Emo"),
            ("freestyle", "Freestyle"),
            ("goth", "Goth"),
            ("indie", "Indie"),
            ("mariachi", "Mariachi"),
            ("tango", "Tango"),
            ("ionicspark", "Ionic Spark"),
        ])
    })
}

fn hero_aug_comp_vi() -> &'static HashMap<&'static str, &'static str> {
    static MAP: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();
    MAP.get_or_init(|| {
        HashMap::from([
            ("axecrescendo", "Rìu Khúc Tột Đỉnh"),
            ("renektonheroaugment", "Lõi Anh Hùng Renekton"),
            ("renekton19heroaugment", "Lõi Anh Hùng Renekton"),
            ("olafheroaugment", "Rìu Khúc Tột Đỉnh"),
            ("olaf19heroaugment", "Rìu Khúc Tột Đỉnh"),
            ("kennenheroaugment", "Lõi Anh Hùng Kennen"),
            ("kennen19heroaugment", "Lõi Anh Hùng Kennen"),
            ("eliseheroaugment", "Lõi Anh Hùng Elise"),
            ("elise19heroaugment", "Lõi Anh Hùng Elise"),
            ("settheroaugment", "Lõi Anh Hùng Sett"),
            ("sett19heroaugment", "Lõi Anh Hùng Sett"),
            ("annieheroaugment", "Lõi Anh Hùng Annie"),
            ("annie19heroaugment", "Lõi Anh Hùng Annie"),
            ("lilliaheroaugment", "Lõi Anh Hùng Lillia"),
            ("lillia19heroaugment", "Lõi Anh Hùng Lillia"),
            ("lifeguardonduty", "Renekton Cứu Hộ"),
            ("punchline", "Cú Đấm Hài Hước"),
        ])
    })
}

const TANK_KEYWORDS: &[&str] = &[
    "giáp",
    "thú tượng",
    "vuốt rồng",
    "áo choàng gai",
    "áo choàng lửa",
    "vương miện hoàng gia",
    "lời thề hộ vệ",
    "trái tim kiên định",
    "nỏ sét",
    "băng giáp",
    "khiên",
    "warmog",
    "gargoyle",
    "bramble",
    "dragon",
    "sunfire",
    "spirit visage",
    "evenshroud",
    "crownguard",
    "protector",
    "steadfast",
    "ironwill",
    "fimbulwinter",
];

pub fn translate_item_name(raw_name: &str, dynamic_vi_map: Option<&HashMap<String, ItemLookupRef>>) -> String {
    let raw = raw_name.trim();
    if raw.is_empty() {
        return String::new();
    }
    let key = normalize_lookup_key(raw);
    if let Some(exact) = vi_item_exact().get(key.as_str()) {
        return (*exact).to_string();
    }
    if let Some(map) = dynamic_vi_map {
        if let Some(found) = map.get(&key) {
            if !found.name.is_empty() {
                return found.name.clone();
            }
        }
    }
    raw.to_string()
}

pub fn translate_role(role: &str, items: &[String]) -> String {
    let r = role.trim();
    let rl = r.to_lowercase();
    if rl.contains("chống chịu")
        || rl.contains("chủ lực")
        || rl.contains("phụ sát thương")
        || rl.contains("tướng cầm tạo tác")
    {
        return r.to_string();
    }
    let joined = items.join(" ").to_lowercase();
    let tank_hits = TANK_KEYWORDS.iter().filter(|kw| joined.contains(**kw)).count();
    if tank_hits >= 2 || (!items.is_empty() && tank_hits == items.len()) {
        return "Chống chịu".to_string();
    }
    if rl.contains("tank") {
        return "Chống chịu".to_string();
    }
    "Chủ lực".to_string()
}

pub fn translate_difficulty(diff: &str) -> String {
    match diff.trim().to_lowercase().as_str() {
        "easy" => "Dễ".to_string(),
        "medium" => "Trung bình".to_string(),
        "hard" => "Khó".to_string(),
        _ => diff.to_string(),
    }
}

pub fn clean_unit_display_name(raw: &str) -> String {
    static RE_DA_TOKEN: OnceLock<Regex> = OnceLock::new();
    static RE_DA_WORD: OnceLock<Regex> = OnceLock::new();
    static RE_19_WORD: OnceLock<Regex> = OnceLock::new();
    static RE_END_SET: OnceLock<Regex> = OnceLock::new();
    static RE_INDIE: OnceLock<Regex> = OnceLock::new();
    static RE_SPACES: OnceLock<Regex> = OnceLock::new();

    let re_da = RE_DA_TOKEN.get_or_init(|| Regex::new(r"(?i)\bDA_(?:\d+_)?").unwrap());
    let re_daw = RE_DA_WORD.get_or_init(|| Regex::new(r"(?i)\bDA\b").unwrap());
    let re_19w = RE_19_WORD.get_or_init(|| Regex::new(r"\b19\b").unwrap());
    let re_end = RE_END_SET.get_or_init(|| Regex::new(r"(?:19|18|17)$").unwrap());
    let re_indie = RE_INDIE.get_or_init(|| Regex::new(r"(?i)\bIndie\b").unwrap());
    let re_sp = RE_SPACES.get_or_init(|| Regex::new(r"\s+").unwrap());

    let s = re_da.replace_all(raw, "");
    let s = re_daw.replace_all(&s, "");
    let s = re_19w.replace_all(&s, "");
    let s = re_end.replace_all(&s, "");
    let s = re_indie.replace_all(&s, "");
    re_sp.replace_all(&s, " ").trim().to_string()
}

pub fn translate_trait_name(raw: &str, dynamic_trait_map: Option<&HashMap<String, String>>) -> String {
    let clean = raw.trim();
    if clean.is_empty() {
        return String::new();
    }
    static RE_TRAIL_NUM: OnceLock<Regex> = OnceLock::new();
    let re_trail = RE_TRAIL_NUM.get_or_init(|| Regex::new(r"(19|18|17)$").unwrap());
    let k = normalize_lookup_key(clean);
    let k = re_trail.replace(&k, "").to_string();
    if let Some(vi) = vi_trait_exact().get(k.as_str()) {
        return (*vi).to_string();
    }
    if let Some(map) = dynamic_trait_map {
        if let Some(found) = map.get(&k) {
            if !found.is_empty() {
                return found.clone();
            }
        }
    }
    clean.to_string()
}

pub fn format_vietnamese_comp_name(
    comp: &UnifiedComp,
    trait_map: &HashMap<String, String>,
    aug_vi_map: &HashMap<String, AugViEntry>,
) -> String {
    if comp.source == "CoachingTFT" {
        return comp.name.clone();
    }
    let orig_name = comp.name.as_str();
    let norm_orig = normalize_lookup_key(orig_name).replace("19", "");

    let mut carries: Vec<String> = Vec::new();
    for cb in &comp.carry_builds {
        let n = clean_unit_display_name(&cb.champion);
        if !n.is_empty() && !carries.contains(&n) {
            carries.push(n);
        }
    }
    for c in &comp.carries {
        let n = clean_unit_display_name(c);
        if !n.is_empty() && !carries.contains(&n) {
            carries.push(n);
        }
    }
    let mut board_sorted = comp.board.clone();
    board_sorted.sort_by(|a, b| b.cost.cmp(&a.cost));
    for u in board_sorted {
        let n = clean_unit_display_name(&u.name);
        if !n.is_empty() && !carries.contains(&n) {
            carries.push(n);
        }
    }
    let main_carry = carries
        .first()
        .cloned()
        .or_else(|| comp.champions.first().map(|c| clean_unit_display_name(c)))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Flex".to_string());
    let second_carry = carries
        .get(1)
        .cloned()
        .or_else(|| comp.champions.get(1).map(|c| clean_unit_display_name(c)))
        .unwrap_or_default();

    let hero_key = normalize_lookup_key(orig_name);
    if let Some(hero_match) = hero_aug_comp_vi()
        .get(hero_key.as_str())
        .or_else(|| hero_aug_comp_vi().get(norm_orig.as_str()))
    {
        if hero_match.to_lowercase().contains(&main_carry.to_lowercase()) {
            return (*hero_match).to_string();
        }
        return format!("{} ({})", hero_match, main_carry);
    }

    if orig_name.to_lowercase().contains("heroaugment") {
        for word in orig_name.split_whitespace() {
            let k = normalize_lookup_key(word);
            if let Some(entry) = aug_vi_map.get(&k) {
                if !entry.name.is_empty() {
                    return entry.name.clone();
                }
            }
        }
    }

    static RE_TRAIT_CNT: OnceLock<Regex> = OnceLock::new();
    let re_tc = RE_TRAIT_CNT.get_or_init(|| Regex::new(r"^(.*?)\s+(\d+)$").unwrap());

    let mut main_trait = String::new();
    let mut best_count: i32 = -1;
    for tr in &comp.traits {
        let (t_name, cnt) = if let Some(caps) = re_tc.captures(tr) {
            (
                translate_trait_name(&caps[1], Some(trait_map)),
                caps[2].parse::<i32>().unwrap_or(1),
            )
        } else {
            (translate_trait_name(tr, Some(trait_map)), 1)
        };
        if !t_name.is_empty() && cnt > best_count {
            best_count = cnt;
            main_trait = t_name;
        }
    }

    if main_trait.is_empty() {
        for token in orig_name.split(|c: char| c.is_whitespace() || c == ',') {
            let k = normalize_lookup_key(token);
            if let Some(t) = vi_trait_exact().get(k.as_str()) {
                main_trait = (*t).to_string();
                break;
            }
        }
    }

    if !main_carry.is_empty() && !main_trait.is_empty() {
        let c_norm: String = main_carry
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .collect::<String>()
            .to_lowercase();
        let t_norm: String = main_trait
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .collect::<String>()
            .to_lowercase();
        if !t_norm.is_empty() && c_norm.ends_with(&t_norm) {
            let stripped = main_carry
                .strip_suffix(&main_trait)
                .unwrap_or(&main_carry)
                .trim();
            return if stripped.is_empty() {
                main_carry
            } else {
                format!("{} {}", stripped, main_trait)
            };
        }
        if !t_norm.is_empty() && !c_norm.contains(&t_norm) {
            return format!("{} {}", main_carry, main_trait);
        }
    }

    if !main_carry.is_empty() && !second_carry.is_empty() {
        return format!("{} {}", main_carry, second_carry);
    }
    if !main_carry.is_empty() {
        main_carry
    } else {
        orig_name.to_string()
    }
}

pub fn clean_tft_description(raw: &str) -> String {
    if raw.is_empty() {
        return String::new();
    }
    static RE_BR: OnceLock<Regex> = OnceLock::new();
    static RE_ICON: OnceLock<Regex> = OnceLock::new();
    static RE_HTML: OnceLock<Regex> = OnceLock::new();
    static RE_WS: OnceLock<Regex> = OnceLock::new();
    static RE_PUNCT: OnceLock<Regex> = OnceLock::new();
    static RE_NL: OnceLock<Regex> = OnceLock::new();

    let re_br = RE_BR.get_or_init(|| Regex::new(r"(?i)<br\s*/?>").unwrap());
    let re_icon = RE_ICON.get_or_init(|| Regex::new(r"\(?%i:([a-zA-Z0-9_]+)%\)?").unwrap());
    let re_html = RE_HTML.get_or_init(|| Regex::new(r"<[^>]+>").unwrap());
    let re_ws = RE_WS.get_or_init(|| Regex::new(r"[ \t]+").unwrap());
    let re_punct = RE_PUNCT.get_or_init(|| Regex::new(r"\s+([.,:;!?)])").unwrap());
    let re_nl = RE_NL.get_or_init(|| Regex::new(r"\n{3,}").unwrap());

    let s = re_br.replace_all(raw, "\n");
    let s = re_icon.replace_all(&s, |caps: &regex::Captures| {
        let token = caps[1].to_ascii_lowercase();
        let label = match token.as_str() {
            "scaleap" => "SMPT",
            "scalead" => "SMCK",
            "scalehealth" => "Máu",
            "scaleas" => "Tốc Đánh",
            "scalearmor" => "Giáp",
            "scalemr" => "Kháng Phép",
            "mana" | "scalemana" => "Năng Lượng",
            "scaleda" => "Khuếch Đại ST",
            "scalecrit" => "Tỉ Lệ Chí Mạng",
            "scalecritmult" => "ST Chí Mạng",
            "scalesv" => "Hút Máu Toàn Phần",
            "scaledr" => "Chống Chịu",
            "goldcoins" => "vàng",
            "star" => "★",
            _ => "",
        };
        if label.is_empty() {
            String::new()
        } else {
            format!(" {}", label)
        }
    });
    let s = re_html.replace_all(&s, "");
    let lines: Vec<String> = s
        .split('\n')
        .map(|line| {
            let l = re_ws.replace_all(line, " ");
            let l = re_punct.replace_all(&l, "$1");
            l.replace("( ", "(").trim().to_string()
        })
        .collect();
    let joined = lines.join("\n");
    re_nl.replace_all(&joined, "\n\n").trim().to_string()
}

pub fn translate_champ_role(role: &str) -> String {
    let clean = role.trim();
    if clean.is_empty() {
        return String::new();
    }
    let k: String = clean
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    match k.as_str() {
        "apcaster" => "Pháp Sư Phép".to_string(),
        "apcarry" => "Chủ Lực Phép".to_string(),
        "apfighter" => "Đấu Sĩ Phép".to_string(),
        "aptank" => "Đỡ Đòn Phép".to_string(),
        "apreaper" => "Sát Thủ Phép".to_string(),
        "apspecialist" => "Chuyên Gia Phép".to_string(),
        "adcarry" => "Chủ Lực Vật Lý".to_string(),
        "adcaster" => "Đánh Chiêu Vật Lý".to_string(),
        "adfighter" => "Đấu Sĩ Vật Lý".to_string(),
        "adtank" => "Đỡ Đòn Vật Lý".to_string(),
        "adreaper" => "Sát Thủ Vật Lý".to_string(),
        "adspecialist" => "Chuyên Gia Vật Lý".to_string(),
        "htank" => "Đỡ Đòn Hỗn Hợp".to_string(),
        "hspecialist" => "Chuyên Gia Hỗn Hợp".to_string(),
        _ => clean.to_string(),
    }
}
