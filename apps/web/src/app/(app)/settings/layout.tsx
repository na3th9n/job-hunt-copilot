import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "./tabs";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <SettingsTabs />
      {children}
    </div>
  );
}
