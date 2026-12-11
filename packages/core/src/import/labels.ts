/** Browser-safe bits of the importer (no CSV parser or database code). */
export type ImportKind = "applications" | "leads" | "outreach";

export const IMPORT_KIND_LABELS: Record<ImportKind, string> = {
  applications: "Jobs → Applications",
  leads: "Job leads → Leads",
  outreach: "Outreach → Contacts + Outreach",
};
