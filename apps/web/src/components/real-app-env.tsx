"use client";
/** The signed-in app: the real server actions and unprefixed links. */
import { saveApplicationNotes } from "@/app/(app)/applications/actions";
import { addJobBoard, networkAtCompany, saveCompanyPrefs, unwatchCompany, watchCompany } from "@/app/(app)/companies/actions";
import { importCsv, previewCsv } from "@/app/(app)/import/actions";
import { uploadResults } from "@/app/(app)/import/results-actions";
import { deleteAlias, saveAlias, setInboxDone } from "@/app/(app)/inbox/actions";
import { setLeadStatus } from "@/app/(app)/leads/actions";
import { getOutreachState, leadOutreachPrompt, queueOutreach } from "@/app/(app)/leads/outreach-actions";
import { addJobLink, cancelJobLink, checkSourcesNow, listJobLinks } from "@/app/(app)/leads/paste-link-actions";
import { cancelQueueItem, confirmContact, outreachQueuePrompt, queueCompanyResearch, saveConnectionNote, saveOutreachNotes, setOutreachStatus } from "@/app/(app)/outreach/actions";
import { startTestRun } from "@/app/(app)/runs/actions";
import { copySearch, createImportKey, deleteSearch, newSearch, restoreVersion, revokeImportKey, saveProfile, saveSearch, setSearchEnabled } from "@/app/(app)/settings/actions";
import { deleteMyData } from "@/app/(app)/settings/data/actions";
import { markAllRead, markRead, runDailyNow, setDigestEmail } from "@/app/(app)/today/actions";
import { AppEnvProvider, type AppEnv } from "./app-env";

const env: AppEnv = {
  base: "",
  demo: false,
  actions: {
    saveApplicationNotes,
    addJobBoard,
    networkAtCompany,
    saveCompanyPrefs,
    unwatchCompany,
    watchCompany,
    importCsv,
    previewCsv,
    uploadResults,
    deleteAlias,
    saveAlias,
    setInboxDone,
    setLeadStatus,
    getOutreachState,
    leadOutreachPrompt,
    queueOutreach,
    addJobLink,
    cancelJobLink,
    checkSourcesNow,
    listJobLinks,
    cancelQueueItem,
    confirmContact,
    outreachQueuePrompt,
    queueCompanyResearch,
    saveConnectionNote,
    saveOutreachNotes,
    setOutreachStatus,
    startTestRun,
    copySearch,
    createImportKey,
    deleteSearch,
    newSearch,
    restoreVersion,
    revokeImportKey,
    saveProfile,
    saveSearch,
    setSearchEnabled,
    deleteMyData,
    markAllRead,
    markRead,
    runDailyNow,
    setDigestEmail,
  },
};

export function RealAppEnv({ children }: { children: React.ReactNode }) {
  return <AppEnvProvider env={env}>{children}</AppEnvProvider>;
}
