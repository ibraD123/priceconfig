// ─── seed.js ──────────────────────────────────────────────────────────────
// ВСЕГДА перезаписывает data.json (не нужно удалять вручную)
// Запустить:  cd server && node seed.js
//   или из корня:  npm run seed
// ──────────────────────────────────────────────────────────────────────────

import { writeFileSync } from "fs";
import { v4 as uuidv4 } from "uuid";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "data.json");

// ═══════════════════════════════════════════════════════════════════════════
// КОНКУРЕНТЫ
// ═══════════════════════════════════════════════════════════════════════════

const RSHB_ID = uuidv4();
const ZIC_ID  = uuidv4();
const URSIB_ID = uuidv4();
const LANTA_ID = uuidv4();
const SOVCOM_ID = uuidv4();

const COMPETITORS = [
  { id: RSHB_ID,  name: "Россельхозбанк",    website: "https://coins.rshb.ru" },
  { id: ZIC_ID,   name: "Золотой Инвест Клуб", website: "https://www.zolotoy-club.ru" },
  { id: URSIB_ID, name: "УралСиб",             website: "https://metal.uralsib.ru" },
  { id: LANTA_ID, name: "Ланта-Банк",             website: "https://www.lanta.ru" },
  { id: SOVCOM_ID, name: "Совкомбанк",             website: "https://sovcombank.ru" },
];

// ═══════════════════════════════════════════════════════════════════════════
// ПРОДУКТЫ
// ═══════════════════════════════════════════════════════════════════════════

const PRODUCTS = [
  // ── МОНЕТЫ ─────────────────────────────────────────────────────────────
  {
    name: "Георгий Победоносец 50 руб. (7,78 г)",
    category: "gold_coins", currency: "RUB",
    our_url: "https://coins.tsbnk.ru/katalog/zoloto/investitsionnaya-rossiyskaya-moneta-georgiy-pobedonosets-2026-zoloto-50-rubley-999-proby-7-78-gr-1-4/",
    competitor_urls: [
      { competitor_id: RSHB_ID,  url: "https://coins.rshb.ru/p/5216-0060с/pobedonosec-spmd-50-rub-zoloto-999-00-7-78-ac" },
      { competitor_id: ZIC_ID,   url: "" },
      { competitor_id: URSIB_ID, url: "https://metal.uralsib.ru/coin/18432" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/coins/#!coinpopup=27123" },
    ],
  },
  {
    name: "Георгий Победоносец 100 руб. (15,55 г)",
    category: "gold_coins", currency: "RUB",
    our_url: "https://coins.tsbnk.ru/katalog/zoloto/rossiyskaya-investitsionnaya-moneta-georgiy-pobedonosets-2025-zoloto-100-rubley-15-55-gr-1-4-oz-sert/",
    competitor_urls: [
      { competitor_id: RSHB_ID,  url: "https://coins.rshb.ru/p/5217-0048м/pobedonosec-mmd-100-rub-zoloto-999-00-15-55-ac" },
      { competitor_id: ZIC_ID,   url: "" },
      { competitor_id: URSIB_ID, url: "https://metal.uralsib.ru/coin/18692" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/coins/#!coinpopup=71720" },
    ],
  },
  {
    name: "Георгий Победоносец 200 руб. (31,10 г)",
    category: "gold_coins", currency: "RUB",
    our_url: "https://coins.tsbnk.ru/katalog/zoloto/rossiyskaya-investitsionnaya-moneta-georgiy-pobedonosets-2025-zoloto-200-rubley-31-10-gr-1-oz/",
    competitor_urls: [
      { competitor_id: RSHB_ID,  url: "https://coins.rshb.ru/p/5219-0033с/pobedonosec-spmd-200-rub-zoloto-999-00-31-10-ac" },
      { competitor_id: ZIC_ID,   url: "" },
      { competitor_id: URSIB_ID, url: "https://metal.uralsib.ru/coin/19052" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/coins/#!coinpopup=69916" },
    ],
  },
  {
    name: "Георгий Победоносец 3 руб. серебро (31,10 г)",
    category: "silver_coins", currency: "RUB",
    our_url: "https://coins.tsbnk.ru/katalog/investitsionnye/investitsionnaya-rossiyskaya-moneta-georgiy-pobedonosets-mmd-spmd-3-rublya-serebro-999-proby-31-1-gr/",
    competitor_urls: [
      { competitor_id: RSHB_ID,  url: "https://coins.rshb.ru/p/5111-0178/georgij-pobedonosec-3-rublja-serebro-31-10-ac" },
      { competitor_id: ZIC_ID,   url: "" },
      { competitor_id: URSIB_ID, url: "https://metal.uralsib.ru/coin/17142" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/coins/#!coinpopup=27413" },
    ],
  },

  // ── СЛИТКИ ─────────────────────────────────────────────────────────────
  { name: "Золотой слиток 1 г",    category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-1-gr-rossiya/",    competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-1/zolotoj-slitok-1-g" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=1" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=1" }] },
  { name: "Золотой слиток 5 г",    category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-5-gr-rossiya/",    competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-5/zolotoj-slitok-5-g" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=5" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=5" }] },
  { name: "Золотой слиток 10 г",   category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-10-gr-rossiya/",   competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-10/zolotoj-slitok-10-g" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=10" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=10" }] },
  { name: "Золотой слиток 20 г",   category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-20-gr-rossiya/",   competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-20/zolotoj-slitok-20-g" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=20" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=20" }] },
  { name: "Золотой слиток 50 г",   category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/zoloto/zolotoy-slitok-999-9-proby-50-gr-rossiya/",   competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-50/zolotoj-slitok-50-g" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=50" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=50" }] },
  { name: "Золотой слиток 100 г",  category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-100-gr-rossiya/",  competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-100/zolotoj-slitok-100-g" }, { competitor_id: URSIB_ID, url: "https://metal.uralsib.ru/ingot/2" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=100" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=100" }] },
  { name: "Золотой слиток 250 г",  category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-250-gr-rossiya/",  competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-250/zolotoj-slitok-250-g" }, { competitor_id: URSIB_ID, url: "https://metal.uralsib.ru/ingot/12" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=250" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=250" }] },
  { name: "Золотой слиток 500 г",  category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/slitki/zolotoy-slitok-999-9-proby-500-gr-rossiya/",  competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-500/zolotoj-slitok-500-g" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=500" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=500" }] },
  { name: "Золотой слиток 1000 г", category: "gold_bars", currency: "RUB", our_url: "https://coins.tsbnk.ru/katalog/zoloto/zolotoy-slitok-999-9-proby-1000-gr-rossiya/", competitor_urls: [{ competitor_id: RSHB_ID, url: "https://coins.rshb.ru/ingots/p/gold-ingot-1000/zolotoj-slitok-1-kg" },
      { competitor_id: LANTA_ID, url: "https://www.lanta.ru/metals/catalog/?lantaGrams=1000" },
      { competitor_id: SOVCOM_ID, url: "https://sovcombank.ru/investments/metal?grams=1000" }] },
];

// ═══════════════════════════════════════════════════════════════════════════
// СОЗДАНИЕ БАЗЫ (всегда перезаписывает)
// ═══════════════════════════════════════════════════════════════════════════

const db = {
  products: PRODUCTS.map((p) => ({
    id: uuidv4(), name: p.name, category: p.category, sku: null,
    our_price: 0, currency: p.currency || "RUB", is_active: true,
    our_url: p.our_url || null, our_css_selector: null,
    competitor_urls: p.competitor_urls || [],
    created_date: new Date().toISOString(), updated_date: new Date().toISOString(),
  })),
  competitors: COMPETITORS.map((c) => ({
    id: c.id, name: c.name, website: c.website, created_date: new Date().toISOString(),
  })),
  price_records: [],
  alerts: [],
  settings: {
    default_currency: "RUB", email_alerts: true, dashboard_alerts: true,
    alert_price_drop_pct: "5", default_update_frequency: "daily",
    company_name: "ТСБанк Монеты",
  },
};

writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");

const coins = db.products.filter((p) => p.category.includes("coins")).length;
const bars  = db.products.filter((p) => p.category.includes("bars")).length;

console.log(`\n✅ Seed завершён (data.json перезаписан):\n`);
console.log(`   📦 Продуктов: ${db.products.length} (Монеты: ${coins}, Слитки: ${bars})`);
console.log(`   🏢 Конкурентов: ${db.competitors.length} (включая Ланта-Банк и Совкомбанк)`);
db.competitors.forEach((c) => {
  const urls = db.products.filter((p) => p.competitor_urls.some((u) => u.competitor_id === c.id)).length;
  console.log(`      ${c.name} — ${urls} позиций с URL`);
});
console.log(`\n   Файл: ${DB_PATH}\n`);
