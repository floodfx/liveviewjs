import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import CodeSnippet, { type LineHighlightSpec } from "./CodeSnippet";
import styles from "../../pages/index.module.css";

type SampleId = "diagram" | "avatar" | "video";

interface SampleFileSpec {
  id: SampleId;
  name: string;
  sizeBytes: number;
  mime: string;
  sizeLabel: string;
  sampleKind?: "diagram" | "avatar";
  isInvalidHint?: boolean;
}

interface UploadEntry {
  id: string;
  name: string;
  sizeBytes: number;
  mime: string;
  progress: number;
  chunksDone: number;
  chunksTotal: number;
  status: "staged" | "uploading" | "done" | "rejected";
  error?: string;
  ruleLines?: number[];
  previewUrl?: string;
  sampleKind?: "diagram" | "avatar";
}

const MAX_BYTES = 5_000_000;
const MAX_ENTRIES = 3;
const CHUNK_BYTES = 256_000;
const ALLOWED_EXTS = [".png", ".webp", ".jpg", ".jpeg"];

const SAMPLE_FILES: readonly SampleFileSpec[] = [
  {
    id: "diagram",
    name: "diagram.png",
    sizeBytes: 1_240_000,
    mime: "image/png",
    sizeLabel: "1.2 MB",
    sampleKind: "diagram",
  },
  {
    id: "avatar",
    name: "avatar.webp",
    sizeBytes: 280_000,
    mime: "image/webp",
    sizeLabel: "280 KB",
    sampleKind: "avatar",
  },
  {
    id: "video",
    name: "raw-video.mov",
    sizeBytes: 18_400_000,
    mime: "video/quicktime",
    sizeLabel: "18.4 MB",
    isInvalidHint: true,
  },
];

// Line numbers referenced below:
// 3: accept: [".png", ".webp", ".jpg"],
// 4: maxFileSize: 5_000_000,
// 5: maxEntries: 3,
// 10: socket.consumeUploadedEntries("media", saveFile);
// 17: <LiveImgPreview entry={entry} />
const UPLOADS_SNIPPET = `mount(socket) {
  socket.allowUpload("media", {
    accept: [".png", ".webp", ".jpg"],
    maxFileSize: 5_000_000,
    maxEntries: 3,
  });
},
handleEvent(event, socket) {
  if (event.type === "save") {
    socket.consumeUploadedEntries("media", saveFile);
  }
},
render: ({ uploads }) => (
  <form phx-change="validate" phx-submit="save">
    <LiveFileInput upload={uploads.media} />
    {uploads.media.entries.map((entry) => (
      <LiveImgPreview entry={entry} />
    ))}
    <button type="submit">Upload</button>
  </form>
)`;

function formatSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

function SampleThumb({ kind, size = 56 }: { kind?: "diagram" | "avatar"; size?: number }): JSX.Element {
  if (kind === "avatar") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="6" fill="#0d1b2a" />
        <circle cx="32" cy="24" r="11" fill="#0cafba" />
        <path d="M12 56c2.5-11 11-16 20-16s17.5 5 20 16" fill="#5eead4" opacity="0.82" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="6" fill="#0d1b2a" />
      <rect x="10" y="12" width="20" height="13" rx="2" fill="#0cafba" />
      <rect x="34" y="39" width="20" height="13" rx="2" fill="#f59e0b" />
      <path d="M30 18.5h14v20.5" stroke="#5eead4" strokeWidth="2.5" fill="none" />
      <circle cx="44" cy="18.5" r="3" fill="#5eead4" />
    </svg>
  );
}

export default function UploadsSection(): JSX.Element {
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [dragging, setDragging] = useState(false);
  const timersRef = useRef<number[]>([]);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearInterval(t));
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const stagedCount = entries.filter((e) => e.status === "staged").length;
  const uploadingCount = entries.filter((e) => e.status === "uploading").length;
  const doneCount = entries.filter((e) => e.status === "done").length;

  const highlightLines = useMemo<Record<number, LineHighlightSpec>>(() => {
    const map: Record<number, LineHighlightSpec> = {};
    const rejected = entries.filter((e) => e.status === "rejected");
    for (const item of rejected) {
      const lower = item.name.toLowerCase();
      const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".")) : "file";
      if (item.ruleLines?.includes(3)) {
        map[3] = { tone: "rose", note: `← ${ext} rejected` };
      }
      if (item.ruleLines?.includes(4)) {
        map[4] = { tone: "rose", note: `← ${formatSize(item.sizeBytes)} > 5 MB` };
      }
      if (item.ruleLines?.includes(5)) {
        map[5] = { tone: "rose", note: "← max 3 files" };
      }
    }
    if (uploadingCount > 0 || doneCount > 0) {
      map[10] = {
        tone: "teal",
        note: uploadingCount > 0 ? "← streaming chunks" : "← chunks consumed",
      };
    } else if (stagedCount > 0) {
      map[17] = { tone: "teal", note: "← live preview" };
    }
    return map;
  }, [entries, stagedCount, uploadingCount, doneCount]);

  const stageFile = (
    name: string,
    sizeBytes: number,
    mime: string,
    opts?: { previewUrl?: string; sampleKind?: "diagram" | "avatar" }
  ) => {
    const id = `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const lower = name.toLowerCase();
    const extAllowed = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
    const sizeAllowed = sizeBytes <= MAX_BYTES;
    const chunksTotal = Math.max(1, Math.ceil(sizeBytes / CHUNK_BYTES));

    if (!extAllowed || !sizeAllowed) {
      const reasons: string[] = [];
      const ruleLines: number[] = [];
      if (!extAllowed) {
        const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".")) : "type";
        reasons.push(`${ext} blocked by accept (line 3)`);
        ruleLines.push(3);
      }
      if (!sizeAllowed) {
        reasons.push(`${formatSize(sizeBytes)} exceeds maxFileSize (line 4)`);
        ruleLines.push(4);
      }
      setEntries((prev) =>
        [
          {
            id,
            name,
            sizeBytes,
            mime,
            progress: 0,
            chunksDone: 0,
            chunksTotal,
            status: "rejected" as const,
            error: `Rejected before upload: ${reasons.join(" and ")}`,
            ruleLines,
          },
          ...prev,
        ].slice(0, 5)
      );
      return;
    }

    setEntries((prev) => {
      const activeCount = prev.filter((item) => item.status !== "rejected").length;
      if (activeCount >= MAX_ENTRIES) {
        return [
          {
            id,
            name,
            sizeBytes,
            mime,
            progress: 0,
            chunksDone: 0,
            chunksTotal,
            status: "rejected" as const,
            error: `Rejected before upload: exceeds maxEntries: ${MAX_ENTRIES} (line 5)`,
            ruleLines: [5],
          },
          ...prev,
        ].slice(0, 5);
      }

      return [
        {
          id,
          name,
          sizeBytes,
          mime,
          progress: 0,
          chunksDone: 0,
          chunksTotal,
          status: "staged" as const,
          ...opts,
        },
        ...prev,
      ].slice(0, 5);
    });
  };

  const handleStageSample = (sample: SampleFileSpec) => {
    stageFile(sample.name, sample.sizeBytes, sample.mime, {
      sampleKind: sample.sampleKind,
    });
  };

  const handleFileList = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
      if (previewUrl) urlsRef.current.push(previewUrl);
      stageFile(file.name, file.size, file.type || "application/octet-stream", { previewUrl });
    });
  };

  const handleUploadStaged = () => {
    const toUpload = entries.filter((e) => e.status === "staged");
    if (toUpload.length === 0) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const uploadIds = new Set(toUpload.map((e) => e.id));

    if (reducedMotion) {
      setEntries((prev) =>
        prev.map((item) =>
          uploadIds.has(item.id)
            ? { ...item, progress: 100, chunksDone: item.chunksTotal, status: "done" }
            : item
        )
      );
      return;
    }

    setEntries((prev) =>
      prev.map((item) =>
        uploadIds.has(item.id)
          ? {
              ...item,
              progress: 20,
              chunksDone: Math.max(1, Math.round(item.chunksTotal * 0.2)),
              status: "uploading",
            }
          : item
      )
    );

    let step = 1;
    const interval = window.setInterval(() => {
      step += 1;
      const pct = Math.min(100, step * 25);
      setEntries((prev) =>
        prev.map((item) => {
          if (!uploadIds.has(item.id)) return item;
          const doneChunks = Math.min(
            item.chunksTotal,
            Math.max(1, Math.round((pct / 100) * item.chunksTotal))
          );
          return {
            ...item,
            progress: pct,
            chunksDone: doneChunks,
            status: pct >= 100 ? "done" : "uploading",
          };
        })
      );
      if (pct >= 100) {
        window.clearInterval(interval);
      }
    }, 140);
    timersRef.current.push(interval);
  };

  const handleRemoveEntry = (id: string) => {
    setEntries((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClear = () => {
    timersRef.current.forEach((t) => window.clearInterval(t));
    timersRef.current = [];
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
    setEntries([]);
  };

  return (
    <section id="progressive-uploads" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>PROGRESSIVE UPLOADS</h2>
          <p className={styles.railCopy}>
            Stage instant previews, reject bad files against server rules, then stream valid files
            in chunks.
          </p>
          <Link className={styles.railLink} to="/docs/file-upload/overview">
            uploads docs ↗
          </Link>
        </div>

        <div className={styles.stage}>
          <p className={styles.microPrompt}>
            <span className={styles.promptCaret}>▸</span>
            drag or click a sample below (or drop a file) to preview, then click Upload.
          </p>

          <div
            className={styles.uploadDropzone}
            data-dragging={dragging ? "true" : undefined}
            data-testid="upload-dropzone"
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const sampleId = e.dataTransfer.getData("application/x-lv-sample") as SampleId;
              if (sampleId) {
                const sample = SAMPLE_FILES.find((s) => s.id === sampleId);
                if (sample) {
                  handleStageSample(sample);
                  return;
                }
              }
              handleFileList(e.dataTransfer.files);
            }}
          >
            <input
              type="file"
              className={styles.uploadInput}
              accept="image/*"
              multiple
              aria-label="Upload image files"
              onChange={(e) => {
                handleFileList(e.target.files);
                e.currentTarget.value = "";
              }}
            />
            <span style={{ fontFamily: "var(--mono)", fontSize: "0.82rem", color: "#eef2f7" }}>
              Drop .png, .webp, or .jpg here{" "}
              <span style={{ whiteSpace: "nowrap" }}>(max 5.0 MB)</span>
            </span>
            <span className={styles.hatchSub}>drag samples here or pick a file from disk</span>
          </div>

          <div className={styles.sampleRow}>
            {SAMPLE_FILES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                draggable
                data-testid={`sample-${sample.id}`}
                className={sample.isInvalidHint ? styles.sampleChipWarn : styles.sampleChip}
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-lv-sample", sample.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => handleStageSample(sample)}
              >
                <span className={styles.sampleGrip} aria-hidden="true">
                  ⋮⋮
                </span>
                <span>
                  {sample.name} · {sample.sizeLabel}
                </span>
              </button>
            ))}
          </div>

          {entries.length > 0 ? (
            <div className={styles.uploadTray} data-testid="upload-queue">
              <div className={styles.uploadTrayBar}>
                <span className={styles.uploadTrayLabel}>
                  Preview tray · {entries.length} {entries.length === 1 ? "item" : "items"}
                </span>
                <div className={styles.uploadTrayActions}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    data-testid="upload-start-btn"
                    disabled={stagedCount === 0 || uploadingCount > 0}
                    onClick={handleUploadStaged}
                  >
                    {uploadingCount > 0
                      ? "Uploading..."
                      : stagedCount > 0
                      ? `Upload (${stagedCount})`
                      : "Upload"}
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    data-testid="upload-clear-btn"
                    onClick={handleClear}
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className={styles.uploadQueue}>
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className={
                      entry.status === "rejected"
                        ? styles.uploadItemRejected
                        : styles.uploadItem
                    }
                    data-status={entry.status}
                  >
                    <div className={styles.uploadThumbLarge}>
                      {entry.status === "rejected" ? (
                        <span
                          style={{
                            color: "var(--rose)",
                            fontFamily: "var(--mono)",
                            fontSize: "1.1rem",
                          }}
                        >
                          ✕
                        </span>
                      ) : entry.previewUrl ? (
                        <img
                          src={entry.previewUrl}
                          alt={entry.name}
                          className={styles.uploadThumbLarge}
                        />
                      ) : (
                        <SampleThumb kind={entry.sampleKind} size={64} />
                      )}
                    </div>

                    <div>
                      <div className={styles.uploadMetaRow}>
                        <span style={{ color: "#f8fafc", fontWeight: 600 }}>
                          {entry.name}{" "}
                          <span className={styles.hatchSub}>({formatSize(entry.sizeBytes)})</span>
                        </span>
                        {entry.status === "rejected" ? (
                          <span className={styles.statusError}>rejected</span>
                        ) : entry.status === "staged" ? (
                          <span className={styles.statusWarn}>client preview · ready</span>
                        ) : entry.status === "done" ? (
                          <span className={styles.statusOk}>
                            100% · {entry.chunksTotal}/{entry.chunksTotal} chunks · SHA-256 verified
                          </span>
                        ) : (
                          <span className={styles.statusWarn}>
                            {entry.progress}% · {entry.chunksDone}/{entry.chunksTotal} chunks
                          </span>
                        )}
                      </div>

                      {entry.status === "rejected" ? (
                        <p className={styles.errorTag} style={{ marginTop: 0 }}>
                          {entry.error}
                        </p>
                      ) : entry.status === "staged" ? (
                        <div className={styles.stagedMeta}>
                          <span>&lt;LiveImgPreview /&gt;</span>
                          <span>
                            {entry.chunksTotal} {entry.chunksTotal === 1 ? "chunk" : "chunks"} queued
                          </span>
                        </div>
                      ) : (
                        <div className={styles.uploadProgressTrack}>
                          <div
                            className={styles.uploadProgressFill}
                            style={{ width: `${entry.progress}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className={styles.todoDelete}
                      aria-label={`Remove ${entry.name}`}
                      onClick={() => handleRemoveEntry(entry.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <CodeSnippet
            title="upload.tsx"
            rightNote="chunked + validated"
            code={UPLOADS_SNIPPET}
            showLineNumbers
            highlightLines={highlightLines}
          />
        </div>
      </div>
    </section>
  );
}
