import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// ─── cn ───────────────────────────────────────────────────────────────────────
// Стандартная утилита shadcn/ui — объединяет классы через clsx и
// дедуплицирует конфликтующие Tailwind-классы через tailwind-merge.
// Именно её ожидают все компоненты из @/components/ui/*.
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// ─── debounce ─────────────────────────────────────────────────────────────────
export function debounce<T extends (...args: any[]) => void>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout>;
  return function (...args: Parameters<T>) {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
}

// ─── throttle ─────────────────────────────────────────────────────────────────
export function throttle<T extends (...args: any[]) => void>(
  fn: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  return function (...args: Parameters<T>) {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => { inThrottle = false; }, limit);
    }
  };
}

// ─── fetchJson ────────────────────────────────────────────────────────────────
export async function fetchJson<T = unknown>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  return response.json() as Promise<T>;
}

// ─── formatDate ───────────────────────────────────────────────────────────────
export function formatDate(date: string | number | Date): string {
  const d = new Date(date);
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
