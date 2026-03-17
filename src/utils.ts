// src/utils.ts

// ─── Роутинг ──────────────────────────────────────────────────────────────────
const PAGE_ROUTES: Record<string, string> = {
  Dashboard:        "/",
  Products:         "/products",
  ProductDetail:    "/products",
  Competitors:      "/competitors",
  CompetitorDetail: "/competitors",
  Market:           "/market",
  Alerts:           "/alerts",
  Settings:         "/settings",
};

export const createPageUrl = (pageName: string): string =>
  PAGE_ROUTES[pageName] ?? `/${pageName.toLowerCase()}`;

// ─── Форматирование валюты ────────────────────────────────────────────────────
export const formatCurrency = (
  amount: number,
  currency = "USD"
): string => {
  const safeCurrency = currency || "USD";
  const locale = safeCurrency === "RUB" ? "ru-RU" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: safeCurrency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
};

// ─── Форматирование дат ───────────────────────────────────────────────────────
// Короткий формат: дд/мм/гггг
export const formatDateShort = (date: string | Date): string => {
  const d = new Date(date);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

// ─── Прочие утилиты ───────────────────────────────────────────────────────────
export const convertCurrency = (amount: number, rate: number): number =>
  amount * rate;

export const capitalizeFirstLetter = (str: string): string =>
  str.charAt(0).toUpperCase() + str.slice(1);

export const isNumber = (value: unknown): boolean =>
  typeof value === "number" ? !isNaN(value) : !isNaN(Number(value));
