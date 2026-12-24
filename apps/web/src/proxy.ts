import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /api/mcp, /api/import and /api/cron check an import key or the cron secret themselves.
const PUBLIC_PATHS = ["/login", "/auth/", "/api/mcp", "/api/import", "/api/cron/"];

/**
 * Runs before every page: refreshes the Supabase session cookie and sends
 * signed-out visitors to /login. This is only an optimistic check; the real
 * access control is RLS plus the allow-list check in the app layout.
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // The public demo (M11) is exactly /demo and what's under it. It never talks to
  // Supabase, and only reads pages: a server action is a POST to the page's address,
  // so none can run from a demo page, even for someone who is signed in.
  if (path === "/demo" || path.startsWith("/demo/")) {
    if (request.method === "GET" || request.method === "HEAD") return NextResponse.next({ request });
    return new NextResponse("The demo is read-only.", { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(p));

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // The second entry: under /demo, image-like paths are checked too.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)", "/demo/:path*"],
};
