import { trSearchKey } from "@/lib/tr/normalize";

/** Well-known chains in Türkiye. A company whose name starts with one of these is not "bağımsız". */
const CHAINS = [
  // Market
  "A101", "A 101", "ŞOK Market", "Migros", "CarrefourSA", "Macrocenter", "File Market", "Hakmar", "Metro Market", "Kim Market", "Onur Market", "Happy Center",
  // Yeme içme
  "Starbucks", "Kahve Dünyası", "Espressolab", "Gloria Jean's", "Caribou Coffee", "Burger King", "McDonald's", "KFC", "Popeyes", "Domino's", "Little Caesars", "Pizza Hut",
  "Terra Pizza", "Pizza Lazza", "Simit Sarayı", "Köfteci Yusuf", "Köfteci Ramiz", "Tavuk Dünyası", "Baydöner", "Usta Dönerci", "Komagene", "Oses Çiğ Köfte", "Subway", "Sbarro",
  "Arby's", "Mado", "Midpoint", "BigChefs", "HD İskender", "Pidem", "Bursa Kebap Evi", "Krispy Kreme",
  // Perakende
  "LC Waikiki", "DeFacto", "Koton", "Mavi Jeans", "Boyner", "Penti", "Madame Coco", "English Home", "Gratis", "Watsons", "Rossmann", "EVE Shop", "Teknosa",
  "MediaMarkt", "Media Markt", "Vatan Bilgisayar", "Koçtaş", "Bauhaus", "IKEA", "Tekzen", "Decathlon", "D&R", "Colin's", "Zara", "H&M", "Bershka",
  // Mobilya ve beyaz eşya bayileri
  "Arçelik", "Beko", "Vestel", "Bosch", "Siemens", "Bellona", "İstikbal", "Doğtaş", "Kelebek Mobilya", "Yataş", "Enza Home", "Çilek Mobilya",
  // Akaryakıt ve oto
  "Opet", "Shell", "Petrol Ofisi", "TotalEnergies", "Aytemiz", "Euromaster", "Otokoç", "Lassa",
  // Kargo
  "Aras Kargo", "Yurtiçi Kargo", "MNG Kargo", "Sürat Kargo", "UPS Kargo", "DHL", "FedEx", "Trendyol Express", "HepsiJet",
  // Sağlık, spor, güzellik, eğitim
  "Acıbadem", "Memorial", "Medical Park", "Medicana", "Medipol", "Dünyagöz", "Dentakay", "MACFit", "Mars Athletic", "Bahçeşehir Koleji", "Doğa Koleji", "Final Okulları", "Uğur Okulları",
  // Emlak, seyahat, telekom
  "RE/MAX", "Remax", "Century 21", "Coldwell Banker", "Keller Williams", "Turyap", "Etstur", "Jolly Tur", "Setur", "Turkcell", "Vodafone", "Türk Telekom", "Hilton", "Radisson", "Ibis",
];

/** Short or common words: a chain only when they are the whole name ("Karaca Mobilya" is not Karaca). */
const EXACT = new Set(["BİM", "FLO", "Karaca", "UPS", "PTT", "Mavi"].map((c) => trSearchKey(c)));

const KEYS = CHAINS.map((c) => trSearchKey(c));

export function isKnownChain(name: string): boolean {
  const key = `${trSearchKey(name)} `;
  return EXACT.has(key.trim()) || KEYS.some((k) => key.startsWith(`${k} `));
}
