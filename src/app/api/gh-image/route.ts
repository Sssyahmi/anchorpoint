import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { isValidRepoName } from "@/lib/gh";
import { SAFE_BINARY_HEADERS } from "@/lib/image-safety";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const CACHE_DIR = path.join(process.cwd(), "data", "image-cache");
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 3;

// Short-lived in-memory cache of signed URLs per issue to avoid repeated GraphQL calls
// when an issue contains multiple screenshots.
const signedMapCache = new Map<
  string,
  { expiresAt: number; urls: string[] }
>();

const ALLOWED_IMAGE_HOSTS = new Set([
  "github.com",
  "user-images.githubusercontent.com",
  "private-user-images.githubusercontent.com",
  "raw.githubusercontent.com",
  "avatars.githubusercontent.com",
  "camo.githubusercontent.com",
]);

const ALLOWED_RASTER_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

function isAllowedGithubImageUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && ALLOWED_IMAGE_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

function isAllowedUpstreamImageUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (ALLOWED_IMAGE_HOSTS.has(h)) return true;
    if (h.endsWith(".githubusercontent.com")) return true;
    // GitHub's signed S3/CDN buckets for issue/release image attachments
    if (/^github-production-[a-z0-9-]+\.s3\.amazonaws\.com$/.test(h)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function normalizeAllowedContentType(raw: string | null): string | null {
  if (!raw) return null;
  const mime = raw.split(";")[0]?.trim().toLowerCase() ?? "";
  return ALLOWED_RASTER_CONTENT_TYPES.has(mime) ? mime : null;
}

async function fetchImageSafely(initialUrl: string): Promise<Response> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowedUpstreamImageUrl(currentUrl)) {
      throw new Error("Blocked redirect to disallowed image host.");
    }
    const res = await fetch(currentUrl, {
      redirect: "manual",
      headers: {
        "User-Agent": "anchorpoint-local",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) {
        throw new Error("Upstream redirect missing Location header.");
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects while fetching image.");
}

async function readResponseWithLimit(
  res: Response,
  maxBytes: number
): Promise<Buffer> {
  const lenHeader = Number(res.headers.get("content-length") ?? "0");
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    throw new Error("Image exceeds maximum allowed size.");
  }
  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error("Image exceeds maximum allowed size.");
    }
    return Buffer.from(ab);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Image exceeds maximum allowed size.");
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks, total);
}

function extractAssetToken(rawUrl: string): string | null {
  // Matches UUIDs like d3f6e257-6709-45e6-9c6d-da5608a1a334 or filename segments
  const uuidMatch = rawUrl.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
  );
  if (uuidMatch) return uuidMatch[0].toLowerCase();
  try {
    const u = new URL(rawUrl);
    const last = u.pathname.split("/").filter(Boolean).pop();
    return last ? last.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function fetchIssueSignedImageUrls(
  repo: string,
  number: number
): Promise<string[]> {
  const cacheKey = `${repo}#${number}`;
  const cached = signedMapCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.urls;
  }

  const [owner, name] = repo.split("/");
  const query = `query($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      issue(number: $number) {
        bodyHTML
        comments(first: 100) {
          nodes {
            bodyHTML
          }
        }
      }
    }
  }`;

  const { stdout } = await execFileAsync(
    "gh",
    [
      "api",
      "graphql",
      "-f",
      `query=${query}`,
      "-F",
      `owner=${owner}`,
      "-F",
      `name=${name}`,
      "-F",
      `number=${number}`,
    ],
    { timeout: 20_000, maxBuffer: 25 * 1024 * 1024, windowsHide: true }
  );

  const parsed = JSON.parse(stdout) as {
    data?: {
      repository?: {
        issue?: {
          bodyHTML?: string;
          comments?: { nodes?: Array<{ bodyHTML?: string }> };
        };
      };
    };
  };

  const htmlBlobs: string[] = [];
  const issueNode = parsed.data?.repository?.issue;
  if (issueNode?.bodyHTML) htmlBlobs.push(issueNode.bodyHTML);
  for (const c of issueNode?.comments?.nodes ?? []) {
    if (c.bodyHTML) htmlBlobs.push(c.bodyHTML);
  }

  const urls: string[] = [];
  const imgSrcRegex = /<img[^>]+src="([^"]+)"/gi;
  for (const html of htmlBlobs) {
    let m: RegExpExecArray | null;
    while ((m = imgSrcRegex.exec(html)) !== null) {
      const decoded = m[1].replace(/&amp;/g, "&");
      urls.push(decoded);
    }
  }

  signedMapCache.set(cacheKey, {
    expiresAt: Date.now() + 180_000,
    urls,
  });

  return urls;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawUrl = (searchParams.get("url") ?? "").trim();
    const repo = (searchParams.get("repo") ?? "").trim();
    const number = Number(searchParams.get("number") ?? "0");

    if (!rawUrl || !isAllowedGithubImageUrl(rawUrl)) {
      return NextResponse.json({ error: "Invalid image URL." }, { status: 400 });
    }

    // 1. Serve from local disk cache if already downloaded
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const hash = crypto.createHash("sha256").update(rawUrl).digest("hex");
    const binPath = path.join(CACHE_DIR, `${hash}.bin`);
    const metaPath = path.join(CACHE_DIR, `${hash}.json`);

    if (fs.existsSync(binPath) && fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
        contentType: string;
      };
      const safeType = normalizeAllowedContentType(meta.contentType);
      if (!safeType) {
        return NextResponse.json(
          { error: "Cached image has unsupported content type." },
          { status: 415 }
        );
      }
      const bytes = fs.readFileSync(binPath);
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          "Content-Type": safeType,
          "Cache-Control": "public, max-age=86400",
          ...SAFE_BINARY_HEADERS,
        },
      });
    }

    // 2. Resolve signed URL via gh GraphQL bodyHTML for private repo attachments
    let downloadUrl = rawUrl;
    if (isValidRepoName(repo) && Number.isInteger(number) && number > 0) {
      const token = extractAssetToken(rawUrl);
      if (token) {
        try {
          const signedUrls = await fetchIssueSignedImageUrls(repo, number);
          const matched = signedUrls.find(
            (u) =>
              u.toLowerCase().includes(token) && isAllowedUpstreamImageUrl(u)
          );
          if (matched) {
            downloadUrl = matched;
          }
        } catch {
          // fall through to direct fetch attempt
        }
      }
    }

    // 3. Fetch image bytes (server-side, redirect-checked, raster-only, size-capped)
    const upstream = await fetchImageSafely(downloadUrl);

    const safeContentType = normalizeAllowedContentType(
      upstream.headers.get("content-type")
    );
    if (!upstream.ok || !safeContentType) {
      return NextResponse.json(
        {
          error: `Could not retrieve raster image (HTTP ${upstream.status}).`,
        },
        { status: 502 }
      );
    }

    const buf = await readResponseWithLimit(upstream, MAX_IMAGE_BYTES);

    // Save in local disk cache
    if (buf.byteLength > 0 && buf.byteLength <= MAX_IMAGE_BYTES) {
      fs.writeFileSync(binPath, buf);
      fs.writeFileSync(
        metaPath,
        JSON.stringify({ contentType: safeContentType })
      );
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": safeContentType,
        "Cache-Control": "public, max-age=86400",
        ...SAFE_BINARY_HEADERS,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Image proxy failed" },
      { status: 500 }
    );
  }
}
