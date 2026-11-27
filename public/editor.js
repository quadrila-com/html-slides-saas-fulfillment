var LT = "\u003C";
var GT = "\u003E";
const H2C = "https://cdn.jsdelivr.net/npm/html2canvas-pro@1.5.11/dist/html2canvas-pro.min.js";
function tag(s) { return LT + s + GT; }

function $(id) { return document.getElementById(id); }
function box() { return document.getElementById("htmlInput"); }
function getCode() { return box().value; }

/* ================= code editor =================
   A transparent textarea sits over a coloured mirror layer. Both share the
   same font metrics and padding, so the caret lines up with the colours.  */

var NAME_CH = /[A-Za-z0-9:_.-]/;
var ATTR_CH = /[^\s=\/>]/;

function eat(line, i, test) {
  while (i < line.length && test(line.charAt(i))) i++;
  return i;
}

function readTag(line, i) {
  var out = [];
  var open = LT;
  if (line.charAt(i + 1) === "/") { open = LT + "/"; i += 2; } else { i += 1; }
  out.push({ k: "brk", t: open });

  var e = eat(line, i, function (c) { return NAME_CH.test(c); });
  if (e > i) { out.push({ k: "nam", t: line.slice(i, e) }); i = e; }

  while (i < line.length) {
    var c = line.charAt(i);
    if (c === GT) { out.push({ k: "brk", t: GT }); i++; break; }
    if (c === "/" && line.charAt(i + 1) === GT) { out.push({ k: "brk", t: "/" + GT }); i += 2; break; }
    if (/\s/.test(c)) {
      e = eat(line, i, function (x) { return /\s/.test(x); });
      out.push({ k: "txt", t: line.slice(i, e) }); i = e; continue;
    }
    if (c === "=") { out.push({ k: "op", t: "=" }); i++; continue; }
    if (c === '"' || c === "'") {
      var q = c, j = i + 1;
      while (j < line.length && line.charAt(j) !== q) j++;
      j = Math.min(j + 1, line.length);
      out.push({ k: "val", t: line.slice(i, j) }); i = j; continue;
    }
    e = eat(line, i, function (x) { return ATTR_CH.test(x); });
    if (e > i) { out.push({ k: "att", t: line.slice(i, e) }); i = e; continue; }
    out.push({ k: "txt", t: c }); i++;
  }
  return { toks: out, next: i };
}

function tokenize(line) {
  if (!line.length) return [{ k: "txt", t: "" }];
  var toks = [], i = 0;
  while (i < line.length) {
    var nx = line.indexOf(LT, i);
    if (nx === -1) nx = line.length;
    if (nx > i) { toks.push({ k: "txt", t: line.slice(i, nx) }); i = nx; }
    if (i >= line.length) break;

    if (line.substr(i, 4) === LT + "!--") {
      var ce = line.indexOf("--" + GT, i + 4);
      var ee = ce === -1 ? line.length : ce + 3;
      toks.push({ k: "com", t: line.slice(i, ee) }); i = ee; continue;
    }
    if (/^!doctype/i.test(line.slice(i + 1))) {
      var de = line.indexOf(GT, i);
      var de2 = de === -1 ? line.length : de + 1;
      toks.push({ k: "doc", t: line.slice(i, de2) }); i = de2; continue;
    }
    var r = readTag(line, i);
    toks = toks.concat(r.toks);
    i = r.next;
  }
  return toks;
}

function paint() {
  var code = getCode();
  var lines = code.split("\n");

  $("gutter").textContent = lines.map(function (_, n) { return String(n + 1); }).join("\n");

  var mirror = $("mirror");
  mirror.textContent = "";
  for (var i = 0; i < lines.length; i++) {
    var row = document.createElement("div");
    row.className = "row";
    var toks = tokenize(lines[i]);
    for (var j = 0; j < toks.length; j++) {
      var sp = document.createElement("span");
      sp.className = "t-" + toks[j].k;
      sp.textContent = toks[j].t || " ";
      row.appendChild(sp);
    }
    mirror.appendChild(row);
  }
  $("count").textContent = lines.length + " lines / " + code.length + " chars";
}

function syncScroll() {
  $("mirror").scrollTop = box().scrollTop;
  $("mirror").scrollLeft = box().scrollLeft;
  $("gutter").scrollTop = box().scrollTop;
}

function setCode(text) {
  box().value = text;
  paint();
  syncScroll();
}

function handleTab(ev) {
  if (ev.key !== "Tab") return;
  ev.preventDefault();
  var t = box(), a = t.selectionStart, b2 = t.selectionEnd;
  t.value = t.value.slice(0, a) + "  " + t.value.slice(b2);
  t.selectionStart = t.selectionEnd = a + 2;
  paint();
}

function log(msg, kind) {
  var el = $("log");
  var d = document.createElement("div");
  d.className = "line " + (kind || "info");
  d.textContent = msg;
  el.appendChild(d);
  el.scrollTop = el.scrollHeight;
}
function clearLog() { $("log").innerHTML = ""; }
function busy(on, text) {
  $("status").textContent = text || "";
  $("status").className = on ? "status busy" : "status";
  $("btnGo").disabled = on;
  $("btnUpdate").disabled = on;
  box().readOnly = on;
}

function stripReducedMotionRules(html) {
  var removed = 0;

  function blockEnd(css, open) {
    var depth = 0, quote = "", comment = false;
    for (var i = open; i < css.length; i++) {
      var ch = css.charAt(i), next = css.charAt(i + 1);
      if (comment) {
        if (ch === "*" && next === "/") { comment = false; i++; }
        continue;
      }
      if (quote) {
        if (ch === "\\") { i++; continue; }
        if (ch === quote) quote = "";
        continue;
      }
      if (ch === "/" && next === "*") { comment = true; i++; continue; }
      if (ch === "'" || ch === '"') { quote = ch; continue; }
      if (ch === "{") depth++;
      if (ch === "}" && --depth === 0) return i + 1;
    }
    return css.length;
  }

  return {
    html: html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, function (_, open, css, close) {
      var output = "", cursor = 0, match;
      var media = /@media\s*[^{]+\{/gi;
      while ((match = media.exec(css)) !== null) {
        var header = match[0];
        if (header.toLowerCase().indexOf("prefers-reduced-motion") === -1) continue;
        output += css.slice(cursor, match.index);
        cursor = blockEnd(css, media.lastIndex - 1);
        media.lastIndex = cursor;
        removed++;
      }
      return open + output + css.slice(cursor) + close;
    }),
    removed: removed
  };
}


/* ================= validate ================= */

function validate(html) {
  var problems = [];
  if (!html || html.trim().length < 30) problems.push("HTML is empty or too short.");

  var doc = new DOMParser().parseFromString(html, "text/html");
  if (!doc || !doc.body) problems.push("No body element found.");
  if (doc && doc.querySelector("parsererror")) problems.push("HTML failed to parse.");
  if (doc && doc.querySelector("script[src]")) problems.push("External script src found - inline all JavaScript.");
  if (doc && doc.querySelector('link[rel="stylesheet"]')) problems.push("External stylesheet found - inline all CSS.");

  var bytes = new Blob([html]).size;
  if (bytes > 900000) problems.push("Payload too large (over 900 KB).");

  for (var i = 0; i < problems.length; i++) log("x " + problems[i], "err");

  var t = doc && doc.querySelector("title");
  var title = t && t.textContent ? t.textContent.trim() : "Interactive Slide";

  var styles = doc ? doc.querySelectorAll("style") : [];
  var css = "";
  for (var j = 0; j < styles.length; j++) css += styles[j].textContent || "";
  var found = css.match(/#[0-9a-fA-F]{6}/g) || [];
  var colors = [];
  for (var k = 0; k < found.length && colors.length < 3; k++) {
    if (colors.indexOf(found[k]) === -1) colors.push(found[k]);
  }
  return { ok: problems.length === 0, title: title, colors: colors, bytes: bytes };
}

/* ================= automatic capture =================
   The slide HTML is loaded into a hidden, unsized iframe that fills the
   host viewport. html2canvas measures the rendered document itself, so the
   capture adopts whatever size the pasted HTML needs. A small
   capture agent injected. The agent rasterises itself and posts the PNG
   back with postMessage, which crosses the sandbox boundary cleanly.
   No same-origin access, so pasted JavaScript stays isolated.            */

function buildCaptureDoc(html, token) {
  var agent =
    "(function(){" +
    "function send(d){try{parent.postMessage({__snap:'" + token + "',data:d},'*');}catch(e){}}" +
    "function fail(m){try{parent.postMessage({__snap:'" + token + "',error:String(m)},'*');}catch(e){}}" +
    "function shoot(){try{" +
    "var d=document.documentElement,b=document.body;" +
    "var w=Math.max(d.scrollWidth,b?b.scrollWidth:0,d.clientWidth)||d.clientWidth;" +
    "var h=Math.max(d.scrollHeight,b?b.scrollHeight:0,d.clientHeight)||d.clientHeight;" +
    "html2canvas(d,{width:w,height:h,windowWidth:w,windowHeight:h," +
    "scale:window.devicePixelRatio||1,useCORS:true,allowTaint:false,logging:false,backgroundColor:null})" +
    ".then(function(c){send(c.toDataURL('image/png'));})['catch'](function(e){fail(e&&e.message?e.message:e);});" +
    "}catch(e){fail(e&&e.message?e.message:e);}}" +
    "var s=document.createElement('script');s.src='" + H2C + "';" +
    "s.onload=function(){setTimeout(shoot,700);};" +
    "s.onerror=function(){fail('library blocked');};" +
    "document.body.appendChild(s);" +
    "})();";

  var inject = tag("script") + agent + tag("/script");
  var closeBody = tag("/body");
  var i = html.lastIndexOf(closeBody);
  if (i === -1) return html + inject;
  return html.slice(0, i) + inject + html.slice(i);
}

function captureAuto(html) {
  return new Promise(function (resolve) {
    var token = "t" + Math.random().toString(36).slice(2);
    var frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.style.cssText = "position:fixed;left:-20000px;top:0;width:100vw;height:100vh;border:0;";
    var done = false;

    function finish(png, err) {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMsg);
      if (frame.parentNode) frame.parentNode.removeChild(frame);
      resolve({ png: png, error: err });
    }

    function onMsg(ev) {
      var d = ev.data;
      if (ev.source !== frame.contentWindow || !d || d.__snap !== token) return;
      if (d.error) return finish(null, d.error);
      if (d.data) return finish(String(d.data).split(",")[1], null);
    }

    window.addEventListener("message", onMsg);
    document.body.appendChild(frame);
    frame.srcdoc = buildCaptureDoc(html, token);
    setTimeout(function () { finish(null, "timed out"); }, 12000);
  });
}

function drawnFallback(title, colors) {
  var c = document.createElement("canvas");
  c.width = 1600; c.height = 900;
  var g = c.getContext("2d");

  var c1 = colors[0] || "#06151B";
  var c2 = colors[1] || "#0F2D34";
  var ac = colors[2] || "#38D6B2";

  var grad = g.createLinearGradient(0, 0, 1600, 900);
  grad.addColorStop(0, c1); grad.addColorStop(1, c2);
  g.fillStyle = grad; g.fillRect(0, 0, 1600, 900);

  var glow = g.createRadialGradient(280, 220, 0, 280, 220, 640);
  glow.addColorStop(0, ac + "44");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow; g.fillRect(0, 0, 1600, 900);

  g.fillStyle = ac; g.fillRect(120, 300, 90, 8);
  g.fillStyle = "#FFFFFF";
  g.font = "700 74px Segoe UI, Arial, sans-serif";
  var words = title.split(" ");
  var line = "", y = 400;
  for (var i = 0; i < words.length; i++) {
    var test = line ? line + " " + words[i] : words[i];
    if (g.measureText(test).width > 1300) { g.fillText(line, 120, y); line = words[i]; y += 90; }
    else { line = test; }
  }
  g.fillText(line, 120, y);
  return c.toDataURL("image/png").split(",")[1];
}

async function getImage(html, v) {
  busy(true, "Rendering slide image...");
  var r = await captureAuto(html);
  if (r.png) {
    log("Slide image captured automatically.", "ok");
    return r.png;
  }
  log("Auto-capture unavailable (" + r.error + "). Using generated image.", "info");
  return drawnFallback(v.title, v.colors);
}

/* ================= slide xml ================= */


/* ================= slide tags =================
   The pasted HTML is stored back onto the slide as tags so the editor can
   reload it later. Tag values are chunked to keep each one small.        */

var TAG_PREFIX = "HV365HTML";
var TAG_COUNT  = "HV365HTMLPARTS";
var CHUNK      = 3000;

function chunkHtml(html) {
  var parts = [];
  for (var i = 0; i < html.length; i += CHUNK) parts.push(html.slice(i, i + CHUNK));
  return parts;
}

function writeTags(slide, html) {
  var parts = chunkHtml(html);
  slide.tags.add(TAG_COUNT, String(parts.length));
  for (var i = 0; i < parts.length; i++) slide.tags.add(TAG_PREFIX + i, parts[i]);
}

async function readTags(context, slide) {
  var tags = slide.tags;
  tags.load("items/key,items/value");
  await context.sync();
  var map = {};
  for (var i = 0; i < tags.items.length; i++) {
    map[String(tags.items[i].key).toUpperCase()] = tags.items[i].value;
  }
  var n = parseInt(map[TAG_COUNT], 10);
  if (!n || n < 1) return null;
  var out = "";
  for (var j = 0; j < n; j++) {
    var piece = map[(TAG_PREFIX + j).toUpperCase()];
    if (piece === undefined) return null;
    out += piece;
  }
  return out;
}

/* ================= slide operations ================= */

function idsOf(coll) {
  var ids = [];
  for (var i = 0; i < coll.items.length; i++) ids.push(coll.items[i].id);
  return ids;
}

async function getSelectedId(context) {
  try {
    var sel = context.presentation.getSelectedSlides().getItemAt(0);
    sel.load("id");
    await context.sync();
    return sel.id;
  } catch (e) {
    return null;
  }
}

async function insertNew(b64, html) {
  var madeId = null;
  await PowerPoint.run(async function (context) {
    var slides = context.presentation.slides;
    slides.load("items/id");
    var anchor = await getSelectedId(context);
    await context.sync();

    var before = idsOf(slides);
    var opts = { formatting: "KeepSourceFormatting" };
    if (anchor) opts.targetSlideId = anchor;
    context.presentation.insertSlidesFromBase64(b64, opts);
    await context.sync();

    slides.load("items/id");
    await context.sync();
    var after = idsOf(slides);

    var fresh = null;
    for (var i = 0; i < after.length; i++) {
      if (before.indexOf(after[i]) === -1) { fresh = after[i]; break; }
    }
    if (fresh) {
      writeTags(slides.getItem(fresh), html);
      context.presentation.setSelectedSlides([fresh]);
      await context.sync();
    }
    madeId = fresh;
  });
  return madeId;
}

async function replaceSelected(b64, html, expectedId) {
  var madeId = null;
  await PowerPoint.run(async function (context) {
    var slides = context.presentation.slides;
    slides.load("items/id");
    var oldId = await getSelectedId(context);
    await context.sync();

    if (!oldId || oldId !== expectedId) throw new Error("Selection changed. Select the original slide and try again.");

    var before = idsOf(slides);

    context.presentation.insertSlidesFromBase64(b64, {
      formatting: "KeepSourceFormatting",
      targetSlideId: oldId
    });
    await context.sync();

    slides.load("items/id");
    await context.sync();
    var after = idsOf(slides);

    var fresh = null;
    for (var i = 0; i < after.length; i++) {
      if (before.indexOf(after[i]) === -1) { fresh = after[i]; break; }
    }
    if (!fresh) throw new Error("Could not identify the rebuilt slide.");

    writeTags(slides.getItem(fresh), html);
    slides.getItem(oldId).delete();
    await context.sync();

    context.presentation.setSelectedSlides([fresh]);
    await context.sync();
    madeId = fresh;
  });
  return madeId;
}

/* ================= auto sync =================
   The editor follows the PowerPoint selection. When a different slide is
   selected, its saved HTML is pulled into the editor automatically. Edits
   mark the editor dirty, and a dirty editor is never overwritten.        */

var loadedId = null;
var dirty = false;

function markDirty() {
  if (!dirty) {
    dirty = true;
    $("stateDot").className = "dot dirty";
    $("stateText").textContent = "Unsaved edits";
  }
  paint();
}

function markClean(id, label) {
  dirty = false;
  loadedId = id;
  $("stateDot").className = "dot clean";
  $("stateText").textContent = label;
}

function markDetached(label) {
  dirty = false;
  loadedId = null;
  $("stateDot").className = "dot idle";
  $("stateText").textContent = label;
}

async function syncFromSelection(force) {
  try {
    var id = null;
    var found = null;
    await PowerPoint.run(async function (context) {
      var sel = context.presentation.getSelectedSlides().getItemAt(0);
      sel.load("id");
      await context.sync();
      id = sel.id;
      found = await readTags(context, sel);
    });

    if (!id) return;
    if (!force && id === loadedId) return;

    if (dirty && !force) {
      $("stateText").textContent = "Unsaved edits - not reloading";
      return;
    }

    if (found) {
      setCode(found);
      markClean(id, "Loaded from selected slide");
      return;
    }

    if (force) log("That slide has no HTML saved by this add-in.", "err");
    markDetached("Selected slide is not one of ours");
  } catch (e) {
    /* selection APIs unavailable - stay silent, manual flow still works */
  }
}

function watchSelection() {
  try {
    Office.context.document.addHandlerAsync(
      Office.EventType.DocumentSelectionChanged,
      function () { void syncFromSelection(false); }
    );
  } catch (e) { /* host does not raise the event */ }

  /* Fallback for hosts where the event is unreliable: re-check whenever the
     task pane regains focus after the user clicks a slide. */
  window.addEventListener("focus", function () { void syncFromSelection(false); });
}

/* ================= build + run ================= */

async function prepare() {
  var clean = stripReducedMotionRules(getCode());
  var html = clean.html;
  if (clean.removed) {
    setCode(html);
    log("Removed " + clean.removed + " reduced-motion CSS rule(s).", "info");
  }
  var v = validate(html);
  if (!v.ok) { busy(false, ""); log("Fix the issues above, then try again.", "err"); return null; }
  var png = await getImage(html, v);
  busy(true, "Building slide...");
  var b64 = await window.generateSlide(html, png);
  return { html: html, b64: b64 };
}

async function createSlide() {
  clearLog();
  try {
    var r = await prepare();
    if (!r) return;
    busy(true, "Inserting...");
    var newId = await insertNew(r.b64, r.html);
    busy(false, "");
    markClean(newId, "Saved to the new slide");
    log("Slide created.", "ok");
  } catch (e) {
    busy(false, "");
    log("x " + (e && e.message ? e.message : e), "err");
    console.error(e);
  }
}

async function updateSlide() {
  clearLog();
  try {
    busy(true, "Checking selection...");
    const target = await PowerPoint.run(getSelectedId);
    if (!target) throw new Error("Select the slide you want to update first.");
    var r = await prepare();
    if (!r) return;
    busy(true, "Updating...");
    var newId = await replaceSelected(r.b64, r.html, target);
    busy(false, "");
    markClean(newId, "Saved to the selected slide");
    log("Slide updated in place.", "ok");
  } catch (e) {
    busy(false, "");
    log("x " + (e && e.message ? e.message : e), "err");
    console.error(e);
  }
}

/* ==========================================================
   REMOTE LIBRARY
   Everything below is driven by a JSON file you host yourself.
   Change samples, categories and links there - never in this code.
   ========================================================== */

var LIB_OWNER  = "quadrila-com";
var LIB_REPO   = "html-slide-samples";
var LIB_BRANCH = "main";
var LIB_FILE   = "library.json";

/* The first source is the origin and updates quickly. The second is a
   mirror, used only when the first is blocked or unreachable.          */
var SOURCES = [
  "https://raw.githubusercontent.com/" + LIB_OWNER + "/" + LIB_REPO + "/" + LIB_BRANCH + "/" + LIB_FILE,
  "https://cdn.jsdelivr.net/gh/" + LIB_OWNER + "/" + LIB_REPO + "@" + LIB_BRANCH + "/" + LIB_FILE
];

var CACHE_KEY = "hv365.library.v1";
var CACHE_TTL = 10 * 60 * 1000;

var library = null;
var activeCat = "all";
var fileCache = {};

/* ---------- fallback library, used only when the network fails ---------- */

var FALLBACK = {
  categories: [{ id: "starter", name: "Starter" }],
  links: {
    docs:    "https://quadrila.com/html-viewer-365/docs",
    site:    "https://quadrila.com",
    support: "https://www.quadrila.com",
    store:   "https://appsource.microsoft.com/"
  },
  samples: [{
    id: "tabs",
    name: "Tabbed panels",
    desc: "Three clickable tabs swapping content panels.",
    category: "starter",
    html: null
  }]
};

function builtinTabs() {
  var css =
    "html,body{margin:0;width:100vw;height:100vh;overflow:hidden;" +
    "font-family:Segoe UI,Arial,sans-serif;color:#F7FBF8;" +
    "background:linear-gradient(145deg,#06151B,#0F2D34)}" +
    ".wrap{height:100vh;padding:clamp(20px,4vw,56px);display:flex;flex-direction:column;gap:24px}" +
    ".tabs{display:flex;gap:8px}" +
    ".tab{border:0;padding:12px 26px;border-radius:999px;cursor:pointer;font-weight:700;" +
    "background:rgba(255,255,255,.07);color:#9DBAB8}" +
    ".tab.active{background:#38D6B2;color:#04171A}" +
    ".panel{display:none}.panel.active{display:block}" +
    "h1{font-size:clamp(30px,5vw,64px);margin:0;letter-spacing:-.03em}" +
    "p{color:#9DBAB8;font-size:clamp(14px,1.5vw,20px);max-width:60ch}";

  var js =
    "var tabs=[].slice.call(document.querySelectorAll('.tab'));" +
    "var panels=[].slice.call(document.querySelectorAll('.panel'));" +
    "tabs.forEach(function(t){t.addEventListener('click',function(){" +
    "tabs.forEach(function(x){x.classList.toggle('active',x===t)});" +
    "panels.forEach(function(p){p.classList.toggle('active',p.id===t.getAttribute('data-t'))});" +
    "})});";

  return tag("!doctype html") + tag("html") + tag("head") + tag('meta charset="utf-8"')
    + tag("title") + "Customer Values" + tag("/title")
    + tag("style") + css + tag("/style")
    + tag("/head") + tag("body")
    + tag('div class="wrap"')
      + tag('nav class="tabs"')
        + tag('button class="tab active" data-t="a"') + "Promise" + tag("/button")
        + tag('button class="tab" data-t="b"') + "Pillars" + tag("/button")
        + tag('button class="tab" data-t="c"') + "Horizon" + tag("/button")
      + tag("/nav")
      + tag('section id="a" class="panel active"')
        + tag("h1") + "Make every customer feel known." + tag("/h1")
        + tag("p") + "Empathy, ownership, and clarity in every interaction." + tag("/p")
      + tag("/section")
      + tag('section id="b" class="panel"')
        + tag("h1") + "Four pillars." + tag("/h1")
        + tag("p") + "Empathy - Ownership - Clarity - Progress" + tag("/p")
      + tag("/section")
      + tag('section id="c" class="panel"')
        + tag("h1") + "From promise to habit." + tag("/h1")
        + tag("p") + "Align, Instrument, Scale, Lead" + tag("/p")
      + tag("/section")
    + tag("/div")
    + tag("script") + js + tag("/script")
    + tag("/body") + tag("/html");
}

/* ---------- fetching ---------- */

function fetchText(url, ms) {
  return new Promise(function (resolve, reject) {
    var settled = false;
    var timer = setTimeout(function () {
      if (!settled) { settled = true; reject(new Error("timed out")); }
    }, ms || 9000);

    fetch(url, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (t) {
        if (!settled) { settled = true; clearTimeout(timer); resolve(t); }
      })
      ["catch"](function (e) {
        if (!settled) { settled = true; clearTimeout(timer); reject(e); }
      });
  });
}

function bust(url) {
  return url + (url.indexOf("?") === -1 ? "?" : "&") + "v=" + Date.now();
}

function baseOf(url) {
  return url.slice(0, url.lastIndexOf("/") + 1);
}

function resolveUrl(lib, rel) {
  if (/^https?:\/\//i.test(rel)) return rel;
  return baseOf(lib.__source) + rel.replace(/^\.?\//, "");
}

/* Candidate URLs for a sample file. The second entry drops a leading folder
   that repeats the repository name, which is an easy path to mistype.      */
function candidateUrls(lib, rel) {
  var list = [resolveUrl(lib, rel)];
  var clean = rel.replace(/^\.?\//, "");
  var lead = LIB_REPO + "/";
  if (clean.indexOf(lead) === 0) {
    list.push(baseOf(lib.__source) + clean.slice(lead.length));
  }
  var slash = clean.indexOf("/");
  if (slash > 0) {
    var tail = baseOf(lib.__source) + clean.slice(slash + 1);
    if (list.indexOf(tail) === -1) list.push(tail);
  }
  return list;
}

function readCache() {
  try {
    var raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    var box2 = JSON.parse(raw);
    if (!box2 || !box2.at || !box2.lib) return null;
    return box2;
  } catch (e) { return null; }
}

function writeCache(lib) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), lib: lib }));
  } catch (e) { /* storage full or blocked */ }
}

function normalize(lib, source) {
  /* Accept three shapes:
       { samples: [...] }   the full manifest
       [ {...}, {...} ]     a bare array of samples
       { id: "...", ... }   a single sample on its own          */
  if (Object.prototype.toString.call(lib) === "[object Array]") {
    lib = { samples: lib };
  } else if (lib && !lib.samples && (lib.id || lib.file || lib.html)) {
    lib = { samples: [lib] };
  }

  lib = lib || {};
  lib.__source = source;
  lib.samples = lib.samples || [];
  lib.links = lib.links || {};
  if (!lib.categories || !lib.categories.length) {
    var seen = {}, cats = [];
    for (var i = 0; i < lib.samples.length; i++) {
      var c = lib.samples[i].category || "other";
      if (!seen[c]) { seen[c] = 1; cats.push({ id: c, name: c }); }
    }
    lib.categories = cats;
  }
  return lib;
}

async function fetchLibrary() {
  var lastErr = null;
  for (var i = 0; i < SOURCES.length; i++) {
    try {
      var txt = await fetchText(bust(SOURCES[i]), 9000);
      var parsed = JSON.parse(txt);
      var lib = normalize(parsed, SOURCES[i]);
      writeCache(lib);
      return { lib: lib, ok: true };
    } catch (e) { lastErr = e; }
  }
  var cached = readCache();
  if (cached) return { lib: cached.lib, ok: true, offline: true };
  return { lib: normalize(FALLBACK, SOURCES[0]), ok: false, error: lastErr };
}

async function ensureLibrary(force) {
  if (library && !force) {
    var cached2 = readCache();
    if (cached2 && Date.now() - cached2.at < CACHE_TTL) return library;
  }
  note("Loading samples...");
  var r = await fetchLibrary();
  library = r.lib;
  if (!r.ok) {
    note("Could not reach the sample library. Showing built-in samples.");
  } else if (r.offline) {
    note("Showing the last saved copy of the samples.");
  } else {
    note("");
  }
  return library;
}

/* Transient one-line status under the gallery. Empty text hides the row. */

function note(text) {
  $("libNote").textContent = text || "";
  $("libRow").style.display = text ? "flex" : "none";
}

/* ---------- links ---------- */

function linkFor(key) {
  return (library && library.links && library.links[key]) || FALLBACK.links[key];
}

function openLink(url) {
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) return;
  try {
    if (typeof Office !== "undefined" && Office.context && Office.context.ui &&
        url.indexOf("mailto:") !== 0) {
      Office.context.ui.openBrowserWindow(url);
      return;
    }
  } catch (e) { /* fall through */ }
  window.open(url, "_blank", "noopener,noreferrer");
}

/* ---------- choosing a sample ---------- */

async function chooseSample(sample) {
  try {
    var html = sample.html;
    if (!html && sample.file) {
      var urls = candidateUrls(library, sample.file);
      var hit = null;
      for (var u = 0; u < urls.length; u++) {
        if (fileCache[urls[u]]) { html = fileCache[urls[u]]; hit = urls[u]; break; }
      }
      if (!html) {
        note("Opening " + (sample.name || sample.id) + "...");
        var lastE = null;
        for (var k = 0; k < urls.length; k++) {
          try {
            html = await fetchText(bust(urls[k]), 9000);
            fileCache[urls[k]] = html;
            hit = urls[k];
            break;
          } catch (e2) { lastE = e2; }
        }
        if (!html) throw new Error("Could not fetch " + sample.file + " (" +
          (lastE && lastE.message ? lastE.message : "not found") + ")");
      }
    }
    if (!html && sample.id === "tabs") html = builtinTabs();
    if (!html) throw new Error("This sample has no html or file entry.");

    setCode(html);
    markDirty();
    closeGallery();
    log("Loaded sample: " + sample.name + ".", "ok");
  } catch (e) {
    note("Could not load that sample.");
    log("x " + (e && e.message ? e.message : e), "err");
  }
}

/* ---------- gallery rendering ---------- */

function renderChips() {
  var bar = $("chips");
  bar.innerHTML = "";
  var cats = [{ id: "all", name: "All" }].concat(library.categories || []);
  for (var i = 0; i < cats.length; i++) {
    (function (cat) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (cat.id === activeCat ? " on" : "");
      b.textContent = cat.name || cat.id;
      b.onclick = function () { activeCat = cat.id; renderChips(); renderList(); };
      bar.appendChild(b);
    })(cats[i]);
  }
}

function renderList() {
  var list = $("galleryList");
  list.innerHTML = "";
  var items = library.samples || [];
  var shown = 0;

  for (var i = 0; i < items.length; i++) {
    var sm = items[i];
    if (activeCat !== "all" && sm.category !== activeCat) continue;
    shown++;
    (function (sample) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "sample";

      var h = document.createElement("span");
      h.className = "sample-name";
      h.textContent = sample.name || sample.id;

      var p = document.createElement("span");
      p.className = "sample-desc";
      p.textContent = sample.desc || "";

      card.appendChild(h);
      card.appendChild(p);
      card.onclick = function () { void chooseSample(sample); };
      list.appendChild(card);
    })(sm);
  }

  if (!shown) {
    var empty = document.createElement("p");
    empty.className = "sample-desc";
    empty.textContent = (library.samples && library.samples.length)
      ? "No samples in this category yet."
      : "No samples are available right now.";
    list.appendChild(empty);
  }
}

async function openGallery(force) {
  $("gallery").style.display = "flex";
  $("galleryList").innerHTML = "";
  $("chips").innerHTML = "";
  note("");
  await ensureLibrary(force === true);
  renderChips();
  renderList();
}

function closeGallery() {
  $("gallery").style.display = "none";
}

$("btnGo").onclick = createSlide;
$("btnUpdate").onclick = updateSlide;
$("btnSample").onclick = function () { void openGallery(false); };
$("galleryClose").onclick = closeGallery;
$("galleryBackdrop").onclick = closeGallery;
$("libRefresh").onclick = function () { void openGallery(true); };
$("lnkDocs").onclick = function () { openLink(linkFor("docs")); };
$("lnkSite").onclick = function () { openLink(linkFor("site")); };
$("lnkSupport").onclick = function () { openLink("https://www.quadrila.com"); };
$("lnkStore").onclick = function () { openLink(linkFor("store")); };

document.addEventListener("keydown", function (ev) {
  if (ev.key === "Escape") closeGallery();
});

box().addEventListener("input", markDirty);
box().addEventListener("scroll", syncScroll);
box().addEventListener("keydown", handleTab);

paint();
watchSelection();
void syncFromSelection(false);
