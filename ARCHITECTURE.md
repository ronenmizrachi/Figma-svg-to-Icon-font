# Figma → Icon Font — Architecture Blueprint (v2)

> Goal: click one button in Figma; updated `.woff2` / `.ttf` / `.css` appear, perfectly
> formatted, in the local project folder. No terminal, no code, ever. Self-sustaining
> background service. Defensively coded against unicode shifts. Uniform `0 0 24 24` viewBox.
>
> Status: **design sketch only — no implementation yet.**

## Locked decisions (this revision)

1. **Port** — default `6543`, configurable via `.env` (server) + a UI settings field (plugin).
2. **Glyphs** — never dropped, unicodes never change. Update existing or add new, only.
3. **viewBox** — strict `0 0 24 24`. Mismatch = hard reject (fail the build, write nothing).
4. **Source = current selection**, and the **server is the repository**: it stores every raw
   SVG locally; each build is an **upsert** of the selected icons, then a recompile of the
   *full* font from the whole store.
5. **Plugin pre-flight** — abort with an alert if any selected layer is unnamed or if the
   selection contains duplicate names.

---

## 1. High-level flow (selection upsert → full recompile)

```
┌──────────────────────────┐     POST /build (selection)   ┌──────────────────────────────┐
│  FIGMA PLUGIN            │  { icons:[{name,svg}] }       │  LOCAL NODE SERVICE          │
│                          │ ───────────────────────────►  │  (localhost:6543, launchd)   │
│  code.js  (sandbox)      │                               │                              │
│   • read SELECTION       │                               │  1 validate+sanitize         │
│   • PRE-FLIGHT: names     │ ◄───────────────────────────  │  2 UPSERT into state/svg/    │
│     (empty? duplicate?)   │   { version, added, updated,  │  3 assign codepoints (new    │
│   • exportAsync(SVG)      │     warnings, css }           │     slugs only)              │
│  ui.js  (UI thread)       │                               │  4 COMPILE FULL FONT from    │
│   • port from settings    │                               │     ALL svgs in the store    │
│   • fetch() POST          │                               │  5 hash-version + atomic     │
└──────────────────────────┘                               │     write to theme           │
                                                            └───────────────┬──────────────┘
                                  state/svg/  = the repository               │ atomic write
                                  (source of truth for shapes)               ▼
                                                            ┌──────────────────────────────┐
                                                            │  WORDPRESS THEME FOLDER      │
                                                            │   icons.css (?v=<hash>)      │
                                                            │   icons.woff2 / icons.ttf    │
                                                            └──────────────────────────────┘
```

Key consequence of "selection + server-as-repository": the plugin never needs to send the
whole library. It sends only what you selected. The server overwrites those specific files
in `state/svg/`, leaves everything else untouched, and **always recompiles from the entire
store** so the font stays complete. There is no "retire missing" step — absence from a
payload means "not touched," never "remove."

---

## 2. Directory layout

```
figma-iconfont/
├── plugin/                       # The Figma plugin
│   ├── manifest.json             # static networkAccess allowlist (see §3 — the .env caveat)
│   ├── code.js                   # SANDBOX: selection + PRE-FLIGHT name checks + exportAsync
│   ├── ui.html                   # UI shell: status dot, Build button, Settings (port)
│   └── ui.js                     # UI logic: read port, POST, render report
│
├── server/                       # The local Node service (the brain + the repository)
│   ├── index.js                  # Express bootstrap, dotenv, CORS, single-flight lock
│   ├── .env                      # PORT, OUTPUT_DIR, PUA_START, STRICT_VIEWBOX, FAIL_FAST
│   ├── .env.example              # committed template
│   ├── routes/
│   │   ├── health.js             # GET  /health → {ok, version, iconCount}
│   │   └── build.js              # POST /build  → upsert + recompile, return report
│   ├── lib/
│   │   ├── pipeline.js           # orchestrates the steps in §5
│   │   ├── sanitize.js           # SVGO + slug + STRICT viewBox (hard reject)  §6
│   │   ├── repository.js         # upsert into / read all from state/svg/      §4
│   │   ├── codepoints.js         # assign-only-new, never reassign            §7
│   │   ├── compile.js            # fantasticon over the FULL store            §8
│   │   ├── version.js            # content-hash cache-bust                    §9
│   │   └── writer.js             # atomic temp-write + rename to theme
│   └── state/                    # ◄ THE REPOSITORY. Versioned in git. Backed up.
│       ├── svg/                   #   every raw exported SVG, one file per slug
│       │   ├── arrow-left.svg
│       │   ├── arrow-right.svg
│       │   └── …
│       ├── codepoints.json        #   slug → permanent codepoint
│       └── codepoints.json.bak    #   last-good copy, written before every build
│
├── service/
│   ├── com.ronen.iconfont.plist  # launchd LaunchAgent → RunAtLoad + KeepAlive
│   └── INSTALL.md                # one-time `launchctl load`
│
└── README.md
```

`state/` is the entire project's memory: the SVG shapes **and** their codepoints. Both are
versioned in git and `.bak`'d before each build. Lose `state/` and you lose backward
compatibility — so it is treated as source, never as a build artifact.

---

## 3. Plugin manifest + the `.env` port caveat (important)

```jsonc
// plugin/manifest.json
{
  "name": "Icon Font Builder",
  "id": "<assigned-by-figma>",
  "api": "1.0.0",
  "main": "code.js",
  "ui": "ui.html",
  "editorType": ["figma"],
  "networkAccess": {
    "allowedDomains": ["http://localhost:6543"],
    "reasoning": "Sends exported SVGs to the local icon-font compiler."
  }
}
```

**The caveat you should know now, not later:** `manifest.json` is static and is read by Figma
at load time. A plugin **cannot** read your server's `.env`, so the port lives in *two*
coordinated places:

- **Server side** — `.env` `PORT=6543` is the single source of truth for the service. Change
  it freely; the launchd service picks it up on restart.
- **Plugin side** — the POST target port is a field in the plugin's **Settings panel**,
  persisted with `figma.clientStorage`. It must match `.env`. The manifest's `allowedDomains`
  must also include that origin.

To make port changes painless despite the static manifest, allowlist a **wildcard port**:

```jsonc
"allowedDomains": ["http://localhost:*"]   // Figma permits a port wildcard for localhost
```

With the wildcard in place, changing ports is a one-field edit in the plugin Settings panel
(to match `.env`) — no manifest re-publish required. If you prefer to pin an exact port for
security, you instead re-list it in the manifest on each change. **Recommendation:** wildcard
localhost in dev, so `.env` stays the only number you ever touch.

### Plugin message + pre-flight flow

```
code.js (sandbox)                              ui.js (UI thread)
─────────────────                              ─────────────────
on "build":
  sel = figma.currentPage.selection
  ── PRE-FLIGHT ───────────────────────
  unnamed   = sel where name is empty / default
  dupes     = names appearing more than once
  if unnamed or dupes:
     figma.notify("Fix names first", {error:true})
     postMessage({error, unnamed, dupes})  ───► render the offending list, ABORT (no POST)
     return
  ── EXPORT ───────────────────────────
  for node in sel:
     svg = decode(node.exportAsync({format:'SVG'}))
     push {name: node.name, svg}
  postMessage({icons})                    ───► port = settings.port
                                               fetch POST http://localhost:{port}/build
                                               render report (added/updated/warnings)
  figma.notify(report.summary)            ◄───  postMessage back
```

Pre-flight rules (§ the plugin alert requirement):
- **Unnamed** — empty name, or an un-renamed Figma default (`Vector`, `Frame 123`,
  `Group 4`, `Rectangle`). These produce garbage slugs, so they hard-block the build.
- **Duplicate names in the selection** — two icons would map to one slug and silently
  overwrite each other in the store. Hard-block, list both, let you rename.

Both checks run in the sandbox (it has the node names) and abort *before* any export or
network call.

---

## 4. The repository (`lib/repository.js`)

`state/svg/` is a flat directory of cleaned SVGs, one per slug. Two operations:

- **upsert(slug, svg)** — write `state/svg/<slug>.svg`, creating or overwriting. This is how
  "update an existing icon" and "add a new icon" are the *same* operation: same slug → file
  overwritten (codepoint unchanged); new slug → new file (codepoint assigned).
- **readAll()** — returns every `*.svg` in the store; this is what the compiler consumes, so
  the font is always the complete set regardless of how small the payload was.

Because nothing is ever deleted here through the plugin, glyphs are never dropped — exactly
your requirement. (Manual removal would mean deleting a file in `state/svg/` *and* leaving its
codepoint reserved in `codepoints.json` so the unicode is never recycled.)

---

## 5. Build pipeline (`lib/pipeline.js`) — POST /build

```
1. LOCK              single-flight; concurrent /build is queued/rejected
2. BACKUP            codepoints.json → codepoints.json.bak
3. VALIDATE+SANITIZE per payload icon: slug + SVGO + STRICT viewBox          §6
                     ── if FAIL_FAST and any icon invalid → ABORT, write nothing, report errors
4. UPSERT            write each valid SVG into state/svg/                     §4
5. CODEPOINTS        new slugs → nextFree++ ; existing → unchanged           §7
6. COMPILE           fantasticon over repository.readAll(), full codepoints   §8
7. VERSION           hash = sha256(woff2).slice(0,8)                          §9
8. WRITE (atomic)    temp → rename: icons.woff2 / .ttf / .css to OUTPUT_DIR
9. PERSIST + UNLOCK   write codepoints.json, release lock, return report
```

Step 3 is **fail-fast** by default (your "hard reject / throw an error"): if even one selected
icon isn't `0 0 24 24`, the whole build aborts and **nothing is written** — you fix the source
and re-select. (A `FAIL_FAST=false` mode would instead skip only the bad icon; off by default.)

---

## 6. Sanitize + strict viewBox (`lib/sanitize.js`)

**Name → slug:** lowercase, trim, `/`→`-`, strip non `[a-z0-9-]`, collapse dashes. (Duplicate
slugs are already blocked at plugin pre-flight; a server-side re-check is the backstop.)

**SVGO (strict cleanup of Figma junk):** `convertTransform` + `convertPathData` +
`mergePaths` (flatten Figma transforms — the #1 junk source), `removeDimensions`,
`removeUselessDefs`, `removeEmptyContainers`, `cleanupIds`, `inlineStyles`,
`removeAttrs(fill|stroke)` (glyphs render as `currentColor`); **keep** `viewBox`.

**Strict viewBox check (hard reject):** parse the post-SVGO `viewBox`; if it is not exactly
`0 0 24 24`, raise a validation error for that icon. Under `FAIL_FAST` (default) this aborts
the entire build with a clear message, e.g. `hero: viewBox "0 0 48 48" ≠ "0 0 24 24"`.
Multi-color icons (multiple distinct fills) are also flagged — they can't exist in a font.

---

## 7. Codepoints (`lib/codepoints.js`) — assign-only, never reassign

`state/codepoints.json`:

```jsonc
{
  "_meta": { "pua_start": 57344, "nextFree": 57347, "version": 7 },
  "icons": {
    "arrow-left":  57344,
    "arrow-right": 57345,
    "old-logo":    57346
  }
}
```

Simpler than a retirement model because **nothing ever retires**:

```
for slug in incoming-valid:
    if slug in map.icons:   keep map.icons[slug]          # update path — code UNCHANGED
    else:                   map.icons[slug] = nextFree++   # add path — new permanent code
# slugs absent from the payload are never touched
```

Invariants:
- A slug's codepoint is assigned once and **never changes**, for the life of the project.
- `nextFree` only ever increments — a number is never reused, even hypothetically.
- Updating an icon's artwork overwrites its SVG (§4) but its codepoint is left alone, so every
  live `<i class="icon-arrow-left">` keeps working across rebuilds. This is the backward-
  compatibility guarantee.

---

## 8. Compile (`lib/compile.js`) — full font, every build

`fantasticon` over `repository.readAll()` (the whole store, not the payload), with our
codepoint map passed **in** so it never auto-assigns:

```
fantasticon(state/svg, {
  name: 'icons',
  fontTypes: ['woff2', 'ttf'],
  assetTypes: ['css'],
  codepoints: { 'arrow-left': 0xE000, ... },   // full map from §7
  templates: { css: 'icons.css.hbs' }          // controls class names + ?v= slot
})
```

---

## 9. Versioning + cache bust (`lib/version.js`)

- `hash = sha256(woff2 bytes).slice(0,8)` → URL changes only when the font actually changes.
- CSS: `src: url('icons.woff2?v=<hash>') format('woff2'), url('icons.ttf?v=<hash>')`.
- WordPress: enqueue the stylesheet with `$hash` as its version so WP's asset cache can't
  serve stale CSS pointing at an old font.

---

## 10. Zero-terminal autostart (`service/`)

launchd LaunchAgent, `RunAtLoad` + `KeepAlive`, runs `node server/index.js`. One-time
`launchctl load ~/Library/LaunchAgents/com.ronen.iconfont.plist` is the only terminal command
in the project's lifetime. After that the service is always up; the Figma button is the only
interface you touch.

---

## 11. `.env` (`server/.env.example`)

```ini
PORT=6543                                  # change freely; match it in plugin Settings
OUTPUT_DIR=/abs/path/to/wp-theme/assets/fonts
PUA_START=57344                            # 0xE000, start of the Private Use Area
STRICT_VIEWBOX=true                        # enforce exactly 0 0 24 24
FAIL_FAST=true                             # one bad icon aborts the whole build
```

---

## 12. Failure modes & guards

| Risk                          | Guard                                                          |
|-------------------------------|---------------------------------------------------------------|
| State lost                    | `state/` (svg + codepoints) versioned in git + `.bak` per build|
| Two builds race the map/store | Single-flight lock in `index.js`                              |
| Half-written font served      | Atomic temp-write + rename in `writer.js`                     |
| Wrong-size icon               | Strict `0 0 24 24`; `FAIL_FAST` aborts, nothing written       |
| Unnamed / duplicate selection | Plugin pre-flight aborts before export/POST                   |
| Port collision                | `.env PORT` + plugin Settings field + wildcard allowlist      |
| Stale browser/WP cache        | Content-hash `?v=` + WP enqueue version                       |
| Unicode shift                 | Codepoints assign-only, never reassigned; nothing ever dropped|

---

## 13. Remaining detail to confirm before implementation

- **Default-name strictness** — should the pre-flight also block Figma auto-names like
  `Vector` / `Frame 123` (recommended), or only truly empty names?
- **`OUTPUT_DIR`** — confirm the exact WordPress theme path (e.g.
  `…/wp-content/themes/<theme>/assets/fonts/`) so writes land where the theme enqueues from.
- **Class prefix** — `icon-` (`.icon-arrow-left`) or another convention your theme already uses?
```

