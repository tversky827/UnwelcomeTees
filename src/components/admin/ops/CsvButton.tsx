"use client";

/** Client-side CSV download of tabular data. */
export function CsvButton({ filename, rows, label = "Export CSV" }: { filename: string; rows: Record<string, string | number | null | undefined>[]; label?: string }) {
  function download() {
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button onClick={download} disabled={!rows.length} className="label text-ash hover:text-bone disabled:opacity-40">{label} ↓</button>
  );
}
