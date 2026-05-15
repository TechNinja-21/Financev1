import { db } from "./db";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function monthName(monthIndex: number): string {
  return MONTHS[monthIndex];
}

export function buildArchivePath(opts: {
  studyCode: string;
  studyName: string;
  siteCode: string;
  siteName: string;
  invoiceDate: string; // yyyy-mm-dd
  serial: string;
  ext: string;
}): string {
  const d = new Date(opts.invoiceDate);
  const year = d.getFullYear();
  const month = monthName(d.getMonth());
  const safeSite = opts.siteName.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 60);
  return `/Invoices/${opts.studyCode}-${opts.studyName}/${opts.siteCode}-${safeSite}/${year}/${month}/${opts.serial}.${opts.ext}`;
}

/**
 * Generate next serial INV-YYYY-STUDY-SITE-NNNN.
 * Must be called inside a Dexie transaction that includes `counters` table
 * to be atomic.
 */
export function buildPaymentAdvicePath(opts: {
  studyCode: string;
  studyName: string;
  siteCode: string;
  siteName: string;
  serial: string;
  fileName: string;
}): string {
  const safeSite = opts.siteName.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 60);
  const now = new Date();
  const year = now.getFullYear();
  const month = monthName(now.getMonth());
  return `/Payment_Advice/${opts.studyCode}-${opts.studyName}/${opts.siteCode}-${safeSite}/${year}/${month}/${opts.serial}/${opts.fileName}`;
}

export async function nextSerial(
  year: number,
  studyCode: string,
  siteCode: string,
): Promise<string> {
  const key = `${year}-${studyCode}-${siteCode}`;
  const existing = await db.counters.get(key);
  const next = (existing?.value ?? 0) + 1;
  await db.counters.put({ key, value: next });
  const padded = next.toString().padStart(4, "0");
  return `INV-${year}-${studyCode}-${siteCode}-${padded}`;
}