// Heuristic invoice field extraction from raw OCR/PDF text.
import { parse, isValid, format } from "date-fns";

export interface ExtractedField<T> {
  value: T | null;
  confidence: number; // 0..1
}

export interface ExtractedInvoice {
  invoice_number: ExtractedField<string>;
  payee_name: ExtractedField<string>;
  description: ExtractedField<string>;
  invoice_date: ExtractedField<string>; // yyyy-mm-dd
  amount: ExtractedField<number>;
}

const DATE_FORMATS = [
  "dd-MM-yyyy",
  "dd/MM/yyyy",
  "dd.MM.yyyy",
  "yyyy-MM-dd",
  "yyyy/MM/dd",
  "dd-MMM-yyyy",
  "dd MMM yyyy",
  "MMM dd, yyyy",
  "MMMM dd, yyyy",
  "MM/dd/yyyy",
];

function parseDateLoose(input: string): Date | null {
  for (const fmt of DATE_FORMATS) {
    const d = parse(input, fmt, new Date());
    if (isValid(d) && d.getFullYear() > 1990 && d.getFullYear() < 2100) {
      return d;
    }
  }
  return null;
}

export function extractInvoiceFields(rawText: string): ExtractedInvoice {
  const text = rawText.replace(/\r/g, "");
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  return {
    invoice_number: extractInvoiceNumber(text),
    payee_name: extractPayee(lines),
    description: extractDescription(lines),
    invoice_date: extractDate(text),
    amount: extractAmount(text),
  };
}

function extractInvoiceNumber(text: string): ExtractedField<string> {
  const patterns = [
    /invoice\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-\/_]{2,40})/i,
    /inv\s*(?:no\.?|#)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-\/_]{2,40})/i,
    /bill\s*(?:no\.?|number|#)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-\/_]{2,40})/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return { value: m[1].trim(), confidence: 0.85 };
  }
  return { value: null, confidence: 0 };
}

function extractPayee(lines: string[]): ExtractedField<string> {
  const labelIdx = lines.findIndex((l) =>
    /^(payee|bill\s*from|from|vendor|supplier|company)[:\s]/i.test(l),
  );
  if (labelIdx >= 0) {
    const sameLine = lines[labelIdx].split(/[:\s]/).slice(1).join(" ").trim();
    if (sameLine.length > 2) return { value: sameLine, confidence: 0.7 };
    const next = lines[labelIdx + 1];
    if (next && next.length > 2) return { value: next, confidence: 0.65 };
  }
  // Fallback: first non-trivial line
  const candidate = lines.find((l) => l.length > 4 && /[A-Za-z]/.test(l));
  return candidate
    ? { value: candidate.slice(0, 80), confidence: 0.4 }
    : { value: null, confidence: 0 };
}

function extractDescription(lines: string[]): ExtractedField<string> {
  const idx = lines.findIndex((l) =>
    /^(description|particulars|details|service|item)[:\s]/i.test(l),
  );
  if (idx >= 0) {
    const sameLine = lines[idx].replace(/^[^:]*:\s*/, "").trim();
    if (sameLine.length > 3) return { value: sameLine, confidence: 0.7 };
    const next = lines[idx + 1];
    if (next) return { value: next.slice(0, 200), confidence: 0.6 };
  }
  return { value: null, confidence: 0 };
}

function extractDate(text: string): ExtractedField<string> {
  // Look for "Invoice Date: ..." or "Date: ..." preferentially.
  const labeled = text.match(
    /(?:invoice\s*date|bill\s*date|date)\s*[:\-]?\s*([0-9A-Za-z][0-9A-Za-z\-\/\.\, ]{6,30})/i,
  );
  if (labeled) {
    const d = parseDateLoose(labeled[1].trim());
    if (d) return { value: format(d, "yyyy-MM-dd"), confidence: 0.85 };
  }
  // Fallback — first parsable date in the text
  const tokenRe = /\b\d{1,2}[\-\/\.]\d{1,2}[\-\/\.]\d{2,4}\b|\b\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2}\b|\b\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}\b/g;
  const matches = text.match(tokenRe) || [];
  for (const tok of matches) {
    const d = parseDateLoose(tok);
    if (d) return { value: format(d, "yyyy-MM-dd"), confidence: 0.6 };
  }
  return { value: null, confidence: 0 };
}

function extractAmount(text: string): ExtractedField<number> {
  // Prefer "Total / Grand Total / Amount Due / Net Payable"
  const labelRe = /(grand\s*total|total\s*amount|net\s*payable|amount\s*due|total)\s*[:\-]?\s*(?:rs\.?|inr|₹|usd|\$)?\s*([0-9][0-9,]*\.?[0-9]*)/gi;
  let best: { value: number; confidence: number } | null = null;
  let m: RegExpExecArray | null;
  while ((m = labelRe.exec(text)) !== null) {
    const num = parseFloat(m[2].replace(/,/g, ""));
    if (!isNaN(num) && num > 0) {
      const conf =
        /grand\s*total|net\s*payable|amount\s*due/i.test(m[1]) ? 0.9 : 0.8;
      if (!best || num > best.value) best = { value: num, confidence: conf };
    }
  }
  if (best) return best;
  // Fallback: largest currency-like number in the text
  const nums = (text.match(/(?:rs\.?|inr|₹|usd|\$)\s*([0-9][0-9,]*\.?[0-9]+)/gi) || [])
    .map((s) => parseFloat(s.replace(/[^0-9.]/g, "")))
    .filter((n) => !isNaN(n) && n > 0);
  if (nums.length > 0) {
    return { value: Math.max(...nums), confidence: 0.45 };
  }
  return { value: null, confidence: 0 };
}