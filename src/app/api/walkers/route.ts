import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { detectRasterImageMime, SAFE_BINARY_HEADERS } from "@/lib/image-safety";
import { BUILTIN_WALKERS } from "@/lib/walkers";

export const dynamic = "force-dynamic";

const CUSTOM_WALKERS_DIR = path.join(process.cwd(), "data", "custom-walkers");
const LOCAL_PUBLIC_WALKERS_DIR = path.join(process.cwd(), "public", "walkers");
const BUILTIN_WALK_URLS = new Set(BUILTIN_WALKERS.map((w) => w.walkUrl));

function prettifyLabel(raw: string): string {
  return raw
    .replace(/^[a-f0-9]{8}-/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const MIME_BY_EXT: Record<string, string> = {
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".png": "image/png",
};

const EXT_BY_MIME: Record<string, string> = {
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/png": ".png",
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const file = (searchParams.get("file") ?? "").trim();

  if (!file) {
    fs.mkdirSync(CUSTOM_WALKERS_DIR, { recursive: true });
    const uploaded = fs
      .readdirSync(CUSTOM_WALKERS_DIR)
      .filter((f) => Boolean(MIME_BY_EXT[path.extname(f).toLowerCase()]))
      .map((f) => ({
        id: `custom:${f}`,
        label: prettifyLabel(f),
        walkUrl: `/api/walkers?file=${encodeURIComponent(f)}`,
        idleUrl: null,
        tag: "upload" as const,
      }));

    // Also discover any extra local `*-walk.gif` sprites dropped in public/walkers/
    const localDropIns: Array<{
      id: string;
      label: string;
      walkUrl: string;
      idleUrl: string | null;
      tag: "local";
    }> = [];
    if (fs.existsSync(LOCAL_PUBLIC_WALKERS_DIR)) {
      const publicFiles = new Set(fs.readdirSync(LOCAL_PUBLIC_WALKERS_DIR));
      for (const name of Array.from(publicFiles).sort((a, b) =>
        a.localeCompare(b)
      )) {
        if (!name.endsWith("-walk.gif")) continue;
        const walkUrl = `/walkers/${encodeURIComponent(name)}`;
        if (BUILTIN_WALK_URLS.has(walkUrl)) continue;
        const base = name.slice(0, -"-walk.gif".length);
        const idleFile = `${base}-idle.gif`;
        localDropIns.push({
          id: `local:${base}`,
          label: prettifyLabel(base),
          walkUrl,
          idleUrl: publicFiles.has(idleFile)
            ? `/walkers/${encodeURIComponent(idleFile)}`
            : null,
          tag: "local",
        });
      }
    }

    return NextResponse.json({ custom: [...uploaded, ...localDropIns] });
  }

  const safeName = path.basename(file);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MIME_BY_EXT[ext];
  if (!contentType) {
    return NextResponse.json(
      { error: "Unsupported file type." },
      { status: 400 }
    );
  }

  const fullPath = path.join(CUSTOM_WALKERS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Walker GIF not found." }, { status: 404 });
  }

  const bytes = fs.readFileSync(fullPath);
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
      ...SAFE_BINARY_HEADERS,
    },
  });
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No GIF file provided." },
        { status: 400 }
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File is too large (max 10 MB)." },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectRasterImageMime(buf);
    const ext = detectedMime ? EXT_BY_MIME[detectedMime] : undefined;
    if (!detectedMime || !ext) {
      return NextResponse.json(
        { error: "File must be a valid GIF, WebP, or PNG image." },
        { status: 400 }
      );
    }

    fs.mkdirSync(CUSTOM_WALKERS_DIR, { recursive: true });
    const cleanBase =
      path
        .basename(file.name, path.extname(file.name))
        .replace(/[^A-Za-z0-9_-]+/g, "-")
        .slice(0, 32) || "walker";
    const idPrefix = crypto.randomBytes(4).toString("hex");
    const savedName = `${idPrefix}-${cleanBase}${ext}`;
    fs.writeFileSync(path.join(CUSTOM_WALKERS_DIR, savedName), buf);

    return NextResponse.json({
      preset: {
        id: `custom:${savedName}`,
        label: cleanBase,
        walkUrl: `/api/walkers?file=${encodeURIComponent(savedName)}`,
        idleUrl: null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
