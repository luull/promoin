/**
 * Smart Promo Finder: mengubah kalimat bebas seperti "kopi di bawah 15rb di
 * jaksel" menjadi filter (brand, jenis menu, harga, diskon, lokasi, kata kunci),
 * lalu mengurutkan promo dari yang paling worth it.
 *
 * Semua berjalan di browser atas katalog yang sudah dimuat (lihat
 * getAllActiveProducts dan getOutletLocations), jadi tidak ada request per ketikan.
 */
import { BrandKey, Product, brands } from "../types/products";
import { OutletLocation } from "../types/outlets";

// ============================================================
// TIPE
// ============================================================

export type PromoTag =
  | "coffee"
  | "non-coffee"
  | "tea"
  | "matcha"
  | "chocolate"
  | "fruity"
  | "blended"
  | "food"
  | "1l";

export type PromoSort = "worth" | "discount" | "cheapest" | "savings";

export type PromoQuery = {
  brands: BrandKey[];
  tags: PromoTag[];
  /** "any" kalau pembeli menulis "atau", misalnya "kopi atau teh". */
  tagMode: "all" | "any";
  minPrice: number | null;
  maxPrice: number | null;
  minDiscount: number | null;
  /** Nama lokasi yang sudah dinormalisasi, misalnya "jakarta selatan". */
  location: string | null;
  terms: string[];
  sort: PromoSort | null;
};

export type PromoFilterKey =
  | "brands"
  | "tags"
  | "price"
  | "discount"
  | "location"
  | "terms";

export type PromoFilterChip = { key: PromoFilterKey; label: string };

export type PromoResult = {
  product: Product;
  discountPercent: number;
  savings: number;
  score: number;
  /** Jumlah outlet brand ini di lokasi yang dicari, null kalau tanpa lokasi. */
  outletCount: number | null;
};

export type PromoRelaxation = {
  key: PromoFilterKey;
  label: string;
  query: string;
  count: number;
};

type PromoEntry = Omit<PromoResult, "outletCount"> & {
  tags: Set<PromoTag>;
  haystack: string;
};

export type LocationIndex = {
  outlets: { brand: string; haystack: string }[];
  /** Nama kota/area yang dikenali tanpa kata "di", terpanjang lebih dulu. */
  areas: string[];
};

export type PromoIndex = {
  entries: PromoEntry[];
  locations: LocationIndex;
  /** Brand yang punya produk di katalog (brand tersembunyi tidak ikut). */
  availableBrands: Set<string>;
};

// ============================================================
// LABEL & KAMUS
// ============================================================

export const PROMO_SORT_LABELS: Record<PromoSort, string> = {
  worth: "Paling worth it",
  discount: "Diskon terbesar",
  cheapest: "Termurah",
  savings: "Hemat terbanyak",
};

export const PROMO_TAG_LABELS: Record<PromoTag, string> = {
  coffee: "Kopi",
  "non-coffee": "Non-kopi",
  tea: "Teh",
  matcha: "Matcha",
  chocolate: "Cokelat",
  fruity: "Buah & segar",
  blended: "Frappe & blended",
  food: "Makanan & snack",
  "1l": "Ukuran 1L",
};

export const PROMO_SUGGESTIONS = [
  "Kopi di bawah Rp15.000",
  "Non kopi termurah",
  "Diskon 50%",
  "Teh di bawah 25rb",
  "Makanan murah",
  "Matcha",
  "Kopi di Jakarta Selatan",
  "Kopi 1L",
];

/** Kata untuk menulis ulang filter jadi query (harus bisa diparse lagi). */
const TAG_QUERY_WORD: Record<PromoTag, string> = {
  coffee: "kopi",
  "non-coffee": "non kopi",
  tea: "teh",
  matcha: "matcha",
  chocolate: "cokelat",
  fruity: "buah",
  blended: "frappe",
  food: "makanan",
  "1l": "1L",
};

const SIZE_KEYWORDS: [string, PromoTag][] = [
  ["1 liter", "1l"],
  ["1liter", "1l"],
  ["1 l", "1l"],
  ["1l", "1l"],
  ["literan", "1l"],
  ["liter", "1l"],
];

const TAG_KEYWORDS: [string, PromoTag][] = [
  ["non kopi", "non-coffee"],
  ["nonkopi", "non-coffee"],
  ["non coffee", "non-coffee"],
  ["noncoffee", "non-coffee"],
  ["tanpa kopi", "non-coffee"],
  ["bukan kopi", "non-coffee"],
  ["kopi", "coffee"],
  ["coffee", "coffee"],
  ["ngopi", "coffee"],
  ["teh", "tea"],
  ["tea", "tea"],
  ["ngeteh", "tea"],
  ["matcha", "matcha"],
  ["cokelat", "chocolate"],
  ["coklat", "chocolate"],
  ["chocolate", "chocolate"],
  ["choco", "chocolate"],
  ["makanan", "food"],
  ["makan", "food"],
  ["food", "food"],
  ["snack", "food"],
  ["cemilan", "food"],
  ["camilan", "food"],
  ["ngemil", "food"],
  ["bakery", "food"],
  ["pastry", "food"],
  ["dessert", "food"],
  ["ice blended", "blended"],
  ["blended", "blended"],
  ["frappe", "blended"],
  ["frappuccino", "blended"],
  ["frappucino", "blended"],
  ["shake", "blended"],
  ["smoothie", "blended"],
  ["buah", "fruity"],
  ["fruit", "fruity"],
  ["fruity", "fruity"],
  ["segar", "fruity"],
  ["seger", "fruity"],
  ["refresher", "fruity"],
  ["refreshing", "fruity"],
];

const BRAND_ALIASES: [string, BrandKey][] = [
  ["kopi kenangan", "kopken"],
  ["kopken", "kopken"],
  ["kenangan", "kopken"],
  ["fore coffee", "fore"],
  ["fore", "fore"],
  ["tomoro coffee", "tomoro"],
  ["tomoro", "tomoro"],
  ["starbucks", "starbuck"],
  ["starbuck", "starbuck"],
  ["sbux", "starbuck"],
  ["cha gee", "chagee"],
  ["chagee", "chagee"],
];

const SORT_KEYWORDS: [string, PromoSort][] = [
  ["paling murah", "cheapest"],
  ["termurah", "cheapest"],
  ["murah", "cheapest"],
  ["murmer", "cheapest"],
  ["diskon terbesar", "discount"],
  ["diskon paling besar", "discount"],
  ["diskon gede", "discount"],
  ["diskon besar", "discount"],
  ["promo terbesar", "discount"],
  ["hemat terbanyak", "savings"],
  ["paling hemat", "worth"],
  ["terhemat", "worth"],
  ["worth it", "worth"],
  ["worthit", "worth"],
  ["worth", "worth"],
  ["best deal", "worth"],
  ["terbaik", "worth"],
  ["hemat", "worth"],
];

const LOCATION_ALIASES: Record<string, string> = {
  jaksel: "jakarta selatan",
  jakbar: "jakarta barat",
  jaktim: "jakarta timur",
  jakut: "jakarta utara",
  jakpus: "jakarta pusat",
  tangsel: "tangerang selatan",
  jkt: "jakarta",
};

/** Kata yang tidak dipakai sebagai kata kunci menu. */
const STOPWORDS = new Set([
  "mau", "cari", "carikan", "cariin", "ada", "yang", "yg", "promo", "promonya",
  "menu", "minuman", "minum", "harga", "harganya", "dong", "aja", "saja",
  "please", "tolong", "buat", "untuk", "utk", "apa", "dengan", "dgn", "dan",
  "atau", "or", "and", "paling", "lagi", "nih", "sih", "deh", "ya", "yah",
  "gue", "gw", "aku", "saya", "pengen", "pingin", "ingin", "butuh", "beli",
  "order", "pesan", "pesen", "rekomendasi", "rekomen", "rekom", "enak", "the",
  "in", "at", "of", "for", "diskon", "disc", "discount", "potongan", "off",
  "rp", "ribu", "rb", "k", "di", "ke", "dari", "bawah", "atas", "sampai",
  "hingga", "juga", "semua", "all", "brand", "outlet", "toko", "es",
  "panas", "dingin", "ukuran", "size", "yg", "terus", "banget",
]);

/** Sinonim Indonesia-Inggris untuk kata kunci (nama menu kebanyakan Inggris). */
const TERM_SYNONYMS: Record<string, string[]> = {
  susu: ["milk"],
  milk: ["susu"],
  keju: ["cheese"],
  cheese: ["keju"],
  stroberi: ["strawberry"],
  alpukat: ["avocado"],
  avocado: ["alpukat"],
  pisang: ["banana"],
  karamel: ["caramel"],
  caramel: ["karamel"],
  vanila: ["vanilla"],
  kelapa: ["coconut", "coco"],
  melati: ["jasmine"],
  amerikano: ["americano"],
  kapucino: ["cappuccino"],
  cappucino: ["cappuccino"],
  late: ["latte"],
  madu: ["honey", "manuka"],
  honey: ["madu"],
  jeruk: ["orange", "lemon", "citrus", "yuzu"],
  persik: ["peach"],
  leci: ["lychee"],
  mangga: ["mango"],
  kacang: ["peanut", "almond", "pistachio", "nut"],
  sapi: ["beef"],
  ayam: ["chicken"],
  daging: ["beef", "chicken"],
  kue: ["cake", "muffin", "cookie"],
  roti: ["bread", "toast", "croissant", "sandwich"],
};

// ============================================================
// NORMALISASI
// ============================================================

const DIACRITICS = /[\u0300-\u036f]/g;

/** Huruf kecil tanpa aksen, hanya huruf/angka dipisah satu spasi. */
function toSearchText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Seperti toSearchText, tapi mempertahankan simbol harga/diskon (Rp15.000, 50%, <). */
function normalizeQuery(value: string) {
  return value
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .toLowerCase()
    .replace(/([a-z])-(?=[a-z])/g, "$1 ")
    .replace(/[^a-z0-9.,%<>=+\-±≤≥/\s]/g, " ")
    .replace(/\//g, " / ")
    .replace(/(^|[^0-9])[.,]+/g, "$1 ")
    .replace(/[.,]+(?=[^0-9]|$)/g, " ")
    .replace(/\s*(<=|>=|<|>|≤|≥)\s*/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string) {
  return value.replace(/(^|\s)([a-z])/g, (_, space, char) => space + char.toUpperCase());
}

export function formatRupiah(value: number) {
  return `Rp${Math.round(value).toLocaleString("id-ID")}`;
}

/** Label ringkas untuk chip: 15000 -> "Rp15rb", 9500 -> "Rp9,5rb" (atau "9,5rb"). */
export function formatShortRupiah(value: number, { withRp = true } = {}) {
  const amount = `${(Math.round(value / 100) / 10).toLocaleString("id-ID")}rb`;
  return withRp ? `Rp${amount}` : amount;
}

function hasPhrase(text: string, phrase: string) {
  return ` ${text} `.includes(` ${phrase} `);
}

/** Menghapus setiap frasa utuh yang ditemukan dan memanggil onMatch untuk nilainya. */
function takePhrases<T>(
  text: string,
  entries: [string, T][],
  onMatch: (value: T) => void,
) {
  let rest = ` ${text} `;
  const sorted = [...entries].sort((a, b) => b[0].length - a[0].length);

  for (const [phrase, value] of sorted) {
    const needle = ` ${phrase} `;
    while (rest.includes(needle)) {
      rest = rest.replace(needle, "  ");
      onMatch(value);
    }
  }

  return rest.replace(/\s+/g, " ").trim();
}

/** Menghapus match pertama yang diterima onMatch. */
function takeFirstMatch(
  text: string,
  pattern: RegExp,
  onMatch: (match: RegExpExecArray) => boolean,
) {
  const regex = new RegExp(pattern.source, "g");
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text))) {
    if (onMatch(match)) {
      const rest = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
      return rest.replace(/\s+/g, " ").trim();
    }
    if (match[0].length === 0) regex.lastIndex++;
  }

  return text;
}

// ============================================================
// HARGA & DISKON
// ============================================================

// Grup: (rp)(angka)(satuan)(an). "Rp15.000", "15rb", "15 ribu", "15k", "15rban".
const AMOUNT = String.raw`(rp\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(ribu|rb|k)?(\s*-?\s*an)?(?![a-z0-9])`;

const RANGE_PATTERN = new RegExp(
  String.raw`(?:^| )(?:(?:antara|dari)\s+)?${AMOUNT}\s*(?:-|s ?\/ ?d|sampai|sampe|hingga|dan|to)\s*${AMOUNT}`,
);
const MAX_PATTERN = new RegExp(
  String.raw`(?:^| )(?:(?:di ?)?bawah|kurang dari|kurang|maks(?:imal)?|max(?:imal|imum)?|budget|budjet|bujet|under|below|sampai|sampe|hingga|(?:tidak|gak|ga|nggak|ngga|gk) lebih dari|paling mahal|cuma|cuman|modal|<=|<|≤)\s*${AMOUNT}`,
);
const MIN_PATTERN = new RegExp(
  String.raw`(?:^| )(?:(?:di ?)?atas|lebih dari|min(?:imal|imum)?|mulai(?: dari)?|dari|over|above|>=|>|≥)\s*${AMOUNT}`,
);
const AROUND_PATTERN = new RegExp(
  String.raw`(?:^| )(?:sekitar|kisaran|kurang lebih|range|±|\+-)\s*${AMOUNT}`,
);
const BARE_AMOUNT_PATTERN = new RegExp(String.raw`(?:^| )${AMOUNT}`);

const DISCOUNT_OPERATOR = String.raw`(?:(?:min(?:imal|imum)?|di ?atas|lebih dari|>=|>|≥)\s*)?`;
const PERCENT_PATTERN = new RegExp(
  String.raw`(?:^| )(?:(?:diskon|disc|discount|potongan|promo|off)\s*)?${DISCOUNT_OPERATOR}(\d{1,2})\s*(?:%|persen)(?:\s*(?:off|ke ?atas|lebih|\+))?(?= |$)`,
);
const DISCOUNT_WORD_PATTERN = new RegExp(
  String.raw`(?:^| )(?:diskon|disc|discount|potongan)\s*${DISCOUNT_OPERATOR}(\d{1,2})(?:\s*(?:ke ?atas|\+))?(?= |$)`,
);

type AmountParts = {
  hasRp: boolean;
  /** Angka seperti yang ditulis, sebelum dikali 1.000. */
  number: number;
  value: number;
  hasUnit: boolean;
  isAround: boolean;
};

function readAmount(match: RegExpExecArray, offset: number): AmountParts | null {
  const raw = match[offset + 1];
  if (!raw) return null;

  const grouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(raw);
  const number = grouped
    ? Number(raw.replace(/[.,]/g, ""))
    : Number(raw.replace(",", "."));

  if (!Number.isFinite(number) || number <= 0) return null;

  const hasUnit = Boolean(match[offset + 2]);
  // Tidak ada menu di bawah Rp1.000, jadi "di bawah 15" berarti Rp15.000.
  const value = hasUnit || number < 1000 ? number * 1000 : number;

  return {
    hasRp: Boolean(match[offset]),
    number,
    value: Math.round(value),
    hasUnit,
    isAround: Boolean(match[offset + 3]),
  };
}

function roundTo500(value: number) {
  return Math.max(500, Math.round(value / 500) * 500);
}

// ============================================================
// LOKASI
// ============================================================

function buildLocationIndex(outlets: OutletLocation[]): LocationIndex {
  const areas = new Set<string>(Object.keys(LOCATION_ALIASES));

  const indexed = outlets.map((outlet) => {
    for (const value of [
      outlet.city_or_regency,
      outlet.city,
      outlet.regency,
      outlet.area,
    ]) {
      const area = toSearchText(value);
      if (!area) continue;

      areas.add(area);
      const short = area.replace(/^(kota|kabupaten|kab) /, "");
      if (short.length >= 4) areas.add(short);
    }

    return {
      brand: outlet.brand,
      haystack: toSearchText(
        [
          outlet.city_or_regency,
          outlet.city,
          outlet.regency,
          outlet.area,
          outlet.name,
          outlet.address,
        ].join(" "),
      ),
    };
  });

  return {
    outlets: indexed,
    areas: [...areas].sort((a, b) => b.length - a.length),
  };
}

function expandLocation(words: string[]) {
  return words
    .map((word) => LOCATION_ALIASES[word] ?? word)
    .join(" ")
    .trim();
}

function hasOutletIn(locations: LocationIndex, location: string) {
  return locations.outlets.some((outlet) => hasPhrase(outlet.haystack, location));
}

/** Jumlah outlet di lokasi itu, hanya dari brand yang sedang tampil. */
export function countPromoOutlets(index: PromoIndex, location: string) {
  return index.locations.outlets.filter(
    (outlet) =>
      index.availableBrands.has(outlet.brand) &&
      hasPhrase(outlet.haystack, location),
  ).length;
}

function countOutletsByBrand(locations: LocationIndex, location: string) {
  const counts = new Map<string, number>();

  for (const outlet of locations.outlets) {
    if (hasPhrase(outlet.haystack, location)) {
      counts.set(outlet.brand, (counts.get(outlet.brand) ?? 0) + 1);
    }
  }

  return counts;
}

const LOCATION_MARKER = /(?:^| )(?:di|dekat|deket|daerah|area|sekitar|sekitaran|wilayah|lokasi|kawasan|near)\s+(.+)$/;

// ============================================================
// PARSER
// ============================================================

export function emptyPromoQuery(): PromoQuery {
  return {
    brands: [],
    tags: [],
    tagMode: "all",
    minPrice: null,
    maxPrice: null,
    minDiscount: null,
    location: null,
    terms: [],
    sort: null,
  };
}

function addUnique<T>(list: T[], value: T) {
  if (!list.includes(value)) list.push(value);
}

export function parsePromoQuery(
  input: string,
  locations: LocationIndex = { outlets: [], areas: Object.keys(LOCATION_ALIASES) },
): PromoQuery {
  const query = emptyPromoQuery();
  let text = normalizeQuery(input);

  if (!text) return query;

  if (/(^| )(atau|or)( |$)/.test(text) || text.includes("/")) {
    query.tagMode = "any";
  }

  // 1L dulu agar angka "1" tidak dibaca sebagai harga.
  text = takePhrases(text, SIZE_KEYWORDS, (tag) => addUnique(query.tags, tag));

  // Diskon sebelum harga agar "di atas 40%" tidak dibaca sebagai harga.
  for (const pattern of [PERCENT_PATTERN, DISCOUNT_WORD_PATTERN]) {
    text = takeFirstMatch(text, pattern, (match) => {
      const percent = Number(match[1]);
      if (!percent || percent > 90) return false;
      query.minDiscount = percent;
      return true;
    });
    if (query.minDiscount !== null) break;
  }

  text = takeFirstMatch(text, RANGE_PATTERN, (match) => {
    const from = readAmount(match, 1);
    const to = readAmount(match, 5);
    if (!from || !to) return false;
    query.minPrice = Math.min(from.value, to.value);
    query.maxPrice = Math.max(from.value, to.value);
    return true;
  });

  if (query.maxPrice === null) {
    text = takeFirstMatch(text, MAX_PATTERN, (match) => {
      const amount = readAmount(match, 1);
      if (!amount) return false;
      query.maxPrice = amount.value;
      return true;
    });
  }

  if (query.minPrice === null) {
    text = takeFirstMatch(text, MIN_PATTERN, (match) => {
      const amount = readAmount(match, 1);
      if (!amount) return false;
      query.minPrice = amount.value;
      return true;
    });
  }

  const setAround = (value: number) => {
    query.minPrice = roundTo500(value * 0.8);
    query.maxPrice = roundTo500(value * 1.2);
  };

  if (query.minPrice === null && query.maxPrice === null) {
    text = takeFirstMatch(text, AROUND_PATTERN, (match) => {
      const amount = readAmount(match, 1);
      if (!amount) return false;
      setAround(amount.value);
      return true;
    });
  }

  if (query.minPrice === null && query.maxPrice === null) {
    // Angka tanpa kata kunci dianggap budget kalau jelas berupa harga
    // ("kopi 15rb", "Rp15.000", "15000"). "15rban" = kisaran.
    text = takeFirstMatch(text, BARE_AMOUNT_PATTERN, (match) => {
      const amount = readAmount(match, 1);
      if (!amount) return false;
      if (amount.isAround) {
        setAround(amount.value);
        return true;
      }
      if (!amount.hasRp && !amount.hasUnit && amount.number < 1000) {
        return false;
      }
      query.maxPrice = amount.value;
      return true;
    });
  }

  text = takePhrases(text, SORT_KEYWORDS, (sort) => {
    query.sort ??= sort;
  });
  text = takePhrases(text, BRAND_ALIASES, (brand) => addUnique(query.brands, brand));
  text = takePhrases(text, TAG_KEYWORDS, (tag) => addUnique(query.tags, tag));

  if (query.tags.includes("coffee") && query.tags.includes("non-coffee")) {
    query.tagMode = "any";
  }

  // Lokasi eksplisit: "di jaksel", "dekat bekasi", "area depok".
  const marker = LOCATION_MARKER.exec(text);
  if (marker) {
    const words = marker[1]
      .split(" ")
      .map(toSearchText)
      .filter((word) => word && !STOPWORDS.has(word));

    if (words.length > 0) {
      // Ambil kata terpanjang yang cocok dengan outlet, sisanya jadi kata kunci.
      let used = 0;
      for (let size = words.length; size > 0; size--) {
        if (hasOutletIn(locations, expandLocation(words.slice(0, size)))) {
          used = size;
          break;
        }
      }

      const locationWords = used > 0 ? words.slice(0, used) : words;
      query.location = expandLocation(locationWords);
      text = [text.slice(0, marker.index), ...words.slice(locationWords.length)].join(" ");
    }
  }

  // Lokasi tanpa kata "di": "kopi bekasi", "americano jaksel".
  if (!query.location) {
    const plain = toSearchText(text);
    const area = locations.areas.find((name) => hasPhrase(plain, name));

    if (area) {
      query.location = LOCATION_ALIASES[area] ?? area;
      text = ` ${plain} `.replace(` ${area} `, " ");
    }
  }

  query.terms = toSearchText(text)
    .split(" ")
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word))
    .filter((word, index, list) => list.indexOf(word) === index);

  return query;
}

// ============================================================
// KLASIFIKASI PRODUK
// ============================================================

const FOOD_CATEGORY = /\b(food|deli|bake|bakery|toast|pastry|snack|makanan|dessert)\b/;
const FOOD_NAME = /\b(roti|toast|croissant|cake|muffin|donut|doughnut|cookie|cookies|sandwich|danish|choux|pie|quiche|canele|kouign|pain au|bread)\b/;
const DRINK_NAME = /\b(shake|latte|frappe|frappuccino|frappucino|blended|tea|americano|espresso|lemonade|smoothie|juice)\b/;
const NON_COFFEE_CATEGORY = /\bnon ?(coffee|kopi)\b/;
const COFFEE_CATEGORY = /\b(coffee|coffees|kopi|americano|espresso)\b/;
const COFFEE_NAME = /\b(kopi|coffee|americano|espresso|cappuccino|cappucino|macchiato|macchiatto|mocha|flat white|cold brew|breve|affogato|piccolo|cortado)\b/;
const LATTE = /\blatte\b/;
const NOT_COFFEE_LATTE = /\b(matcha|tea|teh|teaspresso|chai|hojicha|choco|chocolate|coklat|cokelat|taro|red velvet|strawberry|milo)\b/;
const COFFEE_DESC = /\b(espresso|kopi|coffee)\b/;
// Nama brand di deskripsi ("khas Fore Coffee") bukan tanda menu kopi.
const BRAND_IN_DESC = /\b(fore coff?e?e?|tomoro coffee|kopi kenangan)\b/g;
const TEA = /\b(tea|teh|chai|oolong|earl grey|english breakfast|chamomile|hojicha|souchong|teaspresso|tie guan yin|da hong pao)\b/;
const MATCHA = /matcha/;
// Hanya nama/kategori: deskripsi sering menyebut "notes cokelat" untuk kopi biasa.
const CHOCOLATE = /(choco|chocolate|chocolatte|coklat|cokelat|milo|mocha)/;
const FRUITY = /(refresher|fruit|lemon|peach|lychee|yuzu|mango|strawberry|berry|grapefruit|apple|blewah|citrus|passion|raspberry|hibiscus|acai|lime|orange|avocado|currant)/;
// \b agar "Iced Shaken" tidak terbaca sebagai shake.
const BLENDED = /\b(frappe|frappuccino|frappucino|blended|shake|smoothie)\b/;
const ONE_LITER = /\b1 ?l\b|\b1 liter\b/;

function classifyProduct(product: Product) {
  const name = toSearchText(product.name);
  const category = toSearchText(product.category);
  const desc = toSearchText(product.desc).replace(BRAND_IN_DESC, " ");
  const nameAndCategory = `${name} ${category}`;
  const tags = new Set<PromoTag>();

  const isFood =
    FOOD_CATEGORY.test(category) ||
    (FOOD_NAME.test(name) && !DRINK_NAME.test(name));

  if (MATCHA.test(nameAndCategory)) tags.add("matcha");
  if (CHOCOLATE.test(nameAndCategory)) tags.add("chocolate");

  if (isFood) {
    tags.add("food");
    return tags;
  }

  const isCoffee =
    !NON_COFFEE_CATEGORY.test(category) &&
    (COFFEE_CATEGORY.test(category) ||
      COFFEE_NAME.test(name) ||
      (LATTE.test(name) && !NOT_COFFEE_LATTE.test(nameAndCategory)) ||
      COFFEE_DESC.test(desc));

  tags.add(isCoffee ? "coffee" : "non-coffee");

  if (TEA.test(nameAndCategory) || (!isCoffee && /\b(teh|tea)\b/.test(desc))) {
    tags.add("tea");
  }
  if (FRUITY.test(nameAndCategory)) tags.add("fruity");
  if (BLENDED.test(nameAndCategory)) tags.add("blended");
  if (ONE_LITER.test(nameAndCategory)) tags.add("1l");

  return tags;
}

// ============================================================
// INDEKS & PERINGKAT
// ============================================================

/**
 * Skor worth it = persen diskon + 1 poin per Rp1.000 yang dihemat (maks. 25).
 * Diskon besar tetap nomor satu, tapi hemat Rp17.500 mengalahkan hemat
 * Rp4.500 dengan persen yang sama.
 */
function getPromoNumbers(price: Product["price"]) {
  const savings =
    price.original > price.selling && price.selling > 0
      ? price.original - price.selling
      : 0;
  const discountPercent = savings
    ? Math.round((savings / price.original) * 100)
    : 0;

  return {
    discountPercent,
    savings,
    score: discountPercent + Math.min(savings / 1000, 25),
  };
}

export function buildPromoIndex(
  products: Product[],
  outlets: OutletLocation[],
): PromoIndex {
  const brandNames = new Map(brands.map((brand) => [brand.id, brand.name]));
  const unique = new Map<string, PromoEntry>();

  for (const product of products) {
    if (product.price.selling <= 0) continue;

    const entry: PromoEntry = {
      product,
      ...getPromoNumbers(product.price),
      tags: classifyProduct(product),
      haystack: ` ${toSearchText(
        [
          product.name,
          product.category,
          product.desc,
          brandNames.get(product.brand) ?? product.brand,
        ].join(" "),
      )} `,
    };

    // Menu yang sama bisa muncul di dua kategori. Tampilkan sekali, harga terbaik.
    const key = `${product.brand}:${toSearchText(product.name)}`;
    const existing = unique.get(key);
    if (
      !existing ||
      entry.score > existing.score ||
      (entry.score === existing.score &&
        entry.product.price.selling < existing.product.price.selling)
    ) {
      unique.set(key, entry);
    }
  }

  const entries = [...unique.values()];

  return {
    entries,
    locations: buildLocationIndex(outlets),
    availableBrands: new Set(entries.map((entry) => entry.product.brand)),
  };
}

function termMatches(haystack: string, term: string) {
  return [term, ...(TERM_SYNONYMS[term] ?? [])].some((word) =>
    haystack.includes(word),
  );
}

function matchesQuery(
  entry: PromoEntry,
  query: PromoQuery,
  outletCounts: Map<string, number> | null,
) {
  const { product } = entry;

  if (query.brands.length > 0 && !query.brands.includes(product.brand as BrandKey)) {
    return false;
  }

  if (query.tags.length > 0) {
    const matched =
      query.tagMode === "any"
        ? query.tags.some((tag) => entry.tags.has(tag))
        : query.tags.every((tag) => entry.tags.has(tag));
    if (!matched) return false;
  }

  const price = product.price.selling;
  if (query.maxPrice !== null && price > query.maxPrice) return false;
  if (query.minPrice !== null && price < query.minPrice) return false;
  if (query.minDiscount !== null && entry.discountPercent < query.minDiscount) {
    return false;
  }
  if (outletCounts && !outletCounts.get(product.brand)) return false;

  return query.terms.every((term) => termMatches(entry.haystack, term));
}

const SORTERS: Record<PromoSort, (a: PromoEntry, b: PromoEntry) => number> = {
  worth: (a, b) =>
    b.score - a.score || a.product.price.selling - b.product.price.selling,
  discount: (a, b) =>
    b.discountPercent - a.discountPercent || b.savings - a.savings,
  cheapest: (a, b) =>
    a.product.price.selling - b.product.price.selling || b.score - a.score,
  savings: (a, b) =>
    b.savings - a.savings || b.discountPercent - a.discountPercent,
};

export function findPromos(index: PromoIndex, query: PromoQuery, sort: PromoSort) {
  const outletCounts = query.location
    ? countOutletsByBrand(index.locations, query.location)
    : null;

  const results: PromoResult[] = index.entries
    .filter((entry) => matchesQuery(entry, query, outletCounts))
    .sort(SORTERS[sort])
    .map(({ product, discountPercent, savings, score }) => ({
      product,
      discountPercent,
      savings,
      score,
      outletCount: outletCounts ? (outletCounts.get(product.brand) ?? 0) : null,
    }));

  return { results, outletCounts };
}

// ============================================================
// CHIP FILTER, TULIS ULANG QUERY, & SARAN
// ============================================================

function brandName(id: string) {
  return brands.find((brand) => brand.id === id)?.name ?? id;
}

export function formatPriceFilter(query: PromoQuery) {
  if (query.minPrice !== null && query.maxPrice !== null) {
    return `${formatRupiah(query.minPrice)} – ${formatRupiah(query.maxPrice)}`;
  }
  if (query.maxPrice !== null) return `Maks. ${formatRupiah(query.maxPrice)}`;
  if (query.minPrice !== null) return `Min. ${formatRupiah(query.minPrice)}`;
  return null;
}

export function describePromoQuery(query: PromoQuery): PromoFilterChip[] {
  const chips: PromoFilterChip[] = [];
  const price = formatPriceFilter(query);

  if (query.brands.length > 0) {
    chips.push({ key: "brands", label: query.brands.map(brandName).join(" / ") });
  }
  if (query.tags.length > 0) {
    chips.push({
      key: "tags",
      label: query.tags
        .map((tag) => PROMO_TAG_LABELS[tag])
        .join(query.tagMode === "any" ? " / " : " + "),
    });
  }
  if (price) chips.push({ key: "price", label: price });
  if (query.minDiscount !== null) {
    chips.push({ key: "discount", label: `Diskon ≥ ${query.minDiscount}%` });
  }
  if (query.location) {
    chips.push({ key: "location", label: titleCase(query.location) });
  }
  if (query.terms.length > 0) {
    chips.push({ key: "terms", label: `“${query.terms.join(" ")}”` });
  }

  return chips;
}

export function withoutPromoFilter(query: PromoQuery, key: PromoFilterKey): PromoQuery {
  switch (key) {
    case "brands":
      return { ...query, brands: [] };
    case "tags":
      return { ...query, tags: [], tagMode: "all" };
    case "price":
      return { ...query, minPrice: null, maxPrice: null };
    case "discount":
      return { ...query, minDiscount: null };
    case "location":
      return { ...query, location: null };
    case "terms":
      return { ...query, terms: [] };
  }
}

const SORT_QUERY_WORD: Record<PromoSort, string> = {
  worth: "",
  discount: "diskon terbesar",
  cheapest: "termurah",
  savings: "hemat terbanyak",
};

/** Menulis filter kembali jadi kalimat yang menghasilkan filter yang sama. */
export function buildPromoQuery(query: PromoQuery) {
  const parts: string[] = [];

  if (query.brands.length > 0) {
    parts.push(query.brands.map(brandName).join(" atau "));
  }
  if (query.tags.length > 0) {
    parts.push(
      query.tags
        .map((tag) => TAG_QUERY_WORD[tag])
        .join(query.tagMode === "any" ? " atau " : " "),
    );
  }
  if (query.terms.length > 0) parts.push(query.terms.join(" "));

  if (query.minPrice !== null && query.maxPrice !== null) {
    parts.push(`${formatRupiah(query.minPrice)} - ${formatRupiah(query.maxPrice)}`);
  } else if (query.maxPrice !== null) {
    parts.push(`di bawah ${formatRupiah(query.maxPrice)}`);
  } else if (query.minPrice !== null) {
    parts.push(`di atas ${formatRupiah(query.minPrice)}`);
  }

  if (query.minDiscount !== null) parts.push(`diskon ${query.minDiscount}%`);
  if (query.sort) parts.push(SORT_QUERY_WORD[query.sort]);
  // Lokasi paling akhir karena "di ..." dibaca sampai akhir kalimat.
  if (query.location) parts.push(`di ${titleCase(query.location)}`);

  const text = parts.filter(Boolean).join(" ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

const RELAX_LABELS: Record<PromoFilterKey, string> = {
  brands: "Semua brand",
  tags: "Semua jenis menu",
  price: "Tanpa batas harga",
  discount: "Semua diskon",
  location: "Semua lokasi",
  terms: "Tanpa kata kunci",
};

/** Untuk hasil kosong: filter mana yang kalau dilepas memberi hasil. */
export function getPromoRelaxations(index: PromoIndex, query: PromoQuery) {
  return describePromoQuery(query)
    .map(({ key }): PromoRelaxation => {
      const relaxed = withoutPromoFilter(query, key);
      return {
        key,
        label: RELAX_LABELS[key],
        query: buildPromoQuery(relaxed),
        count: findPromos(index, relaxed, "worth").results.length,
      };
    })
    .filter((relaxation) => relaxation.count > 0 && relaxation.query)
    .sort((a, b) => a.count - b.count)
    .slice(0, 3);
}
