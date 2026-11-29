// Turn a clicked element into a durable anchor, and an anchor back into a
// position on the page.

function isUnique(selector) {
  try {
    return document.querySelectorAll(selector).length === 1;
  } catch {
    return false;
  }
}

export function getSelector(el) {
  if (!el || el === document.body || el === document.documentElement) return null;

  const commentId = el.getAttribute("data-comment-id");
  if (commentId) {
    const s = `[data-comment-id="${CSS.escape(commentId)}"]`;
    if (isUnique(s)) return s;
  }
  if (el.id && isUnique(`#${CSS.escape(el.id)}`)) return `#${CSS.escape(el.id)}`;

  const parts = [];
  let node = el;
  while (node && node.nodeType === 1 && node !== document.body) {
    if (node.id && isUnique(`#${CSS.escape(node.id)}`)) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      return parts.join(" > ");
    }
    // A stable id on a surrounding card or section is a better root than list position.
    const rootId = node !== el && node.getAttribute("data-comment-id");
    if (rootId && isUnique(`[data-comment-id="${CSS.escape(rootId)}"]`)) {
      parts.unshift(`[data-comment-id="${CSS.escape(rootId)}"]`);
      return parts.join(" > ");
    }
    let part = node.tagName.toLowerCase();
    const parent = node.parentElement;
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === node.tagName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
    }
    parts.unshift(part);
    node = parent;
  }
  return `body > ${parts.join(" > ")}`;
}

// Visible text with spaces between blocks (textContent runs headings and
// paragraphs together, e.g. "PartnershipCalendar").
function readableText(el) {
  return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
}

// A short fingerprint of what the element says, used to find it again even if
// lists are filtered or reordered.
function fingerprint(el) {
  return readableText(el).slice(0, 80); // FINGERPRINT_LENGTH
}

export function describeElement(el) {
  if (!el || el === document.body || el === document.documentElement) return "page";
  const tag = el.tagName.toLowerCase();
  const heading = el.querySelector?.("h1, h2, h3, h4, h5, h6");
  const text = (el.getAttribute("aria-label") || el.alt || (heading && readableText(heading)) || readableText(el)).replace(/\s+/g, " ").trim();
  if (!text) return tag;
  return `${tag} “${text.length > 32 ? `${text.slice(0, 32)}…` : text}”`;
}

// Compare ignoring spacing: hidden elements report their text without the gaps
// visible ones have, and stored text is truncated.
const FINGERPRINT_LENGTH = 80;
const squash = (t) => t.replace(/\s+/g, "");
// Stored text is cut at FINGERPRINT_LENGTH characters: if it was cut, the element's
// text must start with it; if not, it must be exactly the same (so "Apply" never
// matches "Apply now").
const matches = (el, text) => {
  const want = squash(text);
  if (!want) return false;
  const have = squash(el.innerText || el.textContent || "");
  return text.length >= FINGERPRINT_LENGTH ? have.startsWith(want) : have === want;
};

const outsideWidget = (el) => !el.closest("[data-mettle-ui]");

// The nearest surrounding container that is one of a kind on the page (e.g. the
// card whose heading is "Calendar integration partners"). It tells repeated
// components apart, such as the "Apply" button in every card.
function findContext(el) {
  const own = squash(readableText(el));
  let node = el.parentElement;
  for (let depth = 0; node && node !== document.body && depth < 8; depth++, node = node.parentElement) {
    const text = fingerprint(node);
    if (!text || squash(readableText(node)) === own) continue;
    const tag = node.tagName.toLowerCase();
    const twins = [...document.querySelectorAll(tag)].filter((n) => outsideWidget(n) && matches(n, text));
    if (twins.length === 1) return { contextTag: tag, context: text };
  }
  return {};
}

function hasContext(el, anchor) {
  if (!anchor.context) return true;
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.tagName.toLowerCase() === anchor.contextTag && matches(node, anchor.context)) return true;
  }
  return false;
}

// Every element on the page that could be this anchor's target.
function candidates(anchor) {
  return [...document.querySelectorAll(anchor.tag || "*")].filter(
    (c) => outsideWidget(c) && matches(c, anchor.text) && hasContext(c, anchor),
  );
}

export function makeAnchor(el, clientX, clientY) {
  const selector = getSelector(el);
  const rect = selector ? el.getBoundingClientRect() : null;
  const base = selector
    ? { tag: el.tagName.toLowerCase(), text: fingerprint(el) || undefined, ...findContext(el) }
    : {};
  // If identical copies remain even with context, remember which copy this was.
  const nth = base.text ? Math.max(0, candidates(base).indexOf(el)) : undefined;
  return {
    selector,
    ...base,
    nth,
    label: describeElement(el),
    offsetX: rect && rect.width ? (clientX - rect.left) / rect.width : 0,
    offsetY: rect && rect.height ? (clientY - rect.top) / rect.height : 0,
    pageX: clientX + window.scrollX,
    pageY: clientY + window.scrollY,
  };
}

function findElement(anchor) {
  if (!anchor.selector) return null;
  let el = null;
  try {
    el = document.querySelector(anchor.selector);
  } catch {
    /* invalid selector */
  }
  // Comments made before fingerprints existed: trust the selector.
  if (!anchor.text) return el;
  // The selector still points at the right thing (same text, same surroundings).
  if (el && matches(el, anchor.text) && hasContext(el, anchor)) return el;
  // The list was filtered or reordered: find that same component again. Only the
  // instance that was commented on counts; never a look-alike elsewhere.
  const found = candidates(anchor);
  if (anchor.context) return found[0] ?? null;
  return found[anchor.nth ?? 0] ?? null;
}

function isShown(el) {
  const r = el.getBoundingClientRect();
  return (r.width > 0 || r.height > 0) && el.getClientRects().length > 0;
}

// Returns document coordinates.
//   hidden:   the element exists but isn't visible right now (e.g. a closed drawer)
//   detached: the element is gone; the pin falls back to its original click position
export function resolveAnchor(anchor) {
  const el = findElement(anchor);
  if (el && isShown(el)) {
    const r = el.getBoundingClientRect();
    return {
      x: r.left + window.scrollX + anchor.offsetX * r.width,
      y: r.top + window.scrollY + anchor.offsetY * r.height,
      detached: false,
      hidden: false,
    };
  }
  return { x: anchor.pageX, y: anchor.pageY, detached: !el && Boolean(anchor.selector), hidden: Boolean(el) };
}

// Opens any closed <details> sections around the anchored element.
// Returns true if something was opened.
export function revealAnchor(anchor) {
  let node = findElement(anchor);
  let opened = false;
  while (node) {
    if (node.tagName === "DETAILS" && !node.open) {
      node.open = true;
      opened = true;
    }
    node = node.parentElement;
  }
  return opened;
}
