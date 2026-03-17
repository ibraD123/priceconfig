import express from "express";
import cors from "cors";
import { v4 as uuidv4 } from "uuid";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import * as cheerio from "cheerio";

// Puppeteer загружается лениво при первом вызове — не падает при старте если не установлен
let puppeteer = null;
let puppeteerLoadAttempted = false;

async function getPuppeteer() {
  if (puppeteerLoadAttempted) return puppeteer;
  puppeteerLoadAttempted = true;
  try {
    puppeteer = (await import("puppeteer")).default;
    console.log("✅ Puppeteer загружен");
  } catch (_) {
    console.log("⚠️  Puppeteer не установлен — РСХБ парсится через cheerio");
    console.log("   Для точных цен: cd server && npm install puppeteer");
  }
  return puppeteer;
}

// ── УралСиб: прямой JSON API (~200мс, без Puppeteer) ────────────────────
// API: GET /coinsList/{id} или /ingotsList/{id} с куками сессии
// Ответ: JSON с полем "price"
let uralsibCookies = null; // кеш куки — переиспользуем в течение сессии

async function getUralsibCookies() {
  if (uralsibCookies) return uralsibCookies;
  try {
    const res = await fetch("https://metal.uralsib.ru/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9",
      },
      signal: AbortSignal.timeout(10000),
    });
    // Node 18+ поддерживает getSetCookie(), для старых версий fallback через get()
    const rawCookies = typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : (res.headers.get("set-cookie") || "").split(/,(?=[^ ])/).filter(Boolean);

    const cookieStr = rawCookies.map(c => c.split(";")[0]).join("; ");
    const xsrfRaw = rawCookies.find(c => c.trimStart().startsWith("XSRF-TOKEN="));
    const xsrfValue = xsrfRaw ? decodeURIComponent(xsrfRaw.split("=")[1].split(";")[0]) : "";

    uralsibCookies = { cookieStr, xsrfValue };
    console.log(`   [УралСиб] Куки получены${xsrfValue ? ", XSRF ✅" : ", XSRF ❌ (попробуем без него)"}`);
    return uralsibCookies;
  } catch (err) {
    console.log(`   [УралСиб] Ошибка получения куки: ${err.message}`);
    return null;
  }
}

async function scrapePriceUralsib(url) {
  // Извлекаем тип и ID: /coin/18432 → coinsList/18432, /ingot/2 → ingotsList/2
  const coinMatch = url.match(/\/coin\/(\d+)/);
  const ingotMatch = url.match(/\/ingot\/(\d+)/);
  const id = coinMatch?.[1] ?? ingotMatch?.[1];
  const type = coinMatch ? "coinsList" : "ingotsList";
  if (!id) { console.log(`   [УралСиб] Не удалось извлечь ID из ${url}`); return null; }

  const apiUrl = `https://metal.uralsib.ru/${type}/${id}`;
  const cookies = await getUralsibCookies();
  if (!cookies) return null;

  try {
    const res = await fetch(apiUrl, {
      headers: {
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "ru",
        "Cookie": cookies.cookieStr,
        "X-XSRF-TOKEN": cookies.xsrfValue,
        "Referer": url,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      console.log(`   [УралСиб] HTTP ${res.status} для ${apiUrl}`);
      if (res.status === 401 || res.status === 403) uralsibCookies = null; // сбрасываем куки
      return null;
    }

    const data = await res.json();
    const price = data?.price;
    if (price && price > 0) { console.log(`      [УралСиб API] ${price} руб.`); return price; }
    console.log(`   [УралСиб] Поле price не найдено в ответе`);
    return null;
  } catch (err) {
    console.log(`   [УралСиб] Ошибка запроса: ${err.message}`);
    uralsibCookies = null; // сбрасываем куки при ошибке
    return null;
  }
}



// ── Ланта-Банк: cheerio парсинг через ScraperAPI ───────────────────────
// Монеты:  https://www.lanta.ru/metals/coins/#!coinpopup=27123
//   → парсит каталог монет, ищет li[data-id="27123"]
// Слитки:  https://www.lanta.ru/metals/catalog/?lantaGrams=1
//   → парсит каталог слитков, матчит по весу (1 г, 5 г, … 1000 г)
//   (реальные data-id/metalpopup ID неизвестны заранее — ищем динамически)
const SCRAPING_BEE_KEY = "I2CXYYIYPFJPP42AN55Y1SLLM1DW4TR944919VQ34S80QE50AF07JW2NLG8GHN0PCLFAIS4KWNGPUO1K";


// ── ScrapingBee helper ─────────────────────────────────────────────────────
// render_js=false  → 1 кредит (статический HTML, для Next.js SSG/SSR)
// render_js=true   → 5 кредитов (нужен JS-рендер, для SPA)
// premium_proxy=true → x10 кредитов (для капчи/блокировки)
// Оптимальная стратегия: render_js=true + premium_proxy только для Ланты
async function scrapingBee(url, { renderJs = false, premiumProxy = false, waitTime = 0, blockResources = true } = {}) {
  const params = new URLSearchParams({
    api_key: SCRAPING_BEE_KEY,
    url,
    render_js: renderJs ? 'true' : 'false',
    premium_proxy: premiumProxy ? 'true' : 'false',
    country_code: 'ru',
    block_resources: blockResources ? 'true' : 'false',
    ...(waitTime > 0 ? { wait: waitTime } : {}),
  });
  const apiUrl = `https://app.scrapingbee.com/api/v1/?${params}`;
  const res = await fetch(apiUrl, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`ScrapingBee ${res.status}: ${errText.slice(0, 200)}`);
  }
  return await res.text();
}

// ── Promise-based cache: одновременные вызовы разделяют один HTTP-запрос ──
// Предотвращает race condition когда scrape-lanta и scrape-competitors
// запускаются параллельно и оба пытаются заполнить кеш одновременно.
const lantaCache = {
  coinsP: null,    // Promise<string|null> — /metals/coins/
  catalogP: null,  // Promise<string|null> — /metals/catalog/
  reset() { this.coinsP = null; this.catalogP = null; },
};

async function fetchLantaPage(pageUrl, cacheKey) {
  // Если кеш содержит Promise (идёт загрузка или уже загружено) — ждём его
  // null означает "не загружено ещё / был reset" — нужно сделать новый запрос
  if (lantaCache[cacheKey] !== null && lantaCache[cacheKey] !== undefined) {
    return lantaCache[cacheKey];
  }
  // Один Promise на весь модуль — все параллельные вызовы ждут одного запроса
  lantaCache[cacheKey] = (async () => {
    // ScrapingBee: render_js=true (SPA) + premium_proxy (обход капчи)
    // 1 запрос на страницу, все позиции берут из кеша → итого 2 кредита×50=100 кредитов
    console.log(`   [Ланта] Загружаю ${pageUrl} через ScrapingBee (premium+render)...`);
    try {
      const html = await scrapingBee(pageUrl, { renderJs: true, premiumProxy: true, waitTime: 8000 });
      console.log(`   [Ланта] Загружено (${Math.round(html.length / 1024)} KB)`);

      // Капча — для монет проверяем coinList/coinpopup, для каталога — metalList/data-id
      const isCoins = pageUrl.includes('/coins/');
      const hasContent = isCoins
        ? /coinList|coinpopup|data-id/i.test(html)
        : /metalList|data-id|lantaGrams|catalog/i.test(html);

      if (/captcha/i.test(html) && !hasContent) {
        console.log(`   [Ланта] ⚠️ Капча на ${pageUrl} — ScraperAPI не смог обойти`);
        return null;
      }
      return html;
    } catch (err) {
      console.log(`   [Ланта] Ошибка запроса: ${err.message}`);
      return null;
    }
  })();
  return lantaCache[cacheKey];
}

// Общий хелпер: извлечь продажную цену из .coinList-price (или аналога)
function parseLantaCardPrice($, card, label) {
  const priceEl = card.find(".coinList-price, .metalList-price, [class*='price']").first();
  if (!priceEl.length) { console.log(`   [Ланта] ${label}: блок цены не найден`); return null; }
  if (priceEl.hasClass("out")) { console.log(`   [Ланта] ${label}: нет в продаже`); return null; }
  const rawText = priceEl.clone().children("small").remove().end().text().replace(/[^\d\s]/g, "").trim();
  const m = rawText.match(/[\d][\d\s]{2,}/);
  if (!m) { console.log(`   [Ланта] ${label}: не удалось распарсить "${rawText}"`); return null; }
  const price = parseInt(m[0].replace(/\s/g, ""), 10);
  return (price > 1000 && price < 100_000_000) ? price : null;
}

async function scrapePriceLanta(url) {
  try {
    // ── СЛИТКИ: URL со специальным параметром lantaGrams=N ──
    const gramsMatch = url.match(/[?&]lantaGrams=([\d]+)/);
    if (gramsMatch) {
      const targetGrams = parseInt(gramsMatch[1], 10);
      const html = await fetchLantaPage("https://www.lanta.ru/metals/catalog/", "catalogP");
      if (!html) return null;

      const $ = cheerio.load(html);

      // Ищем слитки в таблице .metalTable (структура: div.metalTable > table > tbody > tr)
      // Каждая строка tr — один слиток с весом и ценой
      let allCards = $();

      // Приоритет 1: строки таблицы metalTable
      const metalTableRows = $(".metalTable tr, [class*='metalTable'] tr");
      if (metalTableRows.length > 0) {
        allCards = metalTableRows;
      } else {
        // Fallback: старые селекторы li на случай изменения структуры
        const cardSelectors = [
          "li.js-openCoinLightbox",
          "li.js-openMetalLightbox",
          "li[data-id]",
          ".catalog-item",
          "[class*='metalList'] li",
          "[class*='catalog'] li",
        ];
        for (const sel of cardSelectors) {
          allCards = $(sel);
          if (allCards.length > 2) break;
        }
      }

      console.log(`   [Ланта слитки] Карточек/строк: ${allCards.length}, ищем ${targetGrams} г`);

      // Если карточек мало — пробуем fallback: ищем по тексту всей страницы
      if (allCards.length < 3) {
        // Пробуем найти цену прямо из текста страницы
        const bodyText = $("body").text();
        // Паттерн: "золот" + "слиток" + "N г" + цена
        const patterns = [
          new RegExp(`(?:золот|Au)[\\s\\S]{0,100}?\\b${targetGrams}\\s*г[\\s\\S]{0,100}?([\\d\\s]{5,12})\\s*(?:₽|руб)`, "i"),
          new RegExp(`\\b${targetGrams}\\s*(?:г|грамм)[\\s\\S]{0,80}?([\\d\\s]{5,12})\\s*(?:₽|руб)`, "i"),
        ];
        for (const re of patterns) {
          const m = bodyText.match(re);
          if (m) {
            const price = parseInt(m[1].replace(/\s/g, ""), 10);
            if (price > 1000 && price < 100_000_000) {
              console.log(`   [Ланта слитки] ${targetGrams} г — найдена через текст: ${price} руб.`);
              return price;
            }
          }
        }
        console.log(`   [Ланта слитки] ${targetGrams} г — карточка не найдена`);
        return null;
      }

      // В таблице metalTable строки не содержат "золото" — только вес и цена
      const isTableMode = allCards.first().is("tr");

      let bestCard = null;
      allCards.each((_, el) => {
        const card = $(el);
        const text = card.text().replace(/\s+/g, " ");

        // Для li-карточек фильтруем по "золото"
        if (!isTableMode) {
          const isGold = /золот|Au\b|gold/i.test(text);
          if (!isGold) return;
        }

        // Матчим вес — "1 г", "5 г", "10 г", "1000 г", "1 кг"
        let matchedGrams = null;
        const kgMatch = text.match(/\b(\d+(?:[,.]\d+)?)\s*кг/i);
        if (kgMatch) matchedGrams = Math.round(parseFloat(kgMatch[1].replace(",", ".")) * 1000);
        if (!matchedGrams) {
          const gMatch = text.match(/\b(\d+(?:[,.]\d+)?)\s*г(?:р|р\.)?(?:\b|\s)/i);
          if (gMatch) matchedGrams = Math.round(parseFloat(gMatch[1].replace(",", ".")));
        }
        if (matchedGrams === targetGrams) bestCard = card;
      });

      if (!bestCard) {
        console.log(`   [Ланта слитки] ${targetGrams} г — карточка не найдена`);
        return null;
      }

      // Для строк таблицы (tr): "Заказать | 1 г | 15 327.00 ₽ | 15 327.00 ₽"
      // Берём последний td с числом в диапазоне цены слитка
      if (bestCard.is("tr")) {
        const tds = bestCard.find("td");
        let price = null;
        tds.each((_, td) => {
          const cleaned = $(td).text().replace(/[^\d.]/g, "");
          const num = Math.round(parseFloat(cleaned));
          if (num >= 13000 && num <= 20_000_000) price = num;
        });
        if (price) {
          console.log(`   [Ланта слитки] ${targetGrams} г: ${price} руб.`);
          return price;
        }
        console.log(`   [Ланта слитки] ${targetGrams} г — цена в tr не найдена`);
        return null;
      }
      return parseLantaCardPrice($, bestCard, `${targetGrams} г`);
    }

    // ── МОНЕТЫ: URL с coinpopup=ID ──
    const idMatch = url.match(/coinpopup=(\d+)/);
    if (!idMatch) { console.log(`   [Ланта] Нераспознанный URL: ${url}`); return null; }
    const coinId = idMatch[1];

    const html = await fetchLantaPage("https://www.lanta.ru/metals/coins/", "coinsP");
    if (!html) return null;

    const $ = cheerio.load(html);

    // Стратегия 1: точный матч по data-id
    let card = $(`li.js-openCoinLightbox[data-id="${coinId}"]`);

    // Стратегия 2: любой элемент с data-id
    if (!card.length) card = $(`li[data-id="${coinId}"]`);

    // Стратегия 3: ищем ссылку/элемент содержащий coinpopup=ID
    if (!card.length) {
      $(`a[href*="coinpopup=${coinId}"], [data-popup="${coinId}"]`).each((_, el) => {
        if (card.length) return;
        card = $(el).closest("li");
      });
    }

    if (!card.length) {
      console.log(`   [Ланта] coinpopup=${coinId} не найдена (${$("li").length} li элементов на странице)`);
      return null;
    }
    return parseLantaCardPrice($, card, `coinpopup=${coinId}`);

  } catch (err) {
    console.log(`   [Ланта] Ошибка: ${err.message}`);
    lantaCache.reset();
    return null;
  }
}

async function scrapePriceRSHB(url) {
  const pptr = await getPuppeteer();
  if (!pptr) return null;
  let browser = null;
  try {
    browser = await pptr.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
    const page = await browser.newPage();
    await page.setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    await page.setDefaultTimeout(25000);

    await page.goto(url, { waitUntil: "domcontentloaded" });

    // Ждём появления текста "Цена / шт" — признак что Vue отрендерился
    await page.waitForFunction(
      () => document.body.innerText.includes("Цена / шт"),
      { timeout: 12000 }
    ).catch(() => {});

    await new Promise(r => setTimeout(r, 1000));

    // Шаг 1: кликаем "Выбрать регион"
    const regionClicked = await page.evaluate(() => {
      const allEls = Array.from(document.querySelectorAll("button, a, span, div"));
      const btn = allEls.find(el => /Выбрать регион/i.test((el.textContent || "").trim()));
      if (btn) { btn.click(); return true; }
      return false;
    });

    if (regionClicked) {
      await new Promise(r => setTimeout(r, 2000));

      // Шаг 2: кликаем "Москва" (точное совпадение, не "Московская обл.")
      const moscowClicked = await page.evaluate(() => {
        const allEls = Array.from(document.querySelectorAll("li, div, span, td, button, a"));
        const el = allEls.find(el => {
          const t = (el.textContent || "").trim();
          return /^(г\.?\s*)?Москва$/.test(t);
        });
        if (el) { el.click(); return true; }
        return false;
      });

      if (moscowClicked) {
        await new Promise(r => setTimeout(r, 2500)); // ждём обновления цены
      } else {
        console.log(`      [puppeteer] 'Москва' не найдена в списке`);
      }
    } else {
      console.log(`      [puppeteer] кнопка 'Выбрать регион' не найдена`);
    }

    // Шаг 3: читаем цену из .format-price, исключая "за грамм" и блок выкупа
    const price = await page.evaluate(() => {
      // A: .format-price — ищем первый элемент НЕ в блоке выкупа и НЕ "за грамм"
      const els = Array.from(document.querySelectorAll(".format-price, [class*='format-price']"));
      for (const el of els) {
        const text = (el.textContent || "").trim();
        if (!text || /за грамм|грамм/i.test(text)) continue;
        // Проверяем родителей — не блок выкупа ли
        let parent = el.parentElement;
        let inBuyback = false;
        for (let i = 0; i < 5; i++) {
          if (!parent) break;
          if (/купит|выкупает|продать|buyback/i.test(parent.textContent || "")) { inBuyback = true; break; }
          parent = parent.parentElement;
        }
        if (inBuyback) continue;
        const num = parseInt(text.replace(/\D/g, ""), 10);
        if (num > 1000 && num < 100_000_000) return num;
      }

      // B: fallback — парсим текст страницы после "Цена / шт"
      const bodyText = document.body.innerText;
      const m = bodyText.match(/Цена\s*\/\s*шт\s*\n?\s*(?:от\s*)?([\d\s]{4,})/);
      if (m) {
        const num = parseInt(m[1].replace(/\s/g, ""), 10);
        if (num > 1000 && num < 100_000_000) return num;
      }
      return null;
    });

    await browser.close();
    browser = null;

    if (price) { console.log(`      [puppeteer-москва] ${price}`); return price; }
    console.log(`      [puppeteer] цена не найдена`);
    return null;

  } catch (err) {
    console.log(`      [puppeteer] ошибка: ${err.message}`);
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}



// ── Совкомбанк: парсинг __NEXT_DATA__ из HTML ────────────────────────────
// Страница /investments/metal содержит все цены в <script id="__NEXT_DATA__">
// Структура: props.pageProps.pageData.initialMetalInfo[].content[]
//   ingot_denomination — вес в граммах (строка)
//   cost_selling_bank_to_individual — цена продажи (строка)
// 1 г нет в списке — но есть дополнительный запрос для малых слитков

let sovcomCacheP = null; // Promise<Map<number,number>|null> — вес→цена

async function fetchSovcomIngots() {
  if (sovcomCacheP) return sovcomCacheP;
  sovcomCacheP = (async () => {
    try {
      // Совком — Next.js SSG, данные в __NEXT_DATA__.
      // Прямой fetch блокируется (401). Используем ScraperAPI с render=false (быстро, не нужен JS)
      // Сначала пробуем прямой fetch (иногда работает без прокси)
      let html = null;

      // Попытка 1: прямой fetch
      try {
        const r = await fetch("https://sovcombank.ru/investments/metal", {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,*/*;q=0.9",
            "Accept-Language": "ru-RU,ru;q=0.9",
            "Referer": "https://sovcombank.ru/",
          },
          signal: AbortSignal.timeout(15000),
        });
        if (r.ok) { html = await r.text(); console.log(`   [Совком] Прямой fetch OK`); }
        else console.log(`   [Совком] Прямой fetch ${r.status}`);
      } catch (e) { console.log(`   [Совком] Прямой fetch ошибка: ${e.message}`); }

      // Попытка 2: через ScrapingBee render_js=true + premium
      // Совком требует JS рендер (редирект или проверка)
      if (!html) {
        console.log(`   [Совком] Пробую ScrapingBee (render_js=true)...`);
        try {
          html = await scrapingBee("https://sovcombank.ru/investments/metal", { renderJs: true, premiumProxy: true, blockResources: false });
          console.log(`   [Совком] ScrapingBee OK (${Math.round(html.length/1024)} KB)`);
        } catch (e) { console.log(`   [Совком] ScrapingBee ошибка: ${e.message}`); }
      }

      if (!html) { sovcomCacheP = null; return null; }

      // Извлекаем JSON из <script id="__NEXT_DATA__">
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) { console.log(`   [Совком] __NEXT_DATA__ не найден`); sovcomCacheP = null; return null; }

      const nextData = JSON.parse(m[1]);
      const metalInfo = nextData?.props?.pageProps?.pageData?.initialMetalInfo;
      if (!metalInfo) { console.log(`   [Совком] initialMetalInfo не найден`); sovcomCacheP = null; return null; }

      // Строим Map: вес (г) → цена продажи (руб.)
      const priceMap = new Map();
      for (const metal of metalInfo) {
        // Берём только золото (id=5) с bullion_type=measured
        if (metal.name !== "Золото" || metal.bullion_type !== "measured") continue;
        for (const item of (metal.content || [])) {
          const gram = parseFloat(item.ingot_denomination);
          const price = parseFloat(item.cost_selling_bank_to_individual);
          if (gram && price && price > 0) priceMap.set(Math.round(gram), Math.round(price));
        }
      }

      // 999.9г → 1000г для нашего маппинга
      if (priceMap.has(999)) priceMap.set(1000, priceMap.get(999));
      // Попытаемся найти 999.9 округлённый
      for (const [k, v] of priceMap) {
        if (k >= 999 && k <= 1000) { priceMap.set(1000, v); break; }
      }

      console.log(`   [Совком] Загружено ${priceMap.size} позиций: ${[...priceMap.keys()].join(", ")} г`);
      return priceMap;
    } catch (err) {
      console.log(`   [Совком] Ошибка: ${err.message}`);
      sovcomCacheP = null;
      return null;
    }
  })();
  return sovcomCacheP;
}

// Сопоставляем вес слитка к цене из __NEXT_DATA__ Совкомбанка
async function scrapePriceSovcom(url) {
  const gramsMatch = url.match(/[?&]grams=([\d]+)/);
  const targetGrams = gramsMatch ? parseInt(gramsMatch[1]) : null;
  if (!targetGrams) { console.log(`   [Совком] Не удалось извлечь вес из URL: ${url}`); return null; }

  const priceMap = await fetchSovcomIngots();
  if (!priceMap) return null;

  const price = priceMap.get(targetGrams);
  if (!price) {
    console.log(`   [Совком] ${targetGrams}г — не найдено (есть: ${[...priceMap.keys()].join(", ")} г)`);
    return null;
  }

  console.log(`   [Совком] ${targetGrams}г → ${price} руб.`);
  return price;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "data.json");

// ─── JSON «база данных» ───────────────────────────────────────────────────
function loadDB() {
  if (!existsSync(DB_PATH)) {
    const empty = { products: [], competitors: [], price_records: [], alerts: [], settings: { default_currency: "RUB", email_alerts: true, dashboard_alerts: true, alert_price_drop_pct: "5", default_update_frequency: "daily", company_name: "" } };
    writeFileSync(DB_PATH, JSON.stringify(empty, null, 2), "utf-8");
    return empty;
  }
  return JSON.parse(readFileSync(DB_PATH, "utf-8"));
}

function saveDB(db) {
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

// ─── Express ──────────────────────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

// ═══════════════════════════════════════════════════════════════════════════
// PRODUCTS
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/products", (req, res) => {
  const db = loadDB();
  res.json(db.products.sort((a, b) => a.name.localeCompare(b.name)));
});

app.get("/api/products/:id", (req, res) => {
  const db = loadDB();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Not found" });
  res.json(product);
});

app.post("/api/products", (req, res) => {
  const db = loadDB();
  const product = {
    id: uuidv4(),
    name: req.body.name || "",
    category: req.body.category || "gold_coins",
    sku: req.body.sku || null,
    our_price: req.body.our_price || 0,
    currency: req.body.currency || "RUB",
    is_active: req.body.is_active !== undefined ? req.body.is_active : true,
    our_url: req.body.our_url || null,
    our_css_selector: req.body.our_css_selector || null,
    competitor_urls: req.body.competitor_urls || [],
    created_date: new Date().toISOString(),
    updated_date: new Date().toISOString(),
  };
  db.products.push(product);
  saveDB(db);
  res.status(201).json(product);
});

app.put("/api/products/:id", (req, res) => {
  const db = loadDB();
  const idx = db.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not found" });
  db.products[idx] = { ...db.products[idx], ...req.body, updated_date: new Date().toISOString() };
  saveDB(db);
  res.json(db.products[idx]);
});

app.delete("/api/products/:id", (req, res) => {
  const db = loadDB();
  db.products = db.products.filter((p) => p.id !== req.params.id);
  db.price_records = db.price_records.filter((r) => r.product_id !== req.params.id);
  saveDB(db);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════════════════
// COMPETITORS
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/competitors", (req, res) => {
  const db = loadDB();
  res.json(db.competitors.sort((a, b) => a.name.localeCompare(b.name)));
});

app.get("/api/competitors/:id", (req, res) => {
  const db = loadDB();
  const comp = db.competitors.find((c) => c.id === req.params.id);
  if (!comp) return res.status(404).json({ error: "Not found" });
  res.json(comp);
});

app.post("/api/competitors", (req, res) => {
  const db = loadDB();
  const comp = {
    id: uuidv4(),
    name: req.body.name || "",
    website: req.body.website || null,
    created_date: new Date().toISOString(),
  };
  db.competitors.push(comp);
  saveDB(db);
  res.status(201).json(comp);
});

app.put("/api/competitors/:id", (req, res) => {
  const db = loadDB();
  const idx = db.competitors.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not found" });
  db.competitors[idx] = { ...db.competitors[idx], ...req.body };
  saveDB(db);
  res.json(db.competitors[idx]);
});

app.delete("/api/competitors/:id", (req, res) => {
  const db = loadDB();
  db.competitors = db.competitors.filter((c) => c.id !== req.params.id);
  db.price_records = db.price_records.filter((r) => r.competitor_id !== req.params.id);
  saveDB(db);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════════════════
// PRICE RECORDS
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/price-records", (req, res) => {
  const db = loadDB();
  res.json(db.price_records.sort((a, b) => new Date(b.created_date) - new Date(a.created_date)));
});

app.post("/api/price-records", (req, res) => {
  const db = loadDB();
  const record = {
    id: uuidv4(),
    product_id: req.body.product_id,
    competitor_id: req.body.competitor_id,
    price: req.body.price,
    currency: req.body.currency || "RUB",
    source_url: req.body.source_url || null,
    created_date: new Date().toISOString(),
  };
  db.price_records.push(record);
  saveDB(db);
  res.status(201).json(record);
});

app.delete("/api/price-records/:id", (req, res) => {
  const db = loadDB();
  db.price_records = db.price_records.filter((r) => r.id !== req.params.id);
  saveDB(db);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════════════════
// ALERTS
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/alerts", (req, res) => {
  const db = loadDB();
  res.json(db.alerts.sort((a, b) => new Date(b.created_date) - new Date(a.created_date)));
});

app.post("/api/alerts", (req, res) => {
  const db = loadDB();
  const alert = {
    id: uuidv4(),
    alert_type: req.body.alert_type,
    severity: req.body.severity || "info",
    message: req.body.message,
    product_id: req.body.product_id || null,
    product_name: req.body.product_name || null,
    competitor_id: req.body.competitor_id || null,
    competitor_name: req.body.competitor_name || null,
    is_read: false,
    created_date: new Date().toISOString(),
  };
  db.alerts.push(alert);
  saveDB(db);
  res.status(201).json(alert);
});

app.patch("/api/alerts/:id", (req, res) => {
  const db = loadDB();
  const idx = db.alerts.findIndex((a) => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not found" });
  if (req.body.is_read !== undefined) db.alerts[idx].is_read = req.body.is_read;
  saveDB(db);
  res.json(db.alerts[idx]);
});

// ═══════════════════════════════════════════════════════════════════════════
// SETTINGS
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/settings", (req, res) => {
  const db = loadDB();
  res.json(db.settings);
});

app.put("/api/settings", (req, res) => {
  const db = loadDB();
  db.settings = { ...db.settings, ...req.body };
  saveDB(db);
  res.json(db.settings);
});

// ═══════════════════════════════════════════════════════════════════════════
// SCRAPE — парсер цен
// ═══════════════════════════════════════════════════════════════════════════

// Извлекает число из строки вида "9 400 руб." → 9400
function parsePrice(text) {
  if (!text) return null;
  const cleaned = text.replace(/[^\d.,]/g, "").replace(/\s/g, "").replace(",", ".");
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

// Максимальная адекватная цена: 1 кг золота ~13 млн руб, с запасом 50 млн
const MAX_SANE_PRICE = 50_000_000;

// ── Парсер ЗИК (zolotoy-club.ru) — статичный Tilda HTML ──
// url нужен чтобы понять какой номинал искать на странице с несколькими позициями
function scrapePriceZIC(html, url = "") {
  const $ = cheerio.load(html);

  // Определяем нужный номинал из URL или имени продукта (передаётся как "url productName")
  // gold_pobedonocetc_2025 → 50 руб (единственная позиция)
  // 200_100_25_rub + "100 руб" → 100, + "200 руб" → 200
  let targetNominal = null;
  const urlAndName = url; // содержит и url и имя продукта
  if (/200\s*руб|200\s*rub|\b200\b.*унц/i.test(urlAndName)) targetNominal = 200;
  else if (/100\s*руб|100\s*rub|\b100\b.*унц/i.test(urlAndName)) targetNominal = 100;
  else if (/50\s*руб|50\s*rub|\b50\b.*унц/i.test(urlAndName)) targetNominal = 50;
  else if (/25\s*руб|25\s*rub/i.test(urlAndName)) targetNominal = 25;

  // ── Разбиваем страницу на блоки — каждый блок = одна карточка товара ──
  // Структура Tilda T774:
  //   t774__textwrapper
  //     ├── t-card__title  →  "100 руб. 1/2 унции"  (номинал)
  //     └── t-card__descr  →  "ПРОДАЖА от 1 шт.: 216 700 ₽"
  //
  // НЕЛЬЗЯ резать body.text() по "ПРОДАЖА" — заголовок следующей карточки
  // ("100 руб") стоит ДО строки ПРОДАЖА и при split утекает в предыдущий
  // блок → неверная пара nominal=100 + price=111600.
  const blocks = [];

  // Приоритет 1: t-card__descr как листовой элемент + сиблинг-заголовок
  $(".t-card__descr, [class*='t-card__descr']").each((_, el) => {
    const descrText = $(el).text().replace(/\s+/g, " ").trim();
    if (!/ПРОДАЖА\s+от\s+1\s+шт/i.test(descrText)) return;
    const titleText = $(el).siblings('[class*="t-card__title"], [class*="t-name"]').first()
      .text().replace(/\s+/g, " ").trim();
    blocks.push(titleText + " " + descrText);
  });

  // Fallback: разбивка по "ПРОДАЖА от 1 шт" — наименее точный, но лучше чем ничего
  if (blocks.length === 0) {
    const fullText = $("body").text();
    const parts = fullText.split(/(?=ПРОДАЖА\s+от\s+1\s+шт)/i);
    for (const part of parts) {
      if (/ПРОДАЖА\s+от\s+1\s+шт/i.test(part)) blocks.push(part);
    }
  }


  // Из каждого блока извлекаем: номинал + цену ПРОДАЖА от 1 шт
  const positions = blocks.map(rawText => {
    // Нормализуем — убираем лишние пробелы/переносы
    const text = rawText.replace(/\s+/g, " ").trim();

    // Пропускаем "нет в наличии"
    if (/нет\s*в\s*наличии/i.test(text)) return null;

    // Ищем "ПРОДАЖА от 1 шт.: ЦЕНА ₽"
    // Берём только цифры до следующего слова (ПРОДАЖА/ПОКУПКА/Без)
    const priceMatch = text.match(
      /ПРОДАЖА\s+от\s+1\s+шт\.?\s*:?\s*([\d\s]{4,10})\s*[₽р]/i
    );
    if (!priceMatch) return null;
    const price = parsePrice(priceMatch[1].trim());
    if (!price || price < 1000) return null;

    // Определяем номинал из текста блока
    let nominal = null;
    if (/200\s*руб/i.test(text)) nominal = 200;
    else if (/100\s*руб/i.test(text)) nominal = 100;
    else if (/50\s*руб/i.test(text)) nominal = 50;
    else if (/25\s*руб/i.test(text)) nominal = 25;
    else if (/3\s*руб/i.test(text)) nominal = 3;

    // Определяем год — предпочитаем самый свежий
    const yearMatch = text.match(/\b(202[3-9])\b/);
    const year = yearMatch ? parseInt(yearMatch[1]) : 0;

    return { price, nominal, year };
  }).filter(Boolean);

  console.log(`      [zic] найдено позиций: ${positions.length} →`, positions.map(p => `${p.nominal}р=${p.price}(${p.year})`).join(", "));

  if (positions.length === 0) {
    // Финальный fallback: все ₽-цены > 10000, берём максимальную
    const fullText = $("body").text();
    const all = [...fullText.matchAll(/([\d][\d\s]{3,})\s*[₽р]/g)]
      .map(m => parsePrice(m[1])).filter(p => p && p > 10000 && p < 100_000_000);
    return all.length ? Math.max(...all) : null;
  }

  // Если целевой номинал известен — берём нужную позицию
  if (targetNominal) {
    const matching = positions.filter(p => p.nominal === targetNominal);
    if (matching.length > 0) {
      // Среди совпадающих берём самую свежую (макс год), при равенстве — дороже
      matching.sort((a, b) => b.year - a.year || b.price - a.price);
      console.log(`      [zic] выбрана позиция ${targetNominal}р: ${matching[0].price} (${matching[0].year}г)`);
      return matching[0].price;
    }
  }

  // Нет целевого номинала (страница с одной позицией) — берём максимальную цену 2025г,
  // иначе просто максимальную
  const fresh = positions.filter(p => p.year >= 2025);
  const pool = fresh.length > 0 ? fresh : positions;
  pool.sort((a, b) => b.price - a.price);
  console.log(`      [zic] выбрана: ${pool[0].price} (${pool[0].year}г, номинал ${pool[0].nominal}р)`);
  return pool[0].price;
}


// ── ТСБанк: каталог золотых инвестиционных монет ─────────────────────────
// Одна страница содержит все 3 монеты (50р, 100р, 200р) — парсим по номиналу
const TSBNK_CATALOG_URL = "https://coins.tsbnk.ru/katalog/investitsionnye/filter/metal-is-8e446470d25258a7cc13f0d98621f813/apply/?sort-link=";
let tsbnkCatalogP = null; // Promise-кеш — один запрос на все 3 монеты

async function fetchTsbnkCatalog() {
  if (tsbnkCatalogP) return tsbnkCatalogP;
  tsbnkCatalogP = (async () => {
    console.log(`   [ТСБанк] Загружаю каталог монет...`);
    try {
      const r = await fetch(TSBNK_CATALOG_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ru-RU,ru;q=0.9",
        },
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) { console.log(`   [ТСБанк] HTTP ${r.status}`); tsbnkCatalogP = null; return null; }
      const html = await r.text();
      console.log(`   [ТСБанк] Каталог загружен (${Math.round(html.length / 1024)} KB)`);
      return html;
    } catch (err) {
      console.log(`   [ТСБанк] Ошибка: ${err.message}`);
      tsbnkCatalogP = null;
      return null;
    }
  })();
  return tsbnkCatalogP;
}

// Из HTML каталога извлекает цену нужной монеты по номиналу
// productName: "Георгий Победоносец 50 руб. (7,78 г)" → ищем карточку с "50" руб
function parseTsbnkCatalogPrice(html, productName) {
  const $ = cheerio.load(html);

  // Определяем номинал из имени продукта
  let targetNominal = null;
  if (/200\s*руб/i.test(productName)) targetNominal = 200;
  else if (/100\s*руб/i.test(productName)) targetNominal = 100;
  else if (/50\s*руб/i.test(productName)) targetNominal = 50;

  if (!targetNominal) return null;

  // Ищем карточки товаров — стандартная Bitrix структура каталога
  const cardSelectors = [
    ".catalog-item", ".bx-catalog-item", "[class*='catalog-item']",
    ".item", ".product-item", "[class*='product-item']",
    "li.col-md", ".col-md-4", ".col-sm-6",
  ];

  let cards = $();
  for (const sel of cardSelectors) {
    cards = $(sel);
    if (cards.length >= 2) break;
  }

  // Если карточки не нашли — пробуем через JSON-LD (список товаров)
  if (cards.length < 2) {
    let found = null;
    $('script[type="application/ld+json"]').each((_, el) => {
      if (found) return;
      try {
        const json = JSON.parse($(el).html() || "{}");
        // ItemList или массив Product
        const items = json["@type"] === "ItemList"
          ? (json.itemListElement || []).map((i) => i.item || i)
          : Array.isArray(json["@graph"]) ? json["@graph"] : [json];

        for (const item of items) {
          if (item["@type"] !== "Product" && item["@type"] !== "Offer") continue;
          const name = item.name || "";
          const nominalInName = name.match(/(\d+)\s*руб/i);
          if (!nominalInName || parseInt(nominalInName[1]) !== targetNominal) continue;
          const price = parsePrice(String(item?.offers?.price ?? item.price ?? ""));
          if (price && price > 1000) { found = price; return; }
        }
      } catch (_) {}
    });
    if (found) { console.log(`   [ТСБанк JSON-LD] ${targetNominal}р → ${found}`); return found; }
  }

  // Ищем в карточках по тексту номинала
  let bestPrice = null;
  cards.each((_, el) => {
    const card = $(el);
    const text = card.text().replace(/\s+/g, " ");

    // Проверяем что карточка содержит нужный номинал
    const nominalMatch = text.match(/(\d+)\s*руб/i);
    if (!nominalMatch || parseInt(nominalMatch[1]) !== targetNominal) return;

    // Извлекаем цену из itemprop или типичных классов
    let price = null;
    const ipEl = card.find('[itemprop="price"]').first();
    if (ipEl.length) {
      const content = ipEl.attr("content") || ipEl.text();
      price = parsePrice(content);
    }
    if (!price) {
      const priceEl = card.find("[class*='price'], [class*='Price']").first();
      price = parsePrice(priceEl.text());
    }
    if (price && price > 1000 && price < MAX_SANE_PRICE) bestPrice = price;
  });

  if (bestPrice) { console.log(`   [ТСБанк каталог] ${targetNominal}р → ${bestPrice}`); return bestPrice; }

  // Финальный fallback: ищем в тексте страницы блоки "Номинал ... Цена"
  // или просто все цены и берём по позиции
  const allPrices = [];
  $('[itemprop="price"]').each((_, el) => {
    const content = $(el).attr("content") || $(el).text();
    const p = parsePrice(content);
    if (p && p > 50000 && p < MAX_SANE_PRICE) allPrices.push(p);
  });

  if (allPrices.length > 0) {
    // Сортируем: 50р дешевле всего, 200р дороже всего
    allPrices.sort((a, b) => a - b);
    const idx = targetNominal === 50 ? 0 : targetNominal === 100 ? 1 : 2;
    const price = allPrices[Math.min(idx, allPrices.length - 1)];
    console.log(`   [ТСБанк по-позиции] ${targetNominal}р → ${price} (из ${allPrices.join(", ")})`);
    return price;
  }

  return null;
}

// Загружает страницу и ищет цену — Puppeteer для РСХБ, спец.парсер для ЗИК, cheerio для остальных
async function scrapePrice(url, productName = "") {
  // ── ТСБанк каталог (несколько монет на одной странице) — матчим по номиналу ──
  if (url.includes("coins.tsbnk.ru") && url.includes("filter")) {
    const html = await fetchTsbnkCatalog();
    if (html) {
      const price = parseTsbnkCatalogPrice(html, productName);
      if (price) return price;
    }
    console.log(`   [ТСБанк] каталог не дал результата, пробую как обычную страницу...`);
  }

  // ── УралСиб: прямой JSON API, самый быстрый ──
  if (url.includes("metal.uralsib.ru")) {
    const price = await scrapePriceUralsib(url);
    if (price) return price;
    console.log(`      [УралСиб] API не сработал, пробую cheerio...`);
  }

  // ── Ланта-Банк: ScraperAPI + cheerio ──
  if (url.includes("lanta.ru")) {
    const price = await scrapePriceLanta(url);
    if (price) return price;
    console.log(`      [Ланта] не сработал`);
    return null; // не пробуем прямой fetch — антибот
  }

  // ── Совкомбанк: прямой JSON API ──
  if (url.includes("sovcombank.ru")) {
    return await scrapePriceSovcom(url);
  }

  // ── Для РСХБ используем Puppeteer (выбирает Москву, берёт реальную цену) ──
  if (url.includes("coins.rshb.ru")) {
    const pptr = await getPuppeteer();
    if (pptr) {
      const price = await scrapePriceRSHB(url);
      if (price) return price;
      console.log(`      [puppeteer] не сработал, пробую cheerio...`);
    }
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
        "Cache-Control": "no-cache",
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      console.log(`   ⚠️  HTTP ${response.status} for ${url}`);
      return null;
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    // ── ЗИК: специальный парсер (несколько позиций на странице, берём нужную по номиналу) ──
    if (url.includes("zolotoy-club.ru")) {
      const zicPrice = scrapePriceZIC(html, url);
      if (zicPrice) return zicPrice;
    }

    // ── ТСБанк: точный селектор — без него берётся цена из блока похожих товаров ──
    if (url.includes("coins.tsbnk.ru")) {
      const el = $(".coin__price-actual [itemprop='price']").first();
      if (el.length) {
        const p = parsePrice(el.text().trim());
        if (p && p > 1000 && p < MAX_SANE_PRICE) {
          console.log(`      [tsbnk] ${p}`);
          return p;
        }
      }
    }

    // ── Стратегия 0: блок "Цена / шт" — специфика РСХБ (ПРИОРИТЕТ) ──
    // На странице есть текст "Цена / шт\n\n14 470"
    // ВАЖНО: ограничиваем захват до 12 символов чтобы не склеить два числа
    const fullText = $("body").text();
    const rshbMatch = fullText.match(/Цена\s*\/\s*шт[\s\S]{0,30}?(?:от\s*)?([\d\s]{4,12})(?:\s*[₽руб\n])/);
    if (rshbMatch) {
      const p = parsePrice(rshbMatch[1]);
      // Санитарная проверка: цена монеты/слитка не может быть > 50 млн руб
      if (p && p > 100 && p < 50_000_000) { console.log(`      [rshb-блок] ${p}`); return p; }
      else if (p) { console.log(`      [rshb-блок] отброшена нереальная цена: ${p}`); }
    }


    // <script type="application/ld+json">{"@type":"Product","offers":{"price":"111500"}}
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const json = JSON.parse($(el).html() || "{}");
        const offers = json.offers || (Array.isArray(json["@graph"]) && json["@graph"].find(n => n.offers)?.offers);
        const priceVal = offers?.price ?? offers?.lowPrice;
        if (priceVal) {
          const price = parsePrice(String(priceVal));
          if (price && price > 100) return price; // выходим через throw чтобы прервать .each
        }
      } catch (_e) {}
    });
    // повторяем с возвратом значения
    let found = null;
    $('script[type="application/ld+json"]').each((_, el) => {
      if (found) return;
      try {
        const json = JSON.parse($(el).html() || "{}");
        const nodes = [json, ...(json["@graph"] || [])];
        for (const node of nodes) {
          const offers = node.offers;
          if (!offers) continue;
          const priceVal = offers.price ?? offers.lowPrice;
          if (priceVal) { const p = parsePrice(String(priceVal)); if (p && p > 100) { found = p; return; } }
        }
      } catch (_e) {}
    });
    if (found) { console.log(`      [JSON-LD] ${found}`); return found; }

    // ── Стратегия 2: <span itemprop="price"> с числовым содержимым ──
    $('span[itemprop="price"], [itemprop="price"]').each((_, el) => {
      if (found) return;
      // Сначала проверяем атрибут content (часто там точное число)
      const content = $(el).attr("content");
      if (content) { const p = parsePrice(content); if (p && p > 100) { found = p; return; } }
      // Потом текст — но только если не "ЗВОНИТЕ" и не пустой
      const text = $(el).text().trim();
      if (text && !/звоните|call|цена по запросу/i.test(text)) {
        const p = parsePrice(text); if (p && p > 100) { found = p; }
      }
    });
    if (found) { console.log(`      [itemprop] ${found}`); return found; }

    // ── Стратегия 3: <meta itemprop="price" content="..."> ──
    const metaContent = $('meta[itemprop="price"]').attr("content")
      || $('meta[property="product:price:amount"]').attr("content")
      || $('meta[property="og:price:amount"]').attr("content");
    if (metaContent) { const p = parsePrice(metaContent); if (p && p > 100) { console.log(`      [meta] ${p}`); return p; } }

    // ── Стратегия 4: CSS-классы характерные для цен ──
    const priceSelectors = [
      ".coin_price-actual", ".price", ".product-price", ".current-price",
      ".price__current", ".price-current", ".price_current",
      "[class*='price-actual']", "[class*='price_actual']",
      "[class*='price-value']", "[class*='priceValue']",
      "[class*='current_price']", "[class*='currentPrice']",
    ];
    for (const sel of priceSelectors) {
      const text = $(sel).first().text().trim();
      if (text && !/звоните|call|запрос/i.test(text)) {
        const p = parsePrice(text); if (p && p > 100) { console.log(`      [CSS:${sel}] ${p}`); return p; }
      }
    }

    // ── Стратегия 5: Поиск в JavaScript-коде страницы ──
    // Ищем паттерны вида: "price":111500  /  price: 111500  /  'price':'111500'
    const scriptTexts = $("script:not([src])").map((_, el) => $(el).html()).get().join("\n");
    const jsPatterns = [
      /"price"\s*:\s*"?(\d[\d\s]*)"?/,
      /price\s*:\s*['"]?(\d[\d\s]{2,})['"]?/,
      /finalPrice\s*[=:]\s*(\d[\d\s]{2,})/,
      /PRICE['"]\s*:\s*['"]?(\d[\d\s]{2,})['"]?/i,
    ];
    for (const re of jsPatterns) {
      const match = scriptTexts.match(re);
      if (match) { const p = parsePrice(match[1]); if (p && p > 100) { console.log(`      [JS-regex] ${p}`); return p; } }
    }

    // ── Стратегия 6: Поиск числа рядом с "руб" в тексте страницы ──
    // "111 500 руб." — ищем в body, исключая навигацию и подвал
    const bodyText = $("body").clone().find("header,footer,nav,.header,.footer,.menu,.breadcrumb").remove().end().text();
    const rubPattern = /(\d[\d\s]{2,})\s*руб/gi;
    const rubMatches = [...bodyText.matchAll(rubPattern)]
      .map(m => parsePrice(m[1]))
      .filter(p => p && p > 1000) // цены на монеты > 1000 руб
      .sort((a, b) => a - b); // берём минимальную (часто дублируется со скидкой)
    if (rubMatches.length) { console.log(`      [ruб-text] ${rubMatches[0]}`); return rubMatches[0]; }

    // ── Стратегия 7: OG-теги ──
    const ogPrice = $('meta[property="og:price:standard_amount"]').attr("content");
    if (ogPrice) { const p = parsePrice(ogPrice); if (p && p > 100) { console.log(`      [og:price] ${p}`); return p; } }

    console.log(`   ⚠️  Цена не найдена ни одной из стратегий: ${url}`);
    return null;
  } catch (err) {
    console.log(`   ❌ Ошибка при парсинге ${url}: ${err.message}`);
    return null;
  }
}


// POST /api/scrape — наши цены, параллельно по 4 за раз
app.post("/api/scrape", async (req, res) => {
  const db = loadDB();
  const productId = req.body?.product_id;
  const productsToScrape = productId
    ? db.products.filter((p) => p.id === productId)
    : db.products.filter((p) => p.our_url);

  console.log(`\n🔍 Парсинг наших цен для ${productsToScrape.length} продуктов (параллельно по 4)...\n`);

  // Очередь для безопасной параллельной записи в JSON-базу
  let ourWriteQueue = Promise.resolve();
  function queueOurWrite(productId, price) {
    ourWriteQueue = ourWriteQueue.then(() => {
      const db = loadDB();
      const idx = db.products.findIndex((p) => p.id === productId);
      if (idx !== -1) {
        db.products[idx].our_price = price;
        db.products[idx].updated_date = new Date().toISOString();
        saveDB(db);
        scrapeStatusUpdatedAt = Date.now();
      }
    }).catch(() => {});
  }

  const allResults = [];

  // Все продукты параллельно — цена появляется сразу как спарсилась
  await Promise.all(productsToScrape.map(async (product) => {
    if (!product.our_url) { allResults.push({ id: product.id, name: product.name, price: null, status: "skip" }); return; }
    console.log(`   📦 ${product.name}`);
    const price = await scrapePrice(product.our_url, product.name);
    if (price !== null) {
      queueOurWrite(product.id, price);
      console.log(`   ✅ ${product.name}: ${price} руб.`);
      allResults.push({ id: product.id, name: product.name, price, status: "ok" });
    } else {
      console.log(`   ❌ ${product.name}: не удалось`);
      allResults.push({ id: product.id, name: product.name, price: null, status: "error" });
    }
  }));

  await ourWriteQueue;

  const ok = allResults.filter((r) => r.status === "ok").length;
  const fail = allResults.filter((r) => r.status === "error").length;
  console.log(`\n✅ Парсинг завершён: ${ok} успешно, ${fail} ошибок\n`);
  res.json({ ok: true, total: allResults.length, success: ok, failed: fail, results: allResults });
});

// POST /api/scrape-competitors — цены конкурентов, параллельно по 4, ЗИК с кешем страниц
app.post("/api/scrape-competitors", async (req, res) => {
  const db = loadDB();
  const productId = req.body?.product_id;
  const productsToScrape = productId
    ? db.products.filter((p) => p.id === productId)
    : db.products.filter((p) => p.competitor_urls?.length > 0);

  console.log(`\n🏢 Парсинг цен конкурентов для ${productsToScrape.length} продуктов (параллельно по 4)...\n`);

  // Кеш HTML страниц ЗИК — одна страница содержит несколько продуктов
  const pageCache = new Map();

  const tasks = [];
  for (const product of productsToScrape) {
    for (const cu of (product.competitor_urls || [])) {
      const competitor = db.competitors.find((c) => c.id === cu.competitor_id);
      if (!cu.url || !competitor) continue;
      tasks.push({ product, competitor, url: cu.url });
    }
  }

  // Очередь записей в БД — сериализует запись чтобы избежать race condition
  // при параллельном выполнении всех задач одновременно
  let writeQueue = Promise.resolve();
  function queueWrite(record) {
    writeQueue = writeQueue.then(() => {
      const db = loadDB();
      db.price_records.push(record);
      saveDB(db);
      scrapeStatusUpdatedAt = Date.now(); // сигнал фронтенду что появились новые данные
    }).catch(() => {});
  }

  const allResults = [];

  // Запускаем ВСЕ задачи параллельно — цены появляются по мере готовности
  await Promise.all(tasks.map(async ({ product, competitor, url }) => {
    console.log(`   📦 ${product.name} @ ${competitor.name}`);
    let price = null;

    if (url.includes("zolotoy-club.ru")) {
      const baseUrl = url.split("#")[0];
      if (!pageCache.has(baseUrl)) {
        try {
          const r = await fetch(baseUrl, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }, signal: AbortSignal.timeout(15000) });
          pageCache.set(baseUrl, r.ok ? await r.text() : null);
        } catch { pageCache.set(baseUrl, null); }
      }
      const html = pageCache.get(baseUrl);
      if (html) price = scrapePriceZIC(html, url + " " + product.name);
    } else {
      price = await scrapePrice(url);
    }

    if (price !== null && price > 0 && price < MAX_SANE_PRICE) {
      // Записываем немедленно — цена появится в UI при следующем поллинге (1s)
      queueWrite({
        id: uuidv4(), product_id: product.id, competitor_id: competitor.id,
        price, currency: product.currency || "RUB",
        source_url: url, created_date: new Date().toISOString(),
      });
      console.log(`   ✅ ${product.name} @ ${competitor.name}: ${price} руб.`);
      allResults.push({ product_name: product.name, competitor_name: competitor.name, price, status: "ok" });
    } else if (price !== null && price >= MAX_SANE_PRICE) {
      console.log(`   ⚠️  ${product.name} @ ${competitor.name}: нереальная цена ${price} руб., пропускаем`);
      allResults.push({ product_name: product.name, competitor_name: competitor.name, price: null, status: "error" });
    } else {
      console.log(`   ❌ ${product.name} @ ${competitor.name}: не удалось`);
      allResults.push({ product_name: product.name, competitor_name: competitor.name, price: null, status: "error" });
    }
  }));

  // Ждём завершения всей очереди записи перед ответом
  await writeQueue;

  const ok = allResults.filter((r) => r.status === "ok").length;
  const fail = allResults.filter((r) => r.status === "error").length;
  console.log(`\n✅ Парсинг конкурентов завершён: ${ok} успешно, ${fail} ошибок\n`);
  res.json({ ok: true, total: allResults.length, success: ok, failed: fail, results: allResults });
});

// POST /api/scrape-zic — парсит главную страницу ЗИК и матчит цены по всем продуктам
app.post("/api/scrape-zic", async (req, res) => {
  const db = loadDB();
  const ZIC_URL = "https://www.zolotoy-club.ru/";

  // Находим конкурента ЗИК
  const zic = db.competitors.find((c) => c.website?.includes("zolotoy-club.ru"));
  if (!zic) return res.status(400).json({ error: "Конкурент ЗИК не найден в базе" });

  console.log(`\n🏅 Парсинг ЗИК: загружаю ${ZIC_URL}...\n`);

  let html;
  try {
    const r = await fetch(ZIC_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept-Language": "ru-RU,ru;q=0.9",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(25000),
    });
    if (!r.ok) return res.status(502).json({ error: `ЗИК вернул ${r.status}` });
    html = await r.text(); // без лимита — берём всю страницу целиком
  } catch (err) {
    return res.status(502).json({ error: `Ошибка загрузки ЗИК: ${err.message}` });
  }

  // Парсим все блоки с ценами — ищем номинал + цену ПРОДАЖА от 1 шт.
  const $ = cheerio.load(html);

  // ── Структура карточки Tilda T774 ──────────────────────────────────────
  // t774__textwrapper
  //   ├── t-card__title  →  "100 руб. 1/2 унции"   (номинал)
  //   └── t-card__descr  →  "ПРОДАЖА от 1 шт.: 216 700 ₽"
  //
  // Нельзя резать body.text() по "ПРОДАЖА от 1 шт" — заголовок следующей
  // карточки ("100 руб") стоит ДО её строки ПРОДАЖА и попадает в конец
  // предыдущего блока → неверный матч nominal=100 + price=111600.
  //
  // Правильный подход: берём каждый t-card__descr как листовой элемент
  // и добавляем текст сиблинга-заголовка для определения номинала.

  const rawBlocks = [];
  $(".t-card__descr, [class*='t-card__descr']").each(function(_, el) {
    const descrText = $(el).text().replace(/\s+/g, " ").trim();
    if (!/ПРОДАЖА\s+от\s+1\s+шт/i.test(descrText)) return;
    // Заголовок с номиналом — прямой сиблинг внутри t774__textwrapper
    const titleText = $(el).siblings('[class*="t-card__title"], [class*="t-name"]').first()
      .text().replace(/\s+/g, " ").trim();
    rawBlocks.push(titleText + " " + descrText);
  });

  // Fallback: если DOM-подход ничего не нашёл (другая вёрстка Tilda)
  if (rawBlocks.length === 0) {
    const fullText = $("body").text();
    fullText.split(/(?=ПРОДАЖА\s+от\s+1\s+шт)/i)
      .filter(b => /ПРОДАЖА\s+от\s+1\s+шт/i.test(b))
      .forEach(b => rawBlocks.push(b));
  }

  const allPositions = rawBlocks.map(text => {
    // Цена строго после "ПРОДАЖА от 1 шт.:" — ограничиваем ширину захвата
    const priceMatch = text.match(/ПРОДАЖА\s+от\s+1\s+шт\.?\s*:?\s*\*?\s*([\d\s]{4,12})\s*[₽р]/i);
    if (!priceMatch) return null;
    const price = parsePrice(priceMatch[1]);
    if (!price || price < 1000) return null;

    // Пропускаем позиции "нет в наличии"
    if (/нет\s*в\s*наличии/i.test(text)) return null;

    let nominal = null;
    const hasSilver = /серебр/i.test(text);
    if (hasSilver && /3\s*руб/i.test(text)) nominal = 3;        // серебро 3 руб — первым!
    else if (/200\s*руб/i.test(text)) nominal = 200;
    else if (/100\s*руб/i.test(text)) nominal = 100;
    else if (/50\s*руб/i.test(text)) nominal = 50;
    else if (/25\s*руб/i.test(text)) nominal = 25;

    const yearMatch = text.match(/\b(202[3-9])\b/);
    const year = yearMatch ? parseInt(yearMatch[1]) : 0;

    return { price, nominal, year, text: text.slice(0, 80) };
  }).filter(Boolean);

  console.log(`   Найдено позиций на странице: ${allPositions.length}`);
  allPositions.forEach(p => console.log(`   • ${p.nominal}р — ${p.price} руб. (${p.year}г)`));

  // Матчим к нашим продуктам которые отслеживают ЗИК
  const productsWithZIC = db.products.filter(p =>
    p.competitor_urls?.some(cu => cu.competitor_id === zic.id)
  );

  const results = [];
  const freshDb = loadDB();

  for (const product of productsWithZIC) {
    // Определяем номинал продукта из его названия
    let targetNominal = null;
    if (/200\s*руб/i.test(product.name)) targetNominal = 200;
    else if (/100\s*руб/i.test(product.name)) targetNominal = 100;
    else if (/50\s*руб/i.test(product.name)) targetNominal = 50;
    else if (/25\s*руб/i.test(product.name)) targetNominal = 25;
    else if (/3\s*руб/i.test(product.name) && /серебр/i.test(product.name)) targetNominal = 3;

    const candidates = allPositions.filter(p => p.nominal === targetNominal);
    if (candidates.length === 0) {
      console.log(`   ⚠️  ${product.name}: позиция с номиналом ${targetNominal}р не найдена`);
      results.push({ product_name: product.name, price: null, status: "error" });
      continue;
    }

    // Берём самую свежую (макс год), при равенстве — дороже (новее = дороже)
    candidates.sort((a, b) => b.year - a.year || b.price - a.price);
    const chosen = candidates[0];

    freshDb.price_records.push({
      id: uuidv4(),
      product_id: product.id,
      competitor_id: zic.id,
      price: chosen.price,
      currency: product.currency || "RUB",
      source_url: ZIC_URL,
      created_date: new Date().toISOString(),
    });

    console.log(`   ✅ ${product.name}: ${chosen.price} руб. (${chosen.year}г)`);
    results.push({ product_name: product.name, price: chosen.price, year: chosen.year, status: "ok" });
  }

  saveDB(freshDb);

  const ok = results.filter(r => r.status === "ok").length;
  const fail = results.filter(r => r.status === "error").length;
  console.log(`\n✅ ЗИК завершён: ${ok} успешно, ${fail} ошибок\n`);
  res.json({ ok: true, total: results.length, success: ok, failed: fail, results });
});


// POST /api/scrape-lanta — парсит каталог Ланта-Банк через ScraperAPI
app.post("/api/scrape-lanta", async (req, res) => {
  const db = loadDB();
  const lanta = db.competitors.find((c) => c.website?.includes("lanta.ru"));
  if (!lanta) return res.status(400).json({ error: "Конкурент Ланта-Банк не найден в базе" });

  console.log(`\n🏦 Парсинг Ланта-Банк через ScraperAPI...\n`);

  // Сбрасываем кеши чтобы получить свежие данные
  lantaCache.reset();

  const productsWithLanta = db.products.filter(p =>
    p.competitor_urls?.some(cu => cu.competitor_id === lanta.id && cu.url)
  );

  // Очередь записи — предотвращает race condition при параллельном парсинге
  let writeQueue = Promise.resolve();
  function queueWrite(record) {
    writeQueue = writeQueue.then(() => {
      const db = loadDB();
      db.price_records.push(record);
      saveDB(db);
      scrapeStatusUpdatedAt = Date.now();
    }).catch(() => {});
  }

  const results = [];

  // Запускаем ВСЕ продукты параллельно — fetchLantaPage кешируется, реальный запрос к ScraperAPI только один
  await Promise.all(productsWithLanta.map(async (product) => {
    const cu = product.competitor_urls.find(c => c.competitor_id === lanta.id);
    console.log(`   📦 ${product.name}`);
    const price = await scrapePriceLanta(cu.url);

    if (price !== null) {
      queueWrite({
        id: uuidv4(), product_id: product.id, competitor_id: lanta.id,
        price, currency: product.currency || "RUB",
        source_url: cu.url, created_date: new Date().toISOString(),
      });
      console.log(`   ✅ ${product.name}: ${price} руб.`);
      results.push({ product_name: product.name, price, status: "ok" });
    } else {
      console.log(`   ❌ ${product.name}: не удалось`);
      results.push({ product_name: product.name, price: null, status: "error" });
    }
  }));

  await writeQueue;
  const ok = results.filter(r => r.status === "ok").length;
  const fail = results.filter(r => r.status === "error").length;
  console.log(`\n✅ Ланта-Банк завершён: ${ok} успешно, ${fail} ошибок\n`);
  res.json({ ok: true, total: results.length, success: ok, failed: fail, results });
});

// GET /api/debug/lanta — загружает HTML Ланты и сохраняет в файлы для диагностики
// Запустить: curl http://localhost:3001/api/debug/lanta
app.get("/api/debug/lanta", async (req, res) => {
  console.log("\n🔬 [DEBUG] Загружаю страницы Ланты для диагностики...\n");
  lantaCache.reset();

  const pages = [
    { url: "https://www.lanta.ru/metals/coins/", file: "lanta-debug-coins.html" },
    { url: "https://www.lanta.ru/metals/catalog/", file: "lanta-debug-catalog.html" },
  ];

  const results = [];
  for (const { url, file } of pages) {
    try {
      // ScrapingBee вызывается через fetchLantaPage, этот путь устарел
      console.log(`   Загружаю ${url}...`);
      const r = await fetch(scraperUrl, { signal: AbortSignal.timeout(120000) });
      const html = await r.text();
      const filePath = join(__dirname, file);
      writeFileSync(filePath, html, "utf-8");

      const hasCaptcha = /captcha/i.test(html);
      const hasCoins = /coinList|coinpopup|data-id/i.test(html);
      const liCount = (html.match(/<li/gi) || []).length;

      console.log(`   ✅ ${file}: ${Math.round(html.length / 1024)} KB, captcha: ${hasCaptcha}, hasCoins: ${hasCoins}, <li>: ${liCount}`);
      results.push({ url, file: filePath, size: html.length, hasCaptcha, hasCoins, liCount });
    } catch (err) {
      console.log(`   ❌ ${url}: ${err.message}`);
      results.push({ url, error: err.message });
    }
  }

  res.json({ message: "HTML дампы сохранены в server/", results });
});

// POST /api/scrape-sovcom — парсит слитки Совкомбанка через JSON API
app.post("/api/scrape-sovcom", async (req, res) => {
  const db = loadDB();
  const sovcom = db.competitors.find((c) => c.website?.includes("sovcombank.ru"));
  if (!sovcom) return res.status(400).json({ error: "Конкурент Совкомбанк не найден в базе" });

  console.log(`\n🏦 Парсинг Совкомбанк через API...\n`);

  // Сбрасываем кеш
  sovcomCacheP = null;

  const productsWithSovcom = db.products.filter(p =>
    p.competitor_urls?.some(cu => cu.competitor_id === sovcom.id && cu.url)
  );

  let writeQueue = Promise.resolve();
  function queueWrite(record) {
    writeQueue = writeQueue.then(() => {
      const db = loadDB();
      db.price_records.push(record);
      saveDB(db);
      scrapeStatusUpdatedAt = Date.now();
    }).catch(() => {});
  }

  const results = [];

  await Promise.all(productsWithSovcom.map(async (product) => {
    const cu = product.competitor_urls.find(c => c.competitor_id === sovcom.id);
    const price = await scrapePriceSovcom(cu.url);

    if (price !== null) {
      queueWrite({
        id: uuidv4(), product_id: product.id, competitor_id: sovcom.id,
        price, currency: product.currency || "RUB",
        source_url: cu.url, created_date: new Date().toISOString(),
      });
      console.log(`   ✅ ${product.name}: ${price} руб.`);
      results.push({ product_name: product.name, price, status: "ok" });
    } else {
      console.log(`   ❌ ${product.name}: не удалось`);
      results.push({ product_name: product.name, price: null, status: "error" });
    }
  }));

  await writeQueue;
  const ok = results.filter(r => r.status === "ok").length;
  const fail = results.filter(r => r.status === "error").length;
  console.log(`\n✅ Совкомбанк завершён: ${ok} успешно, ${fail} ошибок\n`);
  res.json({ ok: true, total: results.length, success: ok, failed: fail, results });
});

// POST /api/scrape-all — запускает всё сразу:
// ЗИК (быстро, ~1с) → сразу отвечает фронтенду
// наши цены + РСХБ продолжают работать в фоне
// Статус фонового обновления — фронтенд опрашивает этот endpoint
let scrapeStatus = {};
let scrapeStatusUpdatedAt = 0; // timestamp ms — фронтенд сравнивает чтобы обнаружить новые данные

app.get("/api/scrape-status", (req, res) => {
  res.json({ ...scrapeStatus, updatedAt: scrapeStatusUpdatedAt });
});

// DELETE /api/price-records/current — сбрасывает текущие записи перед обновлением
// Фронтенд вызывает это ДО scrape-all чтобы таблица сразу показала прочерки
app.delete("/api/price-records/current", (req, res) => {
  const db = loadDB();
  db.price_records = [];
  saveDB(db);
  res.json({ ok: true });
});

app.post("/api/scrape-all", async (req, res) => {
  console.log(`\n🚀 Запускаю полное обновление цен...\n`);

  scrapeStatus = { zic: "loading", lanta: "loading", our: "loading", competitors: "loading", sovcom: "loading" };
  scrapeStatusUpdatedAt = Date.now();

  // Сбрасываем кеши чтобы получить свежие цены
  tsbnkCatalogP = null;
  sovcomCacheP = null;

  // Отвечаем фронтенду НЕМЕДЛЕННО — все 4 источника работают параллельно в фоне
  res.json({ ok: true, message: "Парсинг запущен, данные появляются по мере готовности..." });

  // ЗИК, Ланта, наши цены и конкуренты — все параллельно, каждый пишет в БД сразу по готовности
  Promise.allSettled([

    // ЗИК (~1 сек) — пишет в БД сразу, фронтенд увидит через ближайший polling
    fetch(`http://localhost:${PORT}/api/scrape-zic`, { method: "POST" })
      .then(r => r.json())
      .then(d => {
        console.log(`✅ ЗИК готов: ${d.success} цен`);
        scrapeStatus.zic = "done";
        scrapeStatusUpdatedAt = Date.now();
      })
      .catch(e => { console.log(`⚠️ ЗИК ошибка: ${e.message}`); scrapeStatus.zic = "error"; scrapeStatusUpdatedAt = Date.now(); }),

    // Ланта (~15-20 сек через ScraperAPI) — не блокирует остальных
    fetch(`http://localhost:${PORT}/api/scrape-lanta`, { method: "POST" })
      .then(r => r.json())
      .then(d => {
        console.log(`✅ Ланта готова: ${d.success} цен`);
        scrapeStatus.lanta = "done";
        scrapeStatusUpdatedAt = Date.now();
      })
      .catch(e => { console.log(`⚠️ Ланта ошибка: ${e.message}`); scrapeStatus.lanta = "error"; scrapeStatusUpdatedAt = Date.now(); }),

    // Наши цены (Puppeteer + cheerio) — параллельно с остальными
    fetch(`http://localhost:${PORT}/api/scrape`, { method: "POST" })
      .then(r => r.json())
      .then(d => {
        console.log(`✅ Наши цены готовы: ${d.success} позиций`);
        scrapeStatus.our = "done";
        scrapeStatusUpdatedAt = Date.now();
      })
      .catch(e => { console.log(`⚠️ Ошибка наших цен: ${e.message}`); scrapeStatus.our = "error"; scrapeStatusUpdatedAt = Date.now(); }),

    // Конкуренты РСХБ + УралСиб — параллельно с остальными
    fetch(`http://localhost:${PORT}/api/scrape-competitors`, { method: "POST" })
      .then(r => r.json())
      .then(d => {
        console.log(`✅ Конкуренты готовы: ${d.success} позиций`);
        scrapeStatus.competitors = "done";
        scrapeStatusUpdatedAt = Date.now();
      })
      .catch(e => { console.log(`⚠️ Ошибка конкурентов: ${e.message}`); scrapeStatus.competitors = "error"; scrapeStatusUpdatedAt = Date.now(); }),

    // Совкомбанк (~1-2 сек, прямой API) — параллельно со всеми
    fetch(`http://localhost:${PORT}/api/scrape-sovcom`, { method: "POST" })
      .then(r => r.json())
      .then(d => {
        console.log(`✅ Совкомбанк готов: ${d.success} позиций`);
        scrapeStatus.sovcom = "done";
        scrapeStatusUpdatedAt = Date.now();
      })
      .catch(e => { console.log(`⚠️ Ошибка Совкомбанк: ${e.message}`); scrapeStatus.sovcom = "error"; scrapeStatusUpdatedAt = Date.now(); }),

  ]).then(() => {
    console.log("\n🏁 Полное обновление завершено\n");
    scrapeStatusUpdatedAt = Date.now();
  });
});


const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`✅ PriceChecker API running on http://localhost:${PORT}`);
  console.log(`   Database: ${DB_PATH}`);
});
