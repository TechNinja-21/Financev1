import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format, parseISO } from "date-fns";
import {
  db,
  PAYEE_TYPES,
  type PayeeType,
  type Site,
  type Study,
  type Vendor,
} from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { clearDraft, getDraft } from "@/lib/ocr/draft";
import { nextSerial } from "@/lib/serial";
import { randomId } from "@/lib/crypto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sparkles, Save } from "lucide-react";
import { toast } from "sonner";

const VENDOR_REQUIRED: PayeeType[] = [
  "Other Site Payments",
  "Other Vendors",
  "Stationary and Equipments",
];

const schema = z
  .object({
    invoice_number: z.string().trim().min(1, "Required").max(80),
    payee_name: z.string().trim().min(1, "Required").max(200),
    payee_type: z.enum(PAYEE_TYPES as [string, ...string[]]),
    vendor_code: z.string().trim().max(80).optional().or(z.literal("")),
    description: z.string().trim().max(500).optional().or(z.literal("")),
    invoice_date: z.string().refine((v) => !!v && !isNaN(Date.parse(v)), "Valid date required"),
    submitted_to_cird_date: z.string().refine((v) => !!v && !isNaN(Date.parse(v)), "Valid date required"),
    amount: z
      .number({ message: "Amount required" })
      .positive("Amount must be > 0")
      .finite(),
  })
  .refine(
    (v) =>
      !VENDOR_REQUIRED.includes(v.payee_type as PayeeType) ||
      !!(v.vendor_code && v.vendor_code.length > 0),
    { message: "Vendor code is required for this payee type", path: ["vendor_code"] },
  );

type FormValues = z.infer<typeof schema>;

export const Route = createFileRoute("/_authenticated/invoices/new")({
  head: () => ({ meta: [{ title: "Invoice details — CIRD" }] }),
  component: NewInvoicePage,
});

function NewInvoicePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const draft = getDraft();
  const [study, setStudy] = useState<Study | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);

  useEffect(() => {
    if (!draft) {
      navigate({ to: "/invoices/upload" });
      return;
    }
    (async () => {
      const [s, st] = await Promise.all([
        db.studies.get(draft.studyCode),
        db.sites.get(draft.siteCode),
      ]);
      setStudy(s ?? null);
      setSite(st ?? null);
      setVendors(
        await db.vendors.where("site_code").equals(draft.siteCode).toArray(),
      );
    })();
  }, [draft, navigate]);

  const today = format(new Date(), "yyyy-MM-dd");

  const defaults: FormValues = useMemo(() => {
    const ex = draft?.extracted;
    return {
      invoice_number: ex?.invoice_number.value ?? "",
      payee_name: ex?.payee_name.value ?? "",
      payee_type: "Other Vendors",
      vendor_code: "",
      description: ex?.description.value ?? "",
      invoice_date: ex?.invoice_date.value ?? today,
      submitted_to_cird_date: today,
      amount: ex?.amount.value ?? 0,
    };
  }, [draft, today]);

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
    values: defaults,
  });

  const payeeType = watch("payee_type") as PayeeType;
  const vendorRequired = VENDOR_REQUIRED.includes(payeeType);

  if (!draft) return null;

  async function onSubmit(values: FormValues) {
    if (!draft || !auth.user) return;
    try {
      const ext = (draft.file.name.split(".").pop() || "bin").toLowerCase();
      const year = new Date(values.invoice_date).getFullYear();

      const result = await db.transaction(
        "rw",
        [db.invoices, db.files, db.counters, db.audit, db.payment_tracker],
        async () => {
          const serial = await nextSerial(year, draft.studyCode, draft.siteCode);
          // Reuse file id if duplicate already in store
          let fileId: string;
          const existing = await db.files.where("sha256").equals(draft.sha256).first();
          if (existing) {
            fileId = existing.id;
          } else {
            fileId = randomId();
            await db.files.add({
              id: fileId,
              blob: draft.file,
              sha256: draft.sha256,
            });
          }
          const now = Date.now();
          await db.invoices.add({
            serial,
            study_code: draft.studyCode,
            site_code: draft.siteCode,
            invoice_number: values.invoice_number.trim(),
            payee_name: values.payee_name.trim(),
            payee_type: values.payee_type as PayeeType,
            vendor_code: values.vendor_code ? values.vendor_code.trim() : null,
            description: values.description ?? "",
            invoice_date: values.invoice_date,
            submitted_to_cird_date: values.submitted_to_cird_date,
            amount: Number(values.amount),
            file_id: fileId,
            file_name: draft.file.name,
            mime_type: draft.file.type || "application/octet-stream",
            file_size: draft.file.size,
            ocr_confidence: draft.ocrConfidence,
            created_by: auth.user!.id,
            created_at: now,
            updated_by: auth.user!.id,
            updated_at: now,
          });
          // Auto-create payment tracker row
          await db.payment_tracker.add({
            serial,
            study_code: draft.studyCode,
            site_code: draft.siteCode,
            invoice_number: values.invoice_number.trim(),
            amount: Number(values.amount),
            invoice_date: values.invoice_date,
            vendor_code: values.vendor_code ? values.vendor_code.trim() : null,
            invoice_received_date: format(new Date(), "yyyy-MM-dd"),
            barcode: null,
            payment_clearance_date: null,
            total_amount_paid: null,
            withhold_amount: null,
            neft_details: null,
            payment_advice_id: null,
            payment_status: false,
            updated_by: auth.user!.id,
            updated_at: now,
          });
          return serial;
        },
      );
      await logAudit(
        { id: auth.user.id, email: auth.user.email },
        "create",
        "invoice",
        result,
        { ext, file_name: draft.file.name },
      );
      clearDraft();
      toast.success(`Invoice saved as ${result}`);
      navigate({ to: "/invoices/$serial", params: { serial: result } });
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to save invoice");
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoice Details</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Step 2 of 2 — Review the AI-extracted fields and edit as needed.
          </p>
        </div>
        <div className="text-sm text-muted-foreground text-right">
          <div>{study?.code} — {study?.name}</div>
          <div className="text-xs">{site?.code} — {site?.name}</div>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="bg-card border border-border rounded-lg p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Invoice Number *" error={errors.invoice_number?.message} aiConfidence={draft.extracted.invoice_number.confidence}>
            <Input {...register("invoice_number")} />
          </Field>

          <Field label="Payee Name *" error={errors.payee_name?.message} aiConfidence={draft.extracted.payee_name.confidence}>
            <Input {...register("payee_name")} />
          </Field>

          <Field label="Payee Type *" error={errors.payee_type?.message}>
            <Controller
              control={control}
              name="payee_type"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAYEE_TYPES.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field label={`Vendor Code${vendorRequired ? " *" : ""}`} error={errors.vendor_code?.message}>
            <Controller
              control={control}
              name="vendor_code"
              render={({ field }) => (
                <>
                  <Input
                    list="vendor-list"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    placeholder={vendors.length ? "Type or pick from list" : "Type vendor code"}
                  />
                  <datalist id="vendor-list">
                    {vendors.map((v) => (
                      <option key={v.id} value={v.code}>{v.name}</option>
                    ))}
                  </datalist>
                </>
              )}
            />
          </Field>

          <Field label="Invoice Date *" error={errors.invoice_date?.message} aiConfidence={draft.extracted.invoice_date.confidence}>
            <Controller
              control={control}
              name="invoice_date"
              render={({ field }) => (
                <Input
                  type="date"
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value)}
                />
              )}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Display: {safeFormat(watch("invoice_date"))}
            </p>
          </Field>

          <Field label="Submitted to CIRD *" error={errors.submitted_to_cird_date?.message}>
            <Controller
              control={control}
              name="submitted_to_cird_date"
              render={({ field }) => (
                <Input type="date" value={field.value} onChange={(e) => field.onChange(e.target.value)} />
              )}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Display: {safeFormat(watch("submitted_to_cird_date"))}
            </p>
          </Field>

          <Field label="Amount *" error={errors.amount?.message} aiConfidence={draft.extracted.amount.confidence}>
            <Input
              type="number"
              step="0.01"
              min="0"
              {...register("amount", { valueAsNumber: true })}
            />
          </Field>
        </div>

        <Field label="Invoice Description" error={errors.description?.message} aiConfidence={draft.extracted.description.confidence}>
          <Textarea rows={3} {...register("description")} />
        </Field>

        <div className="flex justify-between items-center pt-3 border-t border-border">
          <Link to="/invoices/upload" className="text-sm text-muted-foreground hover:text-foreground">
            ← Back
          </Link>
          <Button type="submit" disabled={isSubmitting}>
            <Save className="w-4 h-4 mr-2" />
            {isSubmitting ? "Saving…" : "Save Invoice"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  children,
  error,
  aiConfidence,
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
  aiConfidence?: number;
}) {
  const showAi = typeof aiConfidence === "number" && aiConfidence > 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-sm">{label}</Label>
        {showAi ? (
          <span
            title={`AI confidence ${(aiConfidence! * 100).toFixed(0)}%`}
            className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-accent text-accent-foreground"
          >
            <Sparkles className="w-2.5 h-2.5" />
            AI · {(aiConfidence! * 100).toFixed(0)}%
          </span>
        ) : null}
      </div>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

function safeFormat(s: string): string {
  try {
    return format(parseISO(s), "dd-MMM-yyyy");
  } catch {
    return "—";
  }
}