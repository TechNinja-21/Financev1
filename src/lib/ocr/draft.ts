// Holds the in-progress upload (file + OCR result) between Upload and Details
// pages. Lives only in memory (lost on refresh — by design for privacy).
import type { ExtractedInvoice } from "./extract";

export interface InvoiceDraft {
  file: File;
  studyCode: string;
  siteCode: string;
  ocrText: string;
  ocrConfidence: number;
  extracted: ExtractedInvoice;
  sha256: string;
}

let draft: InvoiceDraft | null = null;

export function setDraft(d: InvoiceDraft) {
  draft = d;
}
export function getDraft(): InvoiceDraft | null {
  return draft;
}
export function clearDraft() {
  draft = null;
}