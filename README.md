# AnchorPoint

A local-first GitHub issue tracker built with Next.js, TypeScript, Tailwind CSS, and Node 24's built-in `node:sqlite`, powered directly by your local GitHub CLI (`gh`).

Keep your personal workflow (statuses, priorities, pins, private notes, and drag-and-drop Kanban) completely local in SQLite, while syncing and updating GitHub issues only when you choose to.

## Preview

### List View (Status Groups, Monorepo Modules & Linked PR Badges)

![AnchorPoint List View](docs/preview-list.png)

### Kanban Board View

![AnchorPoint Kanban Board](docs/preview-board.png)

## Features

- **Zero-token auth via `gh` CLI:** Reuses your existing `gh auth login` keyring session — no PATs or `.env` secrets to manage.
- **Local-first SQLite cache (`data/tracker.db`):** Fast filtering, instant search, and offline browsing of cached issues, comments, and images.
- **Private local workflow layer (never pushed to GitHub):**
  - Custom local statuses (`Backlog`, `Todo`, `In Progress`, `In Review`, `Done`, `Canceled`)
  - Local priority levels (`Urgent`, `High`, `Medium`, `Low`, `None`)
  - Pinned / starred issues and private markdown notes per issue
- **Multiple views:**
  - **List view** (groupable by status or repo/sub-group)
  - **Kanban board** with drag-and-drop status columns (`@dnd-kit`)
  - **Activity timeline** across comments (filterable by commenter or "Latest by others")
  - **Draggable sidebar** for reordering views, tracked repos, and monorepo sub-groups
- **Linked Pull Requests:** Automatically detects PRs linked to each issue (via `Closes #N` or cross-references) using batched GitHub GraphQL queries and displays color-coded Open / Draft / Merged / Closed badges in the list, board, and detail drawer.
- **Explicit GitHub actions:** Sync repos, create issues, edit title/body/labels, post comments, and close/reopen issues on GitHub only when you click the button.
- **Optional monorepo sub-groups:** Split a large monorepo into color-coded modules in the sidebar and filters using an optional local `data/repo-groups.json` file.
- **Customizable workspace:** GitHub Dimmed & Light themes, command palette (`Ctrl+K`), custom local pixel backgrounds, and 6 original pixel-art walking companions along the bottom bar.

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **UI:** Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide icons
- **Interactions:** `@dnd-kit/core` + `@dnd-kit/sortable`, `cmdk`, `react-markdown` + `remark-gfm`
- **Storage:** Node 24 built-in `node:sqlite` (zero native C++ build dependencies)
- **GitHub integration:** Local GitHub CLI (`gh`)

## Prerequisites

- **Node.js 24+** (uses built-in `node:sqlite`)
- **GitHub CLI (`gh`)** installed and authenticated:

```bash
gh auth login
gh auth status
```

## Getting Started

```bash
git clone https://github.com/Sssyahmi/anchorpoint.git
cd anchorpoint
npm install
npm run dev
```

Open `http://localhost:3456`, click **+ Add** in the sidebar to track any repository you have access to (`owner/repo`), and hit **Sync GitHub**.

For a production build:

```bash
npm run build
npm run start
```

## Optional: Monorepo Sub-Groups

If you track a monorepo with multiple teams or modules, copy `repo-groups.example.json` to `data/repo-groups.json` (gitignored) and map your labels or title prefixes to colored sub-groups:

```bash
cp repo-groups.example.json data/repo-groups.json
```

Reload the app and AnchorPoint will automatically render collapsible, draggable sub-groups under that repository in the sidebar and filters.

## Optional: Custom Backgrounds & Walkers

AnchorPoint ships with 6 original pixel-art walking companions. You can also:
- Click **Scene** in the sidebar footer to upload your own background or walker GIFs/images (stored locally under `data/`).
- Or drop GIF/PNG/WebP/JPG files directly into `public/backgrounds/` (gitignored) — they are picked up automatically.

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+K` / `Cmd+K` | Open command palette |
| `C` | Create a new GitHub issue |
| `R` | Sync tracked repositories with GitHub |
| `1` | Switch to List view |
| `2` | Switch to Kanban Board view |
| `Esc` | Close open drawer or modal |

## Security

Because AnchorPoint runs locally using your authenticated `gh` CLI session, it is hardened against common localhost attack vectors:

- **Loopback-only binding:** Both `npm run dev` and `npm run start` bind exclusively to `127.0.0.1:3456` (not exposed to LAN/Wi-Fi).
- **CSRF & DNS-rebinding guard (`src/proxy.ts`):** All `/api/*` routes reject non-loopback `Host` headers and block cross-origin / cross-site mutating requests.
- **No shell interpolation & parameterized SQL:** `gh` CLI calls use `execFile` with explicit `--flag=value` arguments (preventing shell and flag injection), and all SQLite queries use bound parameters.
- **Hardened media & markdown handling:** The GitHub image proxy enforces an HTTPS host allowlist, redirect validation, a 15 MB stream cap, and raster-only MIME types (blocking inline SVG XSS). Uploaded scenes/walkers are validated by magic bytes and served with `nosniff` + sandbox CSP headers, and markdown renders without raw HTML.

## Inspiration

UI and sync workflow inspired by [`ln-dev7/circle`](https://github.com/ln-dev7/circle) and [`usekaneo/kaneo`](https://github.com/usekaneo/kaneo).

## License

MIT
