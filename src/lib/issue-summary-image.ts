import {
  buildIssueSummary,
  SUMMARY_PAGE_SIZE,
  SUMMARY_SEVERITY_LABELS,
  SUMMARY_STATUS_LABELS,
} from "./issue-summary";
import type { CaseData, Severity } from "./types";

/** Browser-only rendering, called after hydration; no original file or case data leaves the browser. */
export function renderIssueSummary(
  data: CaseData,
  ids: readonly string[] | undefined,
  page: number,
  scope: string,
) {
  const summary = buildIssueSummary(data, ids);
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 2100;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("La création de l’image n’est pas disponible dans ce navigateur.");
  const styles = getComputedStyle(document.documentElement);
  const color = (token: string) => styles.getPropertyValue(`--${token}`).trim();
  const ink = color("foreground"),
    muted = color("muted-foreground"),
    border = color("border");
  const severityToken: Record<Severity, string> = {
    CRITICAL: "critical",
    HIGH: "high",
    MEDIUM: "medium",
    LOW: "low",
  };
  const font = styles.getPropertyValue("--font-sans").trim() || "sans-serif";
  function text(value: string, x: number, y: number, size = 24, fill = ink, bold = false) {
    if (!ctx) return;
    ctx.fillStyle = fill;
    ctx.font = `${bold ? 600 : 400} ${size}px ${font}`;
    ctx.fillText(value, x, y);
  }
  function box(x: number, y: number, w: number, h: number, fill: string) {
    if (!ctx) return;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  }
  function wrap(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    lines: number,
    fill = ink,
    bold = false,
  ) {
    if (!ctx) return;
    ctx.font = `${bold ? 600 : 400} ${size}px ${font}`;
    // Character-level wrapping also handles long filenames/cell identifiers without overflow.
    const output: string[] = [];
    let line = "";
    for (const character of value.replace(/\s+/g, " ")) {
      if (ctx.measureText(line + character).width > width && line) {
        output.push(line.trim());
        line = "";
      }
      line += character;
    }
    if (line) output.push(line.trim());
    const shown = output.slice(0, lines);
    if (output.length > lines) {
      let last = shown[lines - 1] ?? "";
      while (ctx.measureText(`${last}…`).width > width && last) last = last.slice(0, -1);
      shown[lines - 1] = `${last}…`;
    }
    shown.forEach((row, i) => text(row, x, y + i * (size + 8), size, fill, bold));
  }

  box(0, 0, 1600, 2100, color("surface"));
  box(0, 0, 1600, 12, color("primary"));
  text("VERIDEX / SYNTHÈSE DE REVUE", 70, 75, 24, color("primary"), true);
  text(`${page + 1} / ${summary.pages}`, 1420, 75, 24, muted);
  wrap(data.case.name, 70, 155, 1460, 48, 2, ink, true);
  text(
    `${scope} · État du dossier : ${data.case.status} · ${new Date().toLocaleDateString("fr-FR")}`,
    70,
    265,
    23,
    muted,
  );
  const metrics = [
    [summary.issues.length, "ANOMALIES"],
    [summary.pending, "À EXAMINER"],
    [data.documents.length, "DOCUMENTS DU DOSSIER"],
    [data.facts.length, "FAITS DU DOSSIER"],
  ];
  metrics.forEach(([value, label], i) => {
    const x = 70 + i * 375;
    box(x, 300, 350, 115, color("muted"));
    text(String(value), x + 22, 360, 44, ink, true);
    text(String(label), x + 22, 395, 18, muted);
  });
  text("GRAVITÉ", 70, 465, 21, muted, true);
  summary.severity.forEach(({ severity, count }, i) => {
    const x = 70 + i * 375;
    box(x, 490, 350, 58, color(`${severityToken[severity]}-surface`));
    text(
      `${SUMMARY_SEVERITY_LABELS[severity]}  ·  ${count}`,
      x + 20,
      529,
      26,
      color(severityToken[severity]),
      true,
    );
  });
  wrap(
    summary.statuses
      .map(({ status, count }) => `${SUMMARY_STATUS_LABELS[status]} : ${count}`)
      .join("   /   "),
    70,
    595,
    1460,
    23,
    2,
    muted,
  );
  text("ANOMALIES PAR PRIORITÉ DE REVUE", 70, 665, 24, ink, true);
  const start = page * SUMMARY_PAGE_SIZE;
  const pageIssues = summary.issues.slice(start, start + SUMMARY_PAGE_SIZE);
  pageIssues.forEach((issue, index) => {
    const y = 695 + index * 248;
    box(70, y, 1460, 1, border);
    box(70, y + 22, 5, 208, color(severityToken[issue.severity]));
    text(String(start + index + 1).padStart(2, "0"), 94, y + 54, 25, muted, true);
    wrap(issue.title, 150, y + 54, 1370, 29, 2, ink, true);
    text(
      `${SUMMARY_SEVERITY_LABELS[issue.severity]} · ${SUMMARY_STATUS_LABELS[issue.status]} · Score de revue ${Math.round(issue.confidence * 100)} %`,
      150,
      y + 130,
      21,
      color(severityToken[issue.severity]),
    );
    if (issue.difference)
      wrap(
        `Écart : ${issue.difference.absolute} / ${issue.difference.relative}`,
        150,
        y + 160,
        1360,
        22,
        1,
        ink,
        true,
      );
    else wrap(issue.description, 150, y + 160, 1360, 22, 1, muted);
    const sources = summary.sources(issue);
    sources.slice(0, 2).forEach((source, i) => {
      const x = 150 + i * 690;
      wrap(`${source.filename} · ${source.location}`, x, y + 190, 660, 18, 1, muted);
      wrap(source.value, x, y + 217, 660, 21, 1, ink, true);
    });
    if (!sources.length) text("Aucune preuve associée disponible", 150, y + 207, 21, muted);
    if (sources.length > 2)
      text(`+${sources.length - 2} source(s) dans la revue`, 1190, y + 160, 17, muted);
  });
  if (!pageIssues.length) {
    text("Aucune anomalie dans ce périmètre.", 70, 780, 34, ink, true);
    text(
      data.case.status === "READY"
        ? "Consultez les documents et leur couverture d’analyse."
        : "Le traitement du dossier n’est pas terminé.",
      70,
      835,
      25,
      muted,
    );
  }
  box(70, 1970, 1460, 1, border);
  text(
    `Anomalies ${summary.issues.length ? start + 1 : 0}–${Math.min(start + SUMMARY_PAGE_SIZE, summary.issues.length)} sur ${summary.issues.length} · Sources et intitulés abrégés`,
    70,
    2010,
    21,
    muted,
  );
  text(
    "Preuves complètes dans Veridex · Score de revue ≠ probabilité · Aucun calcul ni contenu inventé",
    70,
    2048,
    20,
    muted,
  );
  return canvas;
}
