import { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink, FileImage, FileText, Film, Headphones, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

interface EvidenceGalleryProps {
  caseId: string;
  userRole: 'learner' | 'provider' | 'judge';
  canUpload: boolean;
  refreshKey?: number;
}

interface CaseEvidence {
  id: string;
  title: string;
  description: string | null;
  content: string | null;
  evidence_type: string;
  file_name: string | null;
  file_size: number | null;
  file_url: string | null;
  file_type: string | null;
  is_public: boolean;
  evidence_weight: string;
  submitter_type: string;
  created_at: string;
}

export default function EvidenceGallery({ caseId, userRole, canUpload, refreshKey = 0 }: EvidenceGalleryProps) {
  const [evidence, setEvidence] = useState<CaseEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    let query = supabase
      .from("dispute_evidence")
      .select("id, title, description, content, evidence_type, file_name, file_size, file_url, file_type, is_public, evidence_weight, submitter_type, created_at")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false });

    if (userRole !== "judge") {
      query = query.eq("is_public", true);
    }

    const { data, error } = await query;
    if (error) {
      console.error("Failed to load case evidence:", error);
      setLoadError(true);
      toast.error("Could not load the case evidence.");
    } else {
      setEvidence((data || []) as CaseEvidence[]);
    }
    setLoading(false);
  }, [caseId, userRole]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence, refreshKey]);

  const fileIcon = (evidenceType: string) => {
    if (evidenceType === "image" || evidenceType === "screenshot") return FileImage;
    if (evidenceType === "video") return Film;
    if (evidenceType === "audio") return Headphones;
    return FileText;
  };

  const formatFileSize = (bytes: number | null) => {
    if (!bytes) return null;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Evidence submitted</h2>
          <p className="mt-1 text-sm text-slate-500">
            {evidence.length} {evidence.length === 1 ? "item" : "items"} on this case
          </p>
        </div>
        {canUpload && (
          <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            Upload enabled
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading evidence…
        </div>
      ) : loadError ? (
        <div className="py-8 text-center">
          <p className="text-sm text-slate-600">Evidence could not be loaded.</p>
          <button type="button" onClick={() => void loadEvidence()} className="mt-2 text-sm font-semibold text-teal-700 hover:text-teal-800">
            Try again
          </button>
        </div>
      ) : evidence.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-5 py-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 font-medium text-slate-700">No evidence has been submitted</p>
          <p className="mt-1 text-sm text-slate-500">Submitted documents will appear here for everyone on the case.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {evidence.map((item) => {
            const Icon = fileIcon(item.evidence_type);
            return (
              <article key={item.id} className="min-w-0 rounded-xl border border-slate-200 p-4 transition hover:border-teal-200 hover:bg-slate-50/70">
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-teal-50 p-2 text-teal-700">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words font-medium text-slate-900">{item.title}</h3>
                      {!item.is_public && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Judge only</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.submitter_type === "judge" ? "Judge" : item.submitter_type === "learner" ? "Learner" : "Provider"} · {new Date(item.created_at).toLocaleDateString()}
                    </p>
                    {(item.description || item.content) && (
                      <p className="mt-2 line-clamp-3 text-sm leading-5 text-slate-600">
                        {item.description || item.content}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500">
                      <span className="capitalize">{item.evidence_weight} weight</span>
                      {item.file_name && <span className="max-w-full truncate">{item.file_name}</span>}
                      {formatFileSize(item.file_size) && <span>{formatFileSize(item.file_size)}</span>}
                    </div>
                    {item.file_url && (
                      <a
                        href={item.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-800"
                      >
                        {item.file_type?.startsWith("image/") ? <ExternalLink className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                        {item.file_type?.startsWith("image/") ? "View file" : "Open file"}
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}