// ============================================================================
// Icon Font Builder — sandbox (main) thread
// Reads the current selection, runs pre-flight name validation, exports each
// node as SVG, and hands the payload to the UI thread (which has network).
// This thread has NO network access — all fetch() happens in ui.html.
// ============================================================================

figma.showUI(__html__, { width: 340, height: 460 });

// --- Figma auto-generated / default layer names we refuse to accept ----------
// A deliberate, meaningful name is required (e.g. "user-profile", not "Vector").
var DEFAULT_NAME_RE = new RegExp(
  '^(' +
    'vector|frame|group|rectangle|ellipse|line|arrow|polygon|star|' +
    'component|instance|union|subtract|intersect|exclude|boolean|' +
    'slice|image|mask|path|shape|oval|text' +
  ')(\\s*\\d+)?$',
  'i'
);

function isBadName(name) {
  if (!name) return true;
  var n = String(name).trim();
  if (!n) return true;
  return DEFAULT_NAME_RE.test(n);
}

// --- UTF-8 byte decode fallback (used only if SVG_STRING is unavailable) ------
function bytesToString(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}

async function exportSvg(node) {
  // Prefer SVG_STRING (returns a string directly); fall back to byte export.
  try {
    return await node.exportAsync({ format: 'SVG_STRING' });
  } catch (e) {
    var bytes = await node.exportAsync({ format: 'SVG' });
    return bytesToString(bytes);
  }
}

// --- Pre-flight: validate the selection before exporting anything -------------
function preflight(selection) {
  var problems = { empty: false, unnamed: [], duplicates: [] };

  if (!selection || selection.length === 0) {
    problems.empty = true;
    return problems;
  }

  var seen = {};
  for (var i = 0; i < selection.length; i++) {
    var node = selection[i];
    var raw = node.name;

    if (isBadName(raw)) {
      problems.unnamed.push(raw && String(raw).trim() ? raw : '(unnamed)');
      continue;
    }
    var key = String(raw).trim().toLowerCase();
    seen[key] = (seen[key] || 0) + 1;
  }

  for (var k in seen) {
    if (seen[k] > 1) problems.duplicates.push(k + ' ×' + seen[k]);
  }
  return problems;
}

function hasProblems(p) {
  return p.empty || p.unnamed.length > 0 || p.duplicates.length > 0;
}

// --- Message handling from the UI ---------------------------------------------
var DEFAULT_PORT = 6543;

figma.ui.onmessage = async function (msg) {
  if (!msg || !msg.type) return;

  if (msg.type === 'ui-ready') {
    // The UI iframe can't use localStorage reliably; persist via clientStorage here.
    var savedPort = await figma.clientStorage.getAsync('serverPort');
    figma.ui.postMessage({ type: 'config', port: savedPort || DEFAULT_PORT });
    return;
  }

  if (msg.type === 'save-port') {
    var p = parseInt(msg.port, 10);
    if (p > 0 && p < 65536) await figma.clientStorage.setAsync('serverPort', p);
    return;
  }

  if (msg.type === 'request-build') {
    var selection = figma.currentPage.selection;
    var problems = preflight(selection);

    if (hasProblems(problems)) {
      var note = problems.empty
        ? 'Select at least one icon first.'
        : 'Fix layer names before building.';
      figma.notify(note, { error: true });
      figma.ui.postMessage({ type: 'preflight-failed', problems: problems });
      return;
    }

    // Export each selected node to SVG.
    var icons = [];
    for (var i = 0; i < selection.length; i++) {
      var node = selection[i];
      try {
        var svg = await exportSvg(node);
        icons.push({ name: node.name, svg: svg });
      } catch (e) {
        figma.notify('Could not export "' + node.name + '": ' + e.message, { error: true });
        figma.ui.postMessage({
          type: 'preflight-failed',
          problems: { empty: false, unnamed: ['export failed: ' + node.name], duplicates: [] }
        });
        return;
      }
    }

    figma.ui.postMessage({ type: 'icons-ready', icons: icons, count: icons.length });
    return;
  }

  if (msg.type === 'build-result') {
    // The UI finished talking to the server; surface a toast.
    if (msg.ok) {
      figma.notify(msg.summary || 'Icon font updated.');
    } else {
      figma.notify(msg.summary || 'Build failed.', { error: true });
    }
    return;
  }

  if (msg.type === 'close') {
    figma.closePlugin();
  }
};
