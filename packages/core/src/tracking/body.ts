/**
 * Hard rule: the app never accepts email bodies. The user's AI sends a
 * one-line summary of at most 300 characters. This spots text that looks
 * like a pasted email instead, so the tool can refuse it with a clear reason.
 */

export const MAX_SUMMARY = 300;

/** Returns why the text looks like an email body, or null if it looks like a short summary. */
export function looksLikeEmailBody(text: string): string | null {
  const s = text ?? "";
  if (s.length > MAX_SUMMARY) return `it is ${s.length} characters (at most ${MAX_SUMMARY})`;
  const lines = s.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length > 3) return `it has ${lines.length} lines (send one line)`;
  if (/^\s*(from|to|cc|bcc|subject|sent|date|reply-to)\s*:/im.test(s)) return "it contains email headers (From:/Subject:)";
  if (/^\s*>/m.test(s)) return "it contains quoted reply lines (>)";
  if (/\bon .{3,80} wrote:/i.test(s)) return 'it contains a quoted reply ("On … wrote:")';
  if (/-{2,}\s*(original message|forwarded message)\s*-{2,}/i.test(s)) return "it contains a forwarded or original message";
  if (/^\s*(dear|hi|hello|hey)\b[^.\n]{0,40},\s*$/im.test(s)) return "it starts like a letter (a greeting line)";
  if (/^\s*(best|regards|best regards|thanks|thank you|sincerely|cheers),?\s*$/im.test(s)) return "it contains a sign-off line";
  if (/\bunsubscribe\b|\bview (this email )?in (your )?browser\b/i.test(s)) return "it contains email footer text";
  return null;
}
