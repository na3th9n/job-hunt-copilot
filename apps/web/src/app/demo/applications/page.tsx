import { ApplicationsScreen } from "../_lib/screens";

// The demo is all browser data; skip Next's instant-navigation check (dev only).
export const instant = false;

export const metadata = { title: "Applications (demo) · Job Hunt Copilot" };
// The demo draws its pages in the browser only, so skip Next.js\'s dev-only instant-navigation check.
export const instant = false;

export default function Page() {
  return <ApplicationsScreen />;
}
