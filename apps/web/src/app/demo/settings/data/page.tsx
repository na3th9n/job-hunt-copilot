import { DataScreen } from "../../_lib/screens";

// The demo is all browser data; skip Next's instant-navigation check (dev only).
export const instant = false;

export const metadata = { title: "Your data (demo) · Job Hunt Copilot" };

export default function Page() {
  return <DataScreen />;
}
