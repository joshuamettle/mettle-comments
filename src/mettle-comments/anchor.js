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

export function describeElement(el) {
  if (!el || el === document.body || el === document.documentElement) return "page";
  const tag = el.tagName.toLowerCase();
  const text = (el.getAttribute("aria-label") || el.alt || el.textContent || "").replace(/\s+/g, " ").trim();
  if (!text) return tag;
  return `${tag} “${text.length > 32 ? `${text.slice(0, 32)}…` : text}”`;
}

export function makeAnchor(el, clientX, clientY) {
  const selector = getSelector(el);
  const rect = selector ? el.getBoundingClientRect() : null;
  return {
    selector,
    label: describeElement(el),
    offsetX: rect && rect.width ? (clientX - rect.left) / rect.width : 0,
    offsetY: rect && rect.height ? (clientY - rect.top) / rect.height : 0,
    pageX: clientX + window.scrollX,
    pageY: clientY + window.scrollY,
  };
}

function findElement(anchor) {
  if (!anchor.selector) return null;
  try {
    return document.querySelector(anchor.selector);
  } catch {
    return null; // invalid selector
  }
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
