"use client";
/**
 * Where the page views get their actions and links from (M11). The signed-in app
 * provides the real server actions (real-app-env.tsx); the public demo provides
 * in-memory ones. Views must never import a server action directly, or the demo
 * would call the real one (a unit test checks this).
 */
import { createContext, useContext } from "react";
import type * as applications from "@/app/(app)/applications/actions";
import type * as companies from "@/app/(app)/companies/actions";
import type * as importing from "@/app/(app)/import/actions";
import type * as results from "@/app/(app)/import/results-actions";
import type * as inbox from "@/app/(app)/inbox/actions";
import type * as leads from "@/app/(app)/leads/actions";
import type * as leadOutreach from "@/app/(app)/leads/outreach-actions";
import type * as pasteLink from "@/app/(app)/leads/paste-link-actions";
import type * as outreach from "@/app/(app)/outreach/actions";
import type * as runs from "@/app/(app)/runs/actions";
import type * as settings from "@/app/(app)/settings/actions";
import type * as data from "@/app/(app)/settings/data/actions";
import type * as today from "@/app/(app)/today/actions";

export type AppActions = {
  saveApplicationNotes: typeof applications.saveApplicationNotes;
  addJobBoard: typeof companies.addJobBoard;
  networkAtCompany: typeof companies.networkAtCompany;
  saveCompanyPrefs: typeof companies.saveCompanyPrefs;
  unwatchCompany: typeof companies.unwatchCompany;
  watchCompany: typeof companies.watchCompany;
  importCsv: typeof importing.importCsv;
  previewCsv: typeof importing.previewCsv;
  uploadResults: typeof results.uploadResults;
  deleteAlias: typeof inbox.deleteAlias;
  saveAlias: typeof inbox.saveAlias;
  setInboxDone: typeof inbox.setInboxDone;
  setLeadStatus: typeof leads.setLeadStatus;
  getOutreachState: typeof leadOutreach.getOutreachState;
  leadOutreachPrompt: typeof leadOutreach.leadOutreachPrompt;
  queueOutreach: typeof leadOutreach.queueOutreach;
  addJobLink: typeof pasteLink.addJobLink;
  cancelJobLink: typeof pasteLink.cancelJobLink;
  checkSourcesNow: typeof pasteLink.checkSourcesNow;
  listJobLinks: typeof pasteLink.listJobLinks;
  cancelQueueItem: typeof outreach.cancelQueueItem;
  confirmContact: typeof outreach.confirmContact;
  outreachQueuePrompt: typeof outreach.outreachQueuePrompt;
  queueCompanyResearch: typeof outreach.queueCompanyResearch;
  saveConnectionNote: typeof outreach.saveConnectionNote;
  saveOutreachNotes: typeof outreach.saveOutreachNotes;
  setOutreachStatus: typeof outreach.setOutreachStatus;
  startTestRun: typeof runs.startTestRun;
  copySearch: typeof settings.copySearch;
  createImportKey: typeof settings.createImportKey;
  deleteSearch: typeof settings.deleteSearch;
  newSearch: typeof settings.newSearch;
  restoreVersion: typeof settings.restoreVersion;
  revokeImportKey: typeof settings.revokeImportKey;
  saveProfile: typeof settings.saveProfile;
  saveSearch: typeof settings.saveSearch;
  setSearchEnabled: typeof settings.setSearchEnabled;
  deleteMyData: typeof data.deleteMyData;
  markAllRead: typeof today.markAllRead;
  markRead: typeof today.markRead;
  runDailyNow: typeof today.runDailyNow;
  setDigestEmail: typeof today.setDigestEmail;
};

export type AppEnv = { actions: AppActions; base: string; demo: boolean };

const Ctx = createContext<AppEnv | null>(null);

export function AppEnvProvider({ env, children }: { env: AppEnv; children: React.ReactNode }) {
  return <Ctx.Provider value={env}>{children}</Ctx.Provider>;
}

export function useActions(): AppActions {
  const env = useContext(Ctx);
  if (!env) throw new Error("No app environment: wrap the page in RealAppEnv or the demo shell.");
  return env.actions;
}

/** Puts the demo's "/demo" in front of in-app links; unchanged in the real app. */
export function useAppHref() {
  const base = useContext(Ctx)?.base ?? "";
  return (path: string) => base + path;
}

export const useIsDemo = () => useContext(Ctx)?.demo ?? false;
