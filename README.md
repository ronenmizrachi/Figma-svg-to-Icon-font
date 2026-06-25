# Figma → Icon Font

Click one button in Figma; a versioned icon font (`icons.woff2`, `icons.ttf`,
`icons.css`) appears in your project's `dist/` folder. No terminal in daily use.

See `ARCHITECTURE.md` for the full design. This README is the setup + usage guide.

---

## What it does

1. You select named 24×24 icons in Figma and click **Build**.
2. The plugin validates names, exports clean SVGs, and POSTs them to a local server.
3. The server stores each SVG in its repository, assigns a permanent Unicode
   codepoint to any new icon (existing codepoints never change), recompiles the
   **full** font, and writes versioned files into your `dist/` folder.
4. You reference the icons as `<i class="icon-user-profile"></i>`.

Guarantees baked in: **glyphs are never dropped, unicodes never shift**, the
viewBox is strictly `0 0 24 24`, and writes are atomic so a live site never reads
a half-written font.

---

## One-time setup

### A. Install the server

```bash
cd "server"
npm install
cp .env.example .env
```

Then open `.env` and set at least `OUTPUT_DIR` to where you want the font written
(default: `…/Figma-SVG-to-Icon-font/dist`). Optionally change `PORT` (default `6543`).

Test it manually first:

```bash
npm start
# -> "Icon Font Builder running: port: 6543 ..."
curl http://localhost:6543/health
# -> {"ok":true,"version":0,"iconCount":0}
```

Stop it with Ctrl-C once you've confirmed it runs.

### B. Make it always-on

Follow `service/INSTALL.md` to install the launchd agent. After that the server
starts on login and restarts itself if it ever crashes.

### C. Install the Figma plugin

1. Figma → menu → **Plugins → Development → Import plugin from manifest…**
2. Choose `plugin/manifest.json`.
3. Run the plugin (Plugins → Development → **Icon Font Builder**).
4. If you changed the port, open the plugin's ⚙ settings and set the same number.
   You must also change it in `plugin/manifest.json` → `networkAccess.allowedDomains`
   and re-import the plugin (Figma's manifest can't read `.env`).

The status dot turns green when it can reach the server.

---

## Daily use

1. Draw each icon inside a **24×24 frame**. Give it a **deliberate name**
   (e.g. `user-profile`) — auto-names like `Vector` or `Frame 12` are rejected.
2. Select one or more icons. To update an icon, just re-select it and rebuild —
   it keeps its codepoint, so live pages keep working.
3. Click **Build font from selection**.
4. The report shows what was added / updated. Files land in `OUTPUT_DIR`.

---

## Using the font on a site

Plain HTML:

```html
<link rel="stylesheet" href="/dist/icons.css">
<i class="icon-user-profile"></i>
```

WordPress (in your theme's `functions.php`) — enqueue with the same hash so WP's
cache busts in step with the font:

```php
add_action('wp_enqueue_scripts', function () {
  $css = get_stylesheet_directory() . '/assets/fonts/icons.css';
  $ver = file_exists($css) ? substr(md5_file($css), 0, 8) : '1';
  wp_enqueue_style('icons', get_stylesheet_directory_uri() . '/assets/fonts/icons.css', [], $ver);
});
```

(Point `OUTPUT_DIR` at `…/wp-content/themes/<theme>/assets/fonts` to skip copying.)

---

## The files that matter

| Path | What it is |
|------|------------|
| `server/state/svg/` | The repository — every cleaned SVG. **Back this up / commit it.** |
| `server/state/codepoints.json` | The unicode ledger. Losing it breaks backward compatibility. |
| `server/.env` | Your local config (port, output dir). Not committed. |
| `dist/icons.*` | The generated, ready-to-ship font + CSS. |

`state/` is the project's memory. It is treated as source: commit it to git and a
`.bak` of the ledger is written before every build.

---

## Troubleshooting

- **Dot is red / "Server offline".** Is the server running? `curl http://localhost:6543/health`.
  Check `/tmp/iconfont.err.log`. Confirm the port matches in `.env`, the plugin ⚙, and the manifest.
- **"viewBox … ≠ 0 0 24 24".** The icon isn't in a 24×24 frame. Fix it in Figma and rebuild.
- **"Fix layer names before building".** A selected layer is unnamed/auto-named, or two share a name.
- **Icons look like solid blobs.** They're stroke-based — outline the strokes in Figma first.
