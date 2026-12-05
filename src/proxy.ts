import { NextResponse, type NextRequest } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function isLoopbackHost(hostHeader: string): boolean {
  const host = hostHeader.trim().toLowerCase();
  return (
    /^localhost(:\d+)?$/.test(host) ||
    /^127\.0\.0\.1(:\d+)?$/.test(host) ||
    /^\[::1\](:\d+)?$/.test(host)
  );
}

/**
 * Protects local API routes against DNS rebinding and cross-site request
 * forgery (CSRF) from untrusted browser tabs, since AnchorPoint wraps the
 * user's authenticated `gh` CLI session.
 */
export function proxy(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  if (!isLoopbackHost(host)) {
    return NextResponse.json(
      { error: "Forbidden: non-loopback Host header." },
      { status: 403 }
    );
  }

  if (MUTATING_METHODS.has(req.method)) {
    const secFetchSite = (req.headers.get("sec-fetch-site") ?? "").toLowerCase();
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
      return NextResponse.json(
        { error: "Forbidden: cross-site request blocked." },
        { status: 403 }
      );
    }

    const origin = req.headers.get("origin");
    if (origin) {
      try {
        const originUrl = new URL(origin);
        if (
          (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") ||
          originUrl.host.toLowerCase() !== host.trim().toLowerCase()
        ) {
          return NextResponse.json(
            { error: "Forbidden: cross-origin request blocked." },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { error: "Forbidden: invalid Origin header." },
          { status: 403 }
        );
      }
    } else {
      const referer = req.headers.get("referer");
      if (referer) {
        try {
          const refUrl = new URL(referer);
          if (refUrl.host.toLowerCase() !== host.trim().toLowerCase()) {
            return NextResponse.json(
              { error: "Forbidden: cross-origin referer blocked." },
              { status: 403 }
            );
          }
        } catch {
          return NextResponse.json(
            { error: "Forbidden: invalid Referer header." },
            { status: 403 }
          );
        }
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
