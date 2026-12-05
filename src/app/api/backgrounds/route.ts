import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { detectRasterImageMime, SAFE_BINARY_HEADERS } from "@/lib/image-safety";

export const dynamic = "force-dynamic";

const CUSTOM_BG_DIR = path.join(process.cwd(), "data", "custom-backgrounds");
const LOCAL_PUBLIC_BG_DIR = path.join(process.cwd(), "public", "backgrounds");

function prettifyLabel(filename: string): string {
  return filename
    .replace(/^[a-f0-9]{8}-/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const MIME_BY_EXT: Record<string, string> = {
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

const EXT_BY_MIME: Record<string, string> = {
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/png": ".png",
  "image/jpeg": ".jpg",
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const file = (searchParams.get("file") ?? "").trim();

  if (!file) {
    fs.mkdirSync(CUSTOM_BG_DIR, { recursive: true });
    const uploaded = fs
      .readdirSync(CUSTOM_BG_DIR)
      .filter((f) => Boolean(MIME_BY_EXT[path.extname(f).toLowerCase()]))
      .map((f) => ({
        id: `custom:${f}`,
        label: prettifyLabel(f),
        url: `/api/backgrounds?file=${encodeURIComponent(f)}`,
      }));

    const localDropIns = fs.existsSync(LOCAL_PUBLIC_BG_DIR)
      ? fs
          .readdirSync(LOCAL_PUBLIC_BG_DIR)
          .filter((f) => Boolean(MIME_BY_EXT[path.extname(f).toLowerCase()]))
          .sort((a, b) => a.localeCompare(b))
          .map((f) => ({
            id: `local:${f}`,
            label: prettifyLabel(f),
            url: `/backgrounds/${encodeURIComponent(f)}`,
          }))
      : [];

    return NextResponse.json({ custom: [...uploaded, ...localDropIns] });
  }

  // Prevent path traversal
  const safeName = path.basename(file);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MIME_BY_EXT[ext];
  if (!contentType) {
    return NextResponse.json({ error: "Unsupported file type." }, { status: 400 });
  }

  const fullPath = path.join(CUSTOM_BG_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Background not found." }, { status: 404 });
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
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }

    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File is too large (max 15 MB)." },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectRasterImageMime(buf);
    const ext = detectedMime ? EXT_BY_MIME[detectedMime] : undefined;
    if (!detectedMime || !ext) {
      return NextResponse.json(
        { error: "File must be a valid GIF, WebP, PNG, or JPG image." },
        { status: 400 }
      );
    }

    fs.mkdirSync(CUSTOM_BG_DIR, { recursive: true });
    const cleanBase = path
      .basename(file.name, path.extname(file.name))
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .slice(0, 32) || "custom";
    const idPrefix = crypto.randomBytes(4).toString("hex");
    const savedName = `${idPrefix}-${cleanBase}${ext}`;
    fs.writeFileSync(path.join(CUSTOM_BG_DIR, savedName), buf);

    return NextResponse.json({
      preset: {
        id: `custom:${savedName}`,
        label: cleanBase,
        url: `/api/backgrounds?file=${encodeURIComponent(savedName)}`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
