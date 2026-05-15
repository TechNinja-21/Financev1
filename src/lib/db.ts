import Dexie, { type Table } from "dexie";

export type Role = "admin" | "finance" | "viewer";

export interface Study {
  code: string;
  name: string;
}

export interface Site {
  code: string;
  name: string;
  study_code: string;
}

export interface Vendor {
  id: string;
  code: string;
  name: string;
  site_code: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  salt: string;
  role: Role;
  created_at: number;
}

export type PayeeType =
  | "Ethics Committee"
  | "Patient Visit"
  | "Travel Reimbursement"
  | "Coordinator Fees"
  | "Archival Fees"
  | "Other Site Payments"
  | "Stationary and Equipments"
  | "Other Vendors";

export const PAYEE_TYPES: PayeeType[] = [
  "Ethics Committee",
  "Patient Visit",
  "Travel Reimbursement",
  "Coordinator Fees",
  "Archival Fees",
  "Other Site Payments",
  "Stationary and Equipments",
  "Other Vendors",
];

export interface Invoice {
  serial: string;
  study_code: string;
  site_code: string;
  invoice_number: string;
  payee_name: string;
  payee_type: PayeeType;
  vendor_code: string | null;
  description: string;
  invoice_date: string; // ISO yyyy-mm-dd
  submitted_to_cird_date: string;
  amount: number;
  file_id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  ocr_confidence: number;
  created_by: string;
  created_at: number;
  updated_by: string;
  updated_at: number;
}

export interface FileRecord {
  id: string;
  blob: Blob;
  sha256: string;
}

export interface PaymentTracker {
  serial: string; // FK → Invoice.serial (PK)
  study_code: string;
  site_code: string;
  invoice_number: string;
  amount: number;
  invoice_date: string;
  vendor_code: string | null;
  invoice_received_date: string; // auto ISO date
  barcode: string | null;
  payment_clearance_date: string | null;
  total_amount_paid: number | null;
  withhold_amount: number | null;
  neft_details: string | null;
  payment_advice_id: string | null; // FK → PaymentAdvice.id
  payment_status: boolean; // false=pending, true=cleared
  updated_by: string;
  updated_at: number;
}

export interface PaymentAdvice {
  id: string;
  serial: string; // FK → Invoice.serial
  blob: Blob;
  file_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by: string;
  uploaded_at: number;
}

// ── Feature 3: CRA & Budget ─────────────────────────────────────────────────

export interface StudyBudget {
  id: string;
  study_code: string;
  site_code: string;
  version: number;
  effective_date: string; // ISO yyyy-mm-dd
  file_name: string;
  mime_type: string;
  file_size: number;
  blob: Blob;
  uploaded_by: string;
  uploaded_at: number;
}

export interface BudgetLineItem {
  id: string;
  budget_id: string;
  study_code: string;
  site_code: string;
  visit_name: string;
  visit_code: string;
  procedure: string;
  budgeted_amount: number;
  payee_type: PayeeType;
  expected_vendor: string;
  visit_frequency: number;
}

export type CRAVisitStatus = "Completed" | "Pending";

export interface CRAVisit {
  id: string;
  study_code: string;
  site_code: string;
  subject_id: string | null;
  visit_name: string;
  visit_date: string; // ISO yyyy-mm-dd
  cra_name: string;
  status: CRAVisitStatus;
  remarks: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export type ExpectedInvoiceStatus =
  | "Expected"
  | "Invoice Received"
  | "Invoice Pending"
  | "Payment Cleared";

export interface ExpectedInvoice {
  id: string;
  cra_visit_id: string;
  study_code: string;
  site_code: string;
  visit_name: string;
  expected_amount: number;
  expected_payee: string;
  expected_invoice_type: PayeeType;
  expected_date: string; // ISO yyyy-mm-dd
  status: ExpectedInvoiceStatus;
  matched_invoice_serial: string | null;
  created_at: number;
  updated_at: number;
}

export interface CRANotification {
  id: string;
  cra_visit_id: string;
  expected_invoice_id: string;
  study_code: string;
  site_code: string;
  visit_name: string;
  expected_amount: number;
  message: string;
  is_read: boolean;
  created_at: number;
}

export interface InvoiceMatching {
  id: string;
  expected_invoice_id: string;
  actual_invoice_serial: string;
  matched_at: number;
  matched_by: string;
}

// ── Feature 3 Extended: CRA Payment Tracking Tables ─────────────────────────

export type CRAPaymentStatus = "Expected" | "Pending" | "Completed";
export type VisitType = "On-Site" | "Telephonic";

export interface PatientVisitFee {
  id: string;
  study_code: string;
  site_code: string;
  subject_id: string;
  visit_number: string;
  visit_name: string;
  visit_code: string;
  visit_type: VisitType;
  planned_date: string;
  actual_visit_date: string | null;
  cra_name: string;
  visit_status: string;
  amount: number;
  status: CRAPaymentStatus;
  payment_type: "Patient Visit Fees";
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface CoordinatorFee {
  id: string;
  study_code: string;
  site_code: string;
  month: string; // "YYYY-MM"
  month_label: string; // "January 2026"
  amount: number;
  status: CRAPaymentStatus;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface TravelReimbursement {
  id: string;
  study_code: string;
  site_code: string;
  subject_id: string;
  visit_number: string;
  visit_name: string;
  visit_code: string;
  visit_type: VisitType;
  planned_date: string;
  actual_visit_date: string | null;
  cra_name: string;
  visit_status: string;
  amount: number;
  status: CRAPaymentStatus;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface AuditEvent {
  id?: number;
  at: number;
  actor_id: string;
  actor_email: string;
  action: string;
  entity: string;
  entity_id: string;
  details: string;
}

export interface Counter {
  key: string; // year-study-site
  value: number;
}

export interface SessionRecord {
  id: "current";
  user_id: string;
  created_at: number;
}

class InvoiceDB extends Dexie {
  studies!: Table<Study, string>;
  sites!: Table<Site, string>;
  vendors!: Table<Vendor, string>;
  users!: Table<User, string>;
  invoices!: Table<Invoice, string>;
  files!: Table<FileRecord, string>;
  audit!: Table<AuditEvent, number>;
  counters!: Table<Counter, string>;
  session!: Table<SessionRecord, string>;
  payment_tracker!: Table<PaymentTracker, string>;
  payment_advice!: Table<PaymentAdvice, string>;
  study_budgets!: Table<StudyBudget, string>;
  budget_line_items!: Table<BudgetLineItem, string>;
  cra_visits!: Table<CRAVisit, string>;
  expected_invoices!: Table<ExpectedInvoice, string>;
  cra_notifications!: Table<CRANotification, string>;
  invoice_matching!: Table<InvoiceMatching, string>;
  patient_visit_fees!: Table<PatientVisitFee, string>;
  coordinator_fees!: Table<CoordinatorFee, string>;
  travel_reimbursements!: Table<TravelReimbursement, string>;

  constructor() {
    super("cird_invoice_db");
    this.version(1).stores({
      studies: "code, name",
      sites: "code, study_code",
      vendors: "id, code, site_code, &[code+site_code]",
      users: "id, &email, role",
      invoices:
        "serial, study_code, site_code, invoice_number, payee_name, vendor_code, invoice_date, amount, created_at, [study_code+site_code], [study_code+site_code+invoice_date]",
      files: "id, sha256",
      audit: "++id, at, actor_id, entity, entity_id",
      counters: "key",
      session: "id",
    });
    this.version(2).stores({
      studies: "code, name",
      sites: "code, study_code",
      vendors: "id, code, site_code, &[code+site_code]",
      users: "id, &email, role",
      invoices:
        "serial, study_code, site_code, invoice_number, payee_name, vendor_code, invoice_date, amount, created_at, [study_code+site_code], [study_code+site_code+invoice_date]",
      files: "id, sha256",
      audit: "++id, at, actor_id, entity, entity_id",
      counters: "key",
      session: "id",
      payment_tracker: "serial, study_code, site_code, vendor_code, payment_status, invoice_received_date",
      payment_advice: "id, serial, uploaded_at",
    });
    this.version(3).stores({
      studies: "code, name",
      sites: "code, study_code",
      vendors: "id, code, site_code, &[code+site_code]",
      users: "id, &email, role",
      invoices:
        "serial, study_code, site_code, invoice_number, payee_name, vendor_code, invoice_date, amount, created_at, [study_code+site_code], [study_code+site_code+invoice_date]",
      files: "id, sha256",
      audit: "++id, at, actor_id, entity, entity_id",
      counters: "key",
      session: "id",
      payment_tracker: "serial, study_code, site_code, vendor_code, payment_status, invoice_received_date",
      payment_advice: "id, serial, uploaded_at",
      study_budgets: "id, study_code, site_code, version, uploaded_at",
      budget_line_items: "id, budget_id, study_code, site_code, visit_name, visit_code",
      cra_visits: "id, study_code, site_code, status, visit_date, cra_name, created_at",
      expected_invoices: "id, cra_visit_id, study_code, site_code, status, expected_date, created_at",
      cra_notifications: "id, cra_visit_id, expected_invoice_id, is_read, created_at",
      invoice_matching: "id, expected_invoice_id, actual_invoice_serial, matched_at",
    });
    this.version(4).stores({
      studies: "code, name",
      sites: "code, study_code",
      vendors: "id, code, site_code, &[code+site_code]",
      users: "id, &email, role",
      invoices: "serial, study_code, site_code, invoice_number, payee_name, vendor_code, invoice_date, amount, created_at, [study_code+site_code], [study_code+site_code+invoice_date]",
      files: "id, sha256",
      audit: "++id, at, actor_id, entity, entity_id",
      counters: "key",
      session: "id",
      payment_tracker: "serial, study_code, site_code, vendor_code, payment_status, invoice_received_date",
      payment_advice: "id, serial, uploaded_at",
      study_budgets: "id, study_code, site_code, version, uploaded_at",
      budget_line_items: "id, budget_id, study_code, site_code, visit_name, visit_code",
      cra_visits: "id, study_code, site_code, status, visit_date, cra_name, created_at",
      expected_invoices: "id, cra_visit_id, study_code, site_code, status, expected_date, created_at",
      cra_notifications: "id, cra_visit_id, expected_invoice_id, is_read, created_at",
      invoice_matching: "id, expected_invoice_id, actual_invoice_serial, matched_at",
      patient_visit_fees: "id, study_code, site_code, status, cra_name, planned_date, created_at",
      coordinator_fees: "id, study_code, site_code, status, month, created_at",
      travel_reimbursements: "id, study_code, site_code, status, cra_name, planned_date, created_at",
    });
  }
}

export const db = new InvoiceDB();

export const STUDIES: Study[] = [
  { code: "22419", name: "Alport" },
  { code: "22041", name: "Alpine" },
  { code: "19920", name: "Fionna" },
  { code: "20186", name: "Fionna Ole" },
];

export const SEED_SITES: Site[] = [
  {
    code: "60001",
    name: "The Institute of Postgraduate Medical Education and Research (SSKM Hospital)",
    study_code: "22419",
  },
  { code: "60002", name: "Mavani Research Center", study_code: "22419" },
  {
    code: "60003",
    name: "All India Institute of Medical Sciences",
    study_code: "22419",
  },
  { code: "60008", name: "K.G. Hospital", study_code: "22419" },
];

let seededPromise: Promise<void> | null = null;

export function ensureSeeded(): Promise<void> {
  if (seededPromise) return seededPromise;
  seededPromise = (async () => {
    const studyCount = await db.studies.count();
    if (studyCount === 0) {
      await db.studies.bulkPut(STUDIES);
    }
    const siteCount = await db.sites.count();
    if (siteCount === 0) {
      await db.sites.bulkPut(SEED_SITES);
    }
  })();
  return seededPromise;
}

export async function hasAnyUser(): Promise<boolean> {
  return (await db.users.count()) > 0;
}