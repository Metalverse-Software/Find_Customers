/**
 * Target industries for the criteria builder. `keywords` are Turkish terms used to match a
 * company's categories/description when a provider does not return a canonical industry.
 * Provider-specific mappings (e.g. Google Places types) are added per adapter in Phase 3+.
 */
export type Sector = { key: string; label: string; keywords: string[] };

const SECTOR_LIST: Sector[] = [
  { key: "imalat", label: "İmalat ve üretim", keywords: ["imalat", "üretim", "fabrika", "sanayi"] },
  { key: "metal", label: "Metal ve makine", keywords: ["metal", "makine", "çelik", "döküm", "talaşlı", "cnc"] },
  { key: "otomotiv-yan-sanayi", label: "Otomotiv yan sanayi", keywords: ["otomotiv", "yedek parça", "yan sanayi"] },
  { key: "kimya-plastik", label: "Kimya ve plastik", keywords: ["kimya", "plastik", "boya", "ambalaj", "polimer"] },
  { key: "tekstil", label: "Tekstil ve hazır giyim", keywords: ["tekstil", "konfeksiyon", "hazır giyim", "iplik", "kumaş"] },
  { key: "gida-uretim", label: "Gıda üretimi", keywords: ["gıda", "un", "süt", "et", "unlu mamul", "konserve"] },
  { key: "mobilya", label: "Mobilya ve ağaç ürünleri", keywords: ["mobilya", "ahşap", "orman ürünleri"] },
  { key: "elektrik-elektronik", label: "Elektrik ve elektronik", keywords: ["elektrik", "elektronik", "kablo", "pano", "aydınlatma"] },
  { key: "enerji", label: "Enerji", keywords: ["enerji", "güneş enerjisi", "elektrik üretimi", "doğalgaz"] },
  { key: "insaat", label: "İnşaat ve müteahhitlik", keywords: ["inşaat", "müteahhit", "yapı", "taahhüt"] },
  { key: "yapi-malzemesi", label: "Yapı malzemeleri", keywords: ["yapı malzemesi", "hırdavat", "seramik", "çimento", "nalbur"] },
  { key: "mimarlik-muhendislik", label: "Mimarlık ve mühendislik", keywords: ["mimarlık", "mühendislik", "proje"] },
  { key: "gayrimenkul", label: "Gayrimenkul", keywords: ["emlak", "gayrimenkul", "konut"] },
  { key: "lojistik", label: "Lojistik ve taşımacılık", keywords: ["lojistik", "nakliye", "taşımacılık", "kargo", "depolama"] },
  { key: "toptan-ticaret", label: "Toptan ticaret", keywords: ["toptan", "toptancı", "distribütör", "tedarik"] },
  { key: "perakende", label: "Perakende ve mağazacılık", keywords: ["mağaza", "market", "perakende", "satış"] },
  { key: "dis-ticaret", label: "Dış ticaret (ithalat/ihracat)", keywords: ["ihracat", "ithalat", "dış ticaret"] },
  { key: "e-ticaret", label: "E-ticaret", keywords: ["e-ticaret", "online satış", "internet mağazası"] },
  { key: "otomotiv-ticaret", label: "Otomotiv satış ve servis", keywords: ["oto", "galeri", "servis", "bayi", "lastik"] },
  { key: "yazilim-bilisim", label: "Yazılım ve bilişim", keywords: ["yazılım", "bilişim", "bilgi teknolojileri", "web tasarım", "it"] },
  { key: "reklam-pazarlama", label: "Reklam ve pazarlama", keywords: ["reklam", "ajans", "pazarlama", "dijital ajans", "matbaa"] },
  { key: "danismanlik", label: "Danışmanlık", keywords: ["danışmanlık", "müşavirlik", "consulting"] },
  { key: "muhasebe", label: "Muhasebe ve mali müşavirlik", keywords: ["muhasebe", "mali müşavir", "smmm"] },
  { key: "hukuk", label: "Hukuk büroları", keywords: ["avukat", "hukuk bürosu", "hukuk"] },
  { key: "temizlik-tesis", label: "Temizlik ve tesis yönetimi", keywords: ["temizlik", "tesis yönetimi", "güvenlik hizmetleri"] },
  { key: "insan-kaynaklari", label: "İnsan kaynakları", keywords: ["insan kaynakları", "işe alım", "personel"] },
  { key: "finans-sigorta", label: "Finans ve sigorta", keywords: ["sigorta", "finans", "leasing", "faktoring"] },
  { key: "saglik", label: "Sağlık kuruluşları", keywords: ["hastane", "klinik", "tıp merkezi", "poliklinik"] },
  { key: "dis-hekimligi", label: "Diş hekimliği", keywords: ["diş", "ağız ve diş", "diş kliniği"] },
  { key: "eczane-medikal", label: "Eczane ve medikal", keywords: ["eczane", "medikal", "tıbbi cihaz"] },
  { key: "veteriner", label: "Veteriner", keywords: ["veteriner", "pet"] },
  { key: "egitim", label: "Eğitim kurumları", keywords: ["okul", "kurs", "eğitim", "dershane", "kolej"] },
  { key: "otel-konaklama", label: "Otel ve konaklama", keywords: ["otel", "pansiyon", "konaklama", "apart"] },
  { key: "restoran-kafe", label: "Restoran ve kafe", keywords: ["restoran", "kafe", "lokanta", "cafe"] },
  { key: "turizm-seyahat", label: "Turizm ve seyahat acenteleri", keywords: ["turizm", "seyahat", "tur", "acente"] },
  { key: "guzellik-bakim", label: "Güzellik ve kişisel bakım", keywords: ["kuaför", "güzellik", "estetik", "berber"] },
  { key: "spor-fitness", label: "Spor ve fitness", keywords: ["spor salonu", "fitness", "pilates"] },
  { key: "etkinlik-organizasyon", label: "Etkinlik ve organizasyon", keywords: ["organizasyon", "düğün", "etkinlik", "fuar"] },
  { key: "tarim-hayvancilik", label: "Tarım ve hayvancılık", keywords: ["tarım", "hayvancılık", "çiftlik", "sera", "tohum"] },
];

/** Shown in Turkish alphabetical order, as the user asked. */
export const SECTORS: Sector[] = [...SECTOR_LIST].sort((a, b) => a.label.localeCompare(b.label, "tr-TR"));

const BY_KEY = new Map(SECTORS.map((s) => [s.key, s]));

export function sectorByKey(key: string): Sector | undefined {
  return BY_KEY.get(key);
}
