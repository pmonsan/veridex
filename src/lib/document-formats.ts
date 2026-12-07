import type { FileType } from "./types";

export const DOCUMENT_ACCEPT = ".pdf,.xlsx,.xls,.csv,.docx,.doc,.ppt,.pptx";
export const MAX_DOCUMENT_BYTES = 1024 ** 3;
export function isSupportedDocument(name: string) {
  return /\.(pdf|xlsx|xls|csv|docx|doc|ppt|pptx)$/i.test(name);
}
export function fileTypeOf(name: string): FileType {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "xlsx" || ext === "xls" || ext === "csv") return "xlsx";
  if (ext === "docx" || ext === "doc") return "docx";
  if (ext === "ppt" || ext === "pptx") return "pptx";
  return "pdf";
}
export function documentPageUnit(type: FileType) {
  return type === "xlsx" ? "sheets" : type === "pptx" ? "slides" : "pages";
}
