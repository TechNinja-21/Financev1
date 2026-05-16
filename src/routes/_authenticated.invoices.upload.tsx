import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { db, ensureSeeded, type Site, type Study } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { runOcr } from "@/lib/ocr/run";
import { extractInvoiceFields } from "@/lib/ocr/extract";
import { setDraft } from "@/lib/ocr/draft";
import { sha256Blob } from "@/lib/crypto";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Upload as UploadIcon, FileWarning, AlertCircle } from "lucide-react";
import { toast } from "sonner";

const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPT = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];

export const Route = createFileRoute("/_authenticated/invoices/upload")({
  head: () => ({ meta: [{ title: "Upload Invoice — CIRD" }] }),
  component: UploadPage,
});

function UploadPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [studyCode, setStudyCode] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ msg: string; pct: number } | null>(null);
  const [duplicate, setDuplicate] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      await ensureSeeded();
      setStudies(await db.studies.toArray());
    })();
  }, []);

  useEffect(() => {
    (async () => {
      if (!studyCode) {
        setSites([]);
        setSiteCode("");
        return;
      }
      const list = await db.sites
        .where("study_code")
        .equals(studyCode)
        .toArray();
      setSites(list);
      setSiteCode("");
    })();
  }, [studyCode]);

  const canSubmit = !!studyCode && !!siteCode && !!file && !busy;
  const sitesEmpty = useMemo(() => !!studyCode && sites.length === 0, [studyCode, sites]);

  async function onChooseFile(f: File | null) {
    setDuplicate(null);
    setFile(null);
    if (!f) return;
    if (f.size > MAX_BYTES) {
      toast.error("File exceeds 25 MB limit");
      return;
    }
    if (!ACCEPT.includes(f.type) && !/\.(pdf|jpg|jpeg|png)$/i.test(f.name)) {
      toast.error("Only PDF, JPG, JPEG, PNG are allowed");
      return;
    }
    setFile(f);
    // Async duplicate check
    const sha = await sha256Blob(f);
    const existing = await db.files.where("sha256").equals(sha).first();
    if (existing) {
      const inv = await db.invoices.where("file_id").equals(existing.id).first();
      setDuplicate(inv ? inv.serial : "(orphan file)");
    }
  }

  async function onAnalyze() {
    if (!file || !studyCode || !siteCode) return;
    if (!auth.canEdit) {
      toast.error("Your role cannot upload invoices");
      return;
    }
    setBusy(true);
    setProgress({ msg: "Preparing…", pct: 5 });
    try {
      const sha = await sha256Blob(file);
      setProgress({ msg: "Analyzing invoice…", pct: 15 });
      const ocr = await runOcr(file, (msg, pct) => setProgress({ msg, pct }));
      
      if (!ocr.text || ocr.text.trim().length === 0) {
        throw new Error("Could not extract any text from invoice. Please ensure the file is a valid PDF or image.");
      }
      
      setProgress({ msg: "Extracting fields…", pct: 85 });
      const extracted = extractInvoiceFields(ocr.text);
      
      setProgress({ msg: "Preparing for review…", pct: 95 });
      setDraft({
        file,
        studyCode,
        siteCode,
        ocrText: ocr.text,
        ocrConfidence: ocr.confidence,
        extracted,
        sha256: sha,
      });
      
      setProgress({ msg: "Complete!", pct: 100 });
      setTimeout(() => {
        navigate({ to: "/invoices/new" });
      }, 300);
    } catch (e) {
      console.error("Invoice analysis error:", e);
      const errorMsg = e instanceof Error ? e.message : String(e);
      
      // Show more detailed error message
      if (errorMsg.includes("worker")) {
        toast.error("OCR engine failed to initialize. Please try again.");
      } else if (errorMsg.includes("PDF")) {
        toast.error("PDF processing failed. Please ensure it's a valid PDF file.");
      } else if (errorMsg.includes("image")) {
        toast.error("Image processing failed. Please ensure it's a valid image file.");
      } else if (errorMsg.includes("extract")) {
        toast.error("Could not extract text from invoice. Try a clearer image or PDF.");
      } else {
        toast.error("Failed to analyze invoice: " + errorMsg);
      }
      
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight">Upload Invoice</h1>
      <p className="text-sm text-muted-foreground mt-1">
        Step 1 of 2 — Select the study and site, then upload the invoice file.
      </p>

      <div className="bg-card border border-border rounded-lg p-6 mt-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Study *</Label>
            <Select value={studyCode} onValueChange={setStudyCode}>
              <SelectTrigger><SelectValue placeholder="Select study" /></SelectTrigger>
              <SelectContent>
                {studies.map((s) => (
                  <SelectItem key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Site *</Label>
            <Select value={siteCode} onValueChange={setSiteCode} disabled={!studyCode}>
              <SelectTrigger>
                <SelectValue placeholder={studyCode ? "Select site" : "Choose a study first"} />
              </SelectTrigger>
              <SelectContent>
                {sites.map((s) => (
                  <SelectItem key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sitesEmpty ? (
              <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                No sites seeded for this study yet — admins can add them later.
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Invoice file *</Label>
          <FileDrop onFile={onChooseFile} file={file} />
          {duplicate ? (
            <div className="text-sm rounded-md bg-warning/10 text-foreground border border-warning/30 px-3 py-2 flex items-start gap-2">
              <FileWarning className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">Possible duplicate</div>
                <div className="text-muted-foreground text-xs">
                  An identical file is already stored under <span className="font-mono">{duplicate}</span>. You can still continue if intentional.
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {progress ? (
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">{progress.msg}</div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        ) : null}

        <div className="flex justify-end pt-2">
          <Button onClick={onAnalyze} disabled={!canSubmit}>
            <UploadIcon className="w-4 h-4 mr-2" />
            {busy ? "Analyzing…" : "Upload & Analyze"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function FileDrop({
  file,
  onFile,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  return (
    <label
      className="block border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:bg-muted/30 transition-colors"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0] ?? null;
        onFile(f);
      }}
    >
      <input
        type="file"
        className="hidden"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      <UploadIcon className="w-6 h-6 mx-auto text-muted-foreground" />
      <div className="mt-2 text-sm">
        {file ? (
          <span className="font-medium">{file.name}</span>
        ) : (
          <span>
            Drop file here, or <span className="text-primary underline">browse</span>
          </span>
        )}
      </div>
      <div className="text-xs text-muted-foreground mt-1">
        PDF, JPG, JPEG, PNG · up to 25 MB
      </div>
    </label>
  );
}