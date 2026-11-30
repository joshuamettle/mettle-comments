import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconEye, IconLogin, IconMessagePlus, IconMessages, IconPlus, IconTrash, IconUserPlus, IconX } from "@tabler/icons-react";
import { createSupabaseApi } from "./supabaseApi";
import { makeAnchor, resolveAnchor, revealAnchor, describeElement } from "./anchor";
import { colorFor, initials, timeAgo } from "./util";
import "./styles.css";

const POPOVER_WIDTH = 320;
const DEEP_LINK_KEY = "mettle-comments:open-thread";
const MAX_STATE_CHARS = 2000;

// The address to send people back to: path + query + hash, minus our own #mc-thread link.
function currentUrl() {
  const hash = window.location.hash.startsWith("#mc-thread-") ? "" : window.location.hash;
  return window.location.pathname + window.location.search + hash;
}

function pathAndQuery(url) {
  return (url || "").split("#")[0];
}

function captureState(getState) {
  if (!getState) return undefined;
  try {
    const state = getState();
    if (state === undefined) return undefined;
    if (JSON.stringify(state).length > MAX_STATE_CHARS) {
      console.warn(`Mettle Comments: getState() returned more than ${MAX_STATE_CHARS} characters; not saved.`);
      return undefined;
    }
    return state;
  } catch (e) {
    console.warn("Mettle Comments: getState() failed", e);
    return undefined;
  }
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const hasState = (thread) => thread.anchor.state !== undefined && thread.anchor.state !== null;

// Where a thread's pin goes right now. A pin only shows on its component: if the
// component isn't on screen (filtered out, closed drawer, other tab, removed), the
// thread is "hidden" and listed in Threads instead of floating somewhere else.
function locate(thread) {
  const pos = resolveAnchor(thread.anchor);
  if (pos.detached) return { ...pos, detached: false, hidden: true };
  return pos;
}

function isTyping(target) {
  return Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"]'));
}

const isOurs = (el) => Boolean(el?.closest?.("[data-mettle-ui]"));

/**
 * Drop-in team commenting layer. Render it once, anywhere in your app.
 *
 * Comments, sign-in and live updates run on Supabase. Only invited, signed-in
 * teammates can see and write comments.
 *
 * @param {string} supabaseUrl Supabase project URL.
 * @param {string} supabaseKey Supabase publishable key.
 * @param {string} [project] Keeps this site's comments apart from other sites that use the
 *   same Supabase project. Defaults to the site's host (e.g. "my-prototype.vercel.app"); pass
 *   the same value on several addresses (e.g. localhost and live) to share their comments.
 * @param {string} [page] Key that groups comments within a project; defaults to location.pathname.
 * @param {() => any} [getState] Return the UI state needed to see what's being commented on
 *   (e.g. { drawer: "filters" }). Saved with each new comment; keep it small and JSON-safe.
 * @param {(state: any) => void | Promise<void>} [restoreState] Put the UI back into a saved
 *   state (open the drawer, select the tab…) before a comment is shown.
 * @param {(url: string) => void} [onNavigate] Navigate to a comment on another page with your
 *   router. Defaults to a normal page load.
 */
export function MettleComments({ supabaseUrl, supabaseKey, project, page, getState, restoreState, onNavigate }) {
  const api = useMemo(() => createSupabaseApi(supabaseUrl, supabaseKey), [supabaseUrl, supabaseKey]);
  const [path, setPath] = useState(window.location.pathname);
  const pageKey = page ?? path;
  // Latest callbacks without re-running effects on every render.
  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  const projectKey = project ?? window.location.host;

  const [user, setUser] = useState(null); // { id, name, email } once signed in
  const [authReady, setAuthReady] = useState(false);
  const [threads, setThreads] = useState([]);
  const [placing, setPlacing] = useState(false);
  const [hover, setHover] = useState(null);
  const [draft, setDraft] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [panelScope, setPanelScope] = useState("page"); // "page" | "all"
  const [dialog, setDialog] = useState(null); // "signin" | "profile" | "invite"
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState(null);
  const [, setLayoutTick] = useState(0);
  const [members, setMembers] = useState([]);
  const [presencePeople, setPresencePeople] = useState([]); // everyone connected to the project
  const [viewers, setViewers] = useState([]); // teammates on this site address right now
  const [reads, setReads] = useState(null); // Map(threadId -> last read ms); null = not tracked
  const [seenBefore, setSeenBefore] = useState(null); // { threadId, at }: read time when the open thread was opened
  const presenceRef = useRef(null);
  const deepLinked = useRef(false);

  const upsert = useCallback((thread) => {
    setThreads((ts) => {
      const i = ts.findIndex((t) => t.id === thread.id);
      if (i === -1) return [...ts, thread];
      const copy = ts.slice();
      copy[i] = thread;
      return copy;
    });
  }, []);

  const fail = useCallback((err) => setError(err.message || String(err)), []);

  // Sign-in state. Sign-in links land back on this page and are picked up here.
  useEffect(() => {
    let alive = true;
    const load = async (authUser) => {
      if (!authUser) {
        if (alive) {
          setUser(null);
          setAuthReady(true);
        }
        return;
      }
      const profile = await api.getProfile(authUser.id).catch(() => null);
      if (!alive) return;
      setUser((prev) =>
        prev && prev.id === authUser.id && prev.name === (profile?.name || prev.name)
          ? prev
          : { id: authUser.id, email: authUser.email, name: profile?.name || authUser.email.split("@")[0] },
      );
      setAuthReady(true);
    };
    api.auth.currentUser().then(load);
    const off = api.auth.onChange(load);
    return () => {
      alive = false;
      off();
    };
  }, [api]);

  // Follow in-app navigation (router changes, back/forward) so pins match the page.
  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    const interval = setInterval(sync, 500);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
      clearInterval(interval);
    };
  }, []);

  // Remember a thread opened from an email link across the sign-in redirect.
  useEffect(() => {
    const match = window.location.hash.match(/^#mc-thread-([\w-]+)$/);
    if (match) {
      try {
        sessionStorage.setItem(DEEP_LINK_KEY, match[1]);
      } catch {
        /* ignore */
      }
    }
  }, []);

  const userId = user?.id;

  // Load comments + live updates from other contributors (signed-in only).
  useEffect(() => {
    if (!userId) {
      setThreads([]);
      return;
    }
    let cancelled = false;
    const refresh = () =>
      api.list(projectKey).then((t) => !cancelled && setThreads(t)).catch((e) => !cancelled && fail(e));
    refresh();
    const unsubscribe = api.subscribe(
      (event) => {
        if (event.type === "thread" && event.thread.project === projectKey) upsert(event.thread);
        if (event.type === "delete") setThreads((ts) => ts.filter((t) => t.id !== event.id));
        if (event.type === "reload") refresh();
      },
      {
        onOpen: () => {
          setConnected(true);
          refresh();
        },
        onError: () => setConnected(false),
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [api, projectKey, upsert, fail, userId]);

  // Presence: who else is on this site address right now, on any page (shown in the toolbar).
  const userName = user?.name;
  useEffect(() => {
    if (!userId) {
      setViewers([]);
      return;
    }
    const presence = api.presence(projectKey, { id: userId, name: userName, origin: window.location.origin, page: pageKey }, (people) => {
      setPresencePeople(people);
    });
    presenceRef.current = presence;
    return () => {
      presence.leave();
      presenceRef.current = null;
    };
    // Re-join only when the person or project changes; page and name changes are updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, projectKey, userId]);

  useEffect(() => {
    presenceRef.current?.update({ page: pageKey, name: userName });
  }, [pageKey, userName]);
  useEffect(() => {
    const origin = window.location.origin;
    setViewers(
      presencePeople
        .filter((p) => p.id !== userId)
        .map((p) => {
          const here = p.places.filter((place) => place.origin === origin);
          if (!here.length) return null;
          // Prefer the tab on your page, if they have one.
          const place = here.find((h) => h.page === pageKey) || here[here.length - 1];
          return { id: p.id, name: p.name, page: place.page, samePage: place.page === pageKey };
        })
        .filter(Boolean)
        .sort((a, b) => Number(b.samePage) - Number(a.samePage)),
    );
  }, [presencePeople, userId, pageKey]);

  // Teammates who can be @mentioned.
  const refreshMembers = useCallback(() => {
    api.listMembers().then(setMembers).catch(() => {});
  }, [api]);

  useEffect(() => {
    if (userId) refreshMembers();
    else setMembers([]);
  }, [userId, refreshMembers]);

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Re-measure pins when the page layout changes.
  useEffect(() => {
    let raf = 0;
    const bump = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setLayoutTick((t) => t + 1));
    };
    window.addEventListener("resize", bump);
    const ro = new ResizeObserver(bump);
    ro.observe(document.body);
    const interval = setInterval(bump, 1500);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", bump);
      ro.disconnect();
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(t);
  }, [error]);

  const requireUser = useCallback(
    (action) => {
      if (user) return action(user);
      setDialog("signin");
    },
    [user],
  );

  const togglePlacing = useCallback(() => {
    requireUser(() => {
      setDraft(null);
      setOpenId(null);
      setPlacing((p) => !p);
    });
  }, [requireUser]);

  // While placing: highlight the hovered element, and turn the next click into a draft.
  useEffect(() => {
    if (!placing) return;
    const root = document.documentElement;
    root.classList.add("mc-placing");

    const onMove = (e) => {
      const el = e.target;
      if (isOurs(el) || el === document.body || el === root) return setHover(null);
      const r = el.getBoundingClientRect();
      setHover({ x: r.left, y: r.top, w: r.width, h: r.height, label: describeElement(el) });
    };
    const block = (e) => {
      if (!isOurs(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onClick = (e) => {
      if (isOurs(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      setDraft({ anchor: { ...makeAnchor(e.target, e.clientX, e.clientY), url: currentUrl(), state: captureState(getStateRef.current) } });
      setPlacing(false);
      setHover(null);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPlacing(false);
        setHover(null);
      }
    };
    const onScroll = () => setHover(null);

    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("mousedown", block, true);
    document.addEventListener("pointerdown", block, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      root.classList.remove("mc-placing");
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("mousedown", block, true);
      document.removeEventListener("pointerdown", block, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [placing]);

  // Global shortcuts: C to comment, Escape to close.
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || dialog) return;
      if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        togglePlacing();
      } else if (e.key === "Escape") {
        setOpenId(null);
        setDraft(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [togglePlacing, dialog]);

  // Clicking anywhere outside Mettle Comments closes the open thread. A new
  // comment closes too, unless something has been typed in it.
  useEffect(() => {
    if (placing || (!openId && !draft)) return;
    const onDown = (e) => {
      if (isOurs(e.target)) return;
      if (draft) {
        const typed = document.querySelector("[data-mettle-ui] .mc-pop textarea")?.value.trim();
        if (!typed) setDraft(null);
      } else {
        setOpenId(null);
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [placing, openId, draft]);

  // threads holds the whole project; pins and numbers are per page.
  const allSorted = useMemo(() => [...threads].sort((a, b) => a.createdAt - b.createdAt), [threads]);
  const sorted = useMemo(() => allSorted.filter((t) => t.page === pageKey), [allSorted, pageKey]);
  const numberOf = useMemo(() => {
    const counters = new Map();
    const map = new Map();
    for (const t of allSorted) {
      const n = (counters.get(t.page) || 0) + 1;
      counters.set(t.page, n);
      map.set(t.id, n);
    }
    return map;
  }, [allSorted]);
  const openCount = sorted.filter((t) => !t.resolved).length;
  const allOpenCount = allSorted.filter((t) => !t.resolved).length;
  const visible = sorted.filter((t) => showResolved || !t.resolved || t.id === openId);
  const openThread = sorted.find((t) => t.id === openId) || null;

  // "New": someone else commented since you last opened the thread.
  const isUnread = (thread) => {
    if (!reads || !userId) return false;
    let latest = 0;
    for (const c of thread.comments) if (c.author.id !== userId && c.createdAt > latest) latest = c.createdAt;
    if (!latest) return false;
    const read = reads.get(thread.id);
    return read === undefined || read < latest;
  };
  const anyUnread = allSorted.some(isUnread);

  // Load read markers for this person.
  useEffect(() => {
    if (!userId) {
      setReads(null);
      return;
    }
    let alive = true;
    api.listReads().then((map) => alive && setReads(map));
    return () => {
      alive = false;
    };
  }, [api, userId]);

  // Opening a thread marks it read (and again if new replies arrive while it's open).
  // The "New" labels inside it stay until it's closed.
  const readsReady = reads !== null;
  const openLength = openThread?.comments.length;
  useEffect(() => {
    if (!openId) {
      setSeenBefore(null);
      return;
    }
    if (!readsReady) return;
    setSeenBefore((prev) => (prev?.threadId === openId ? prev : { threadId: openId, at: reads.get(openId) ?? 0 }));
    api.markRead(openId).then((at) => {
      if (at) setReads((m) => new Map(m).set(openId, at));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, openId, openLength, readsReady]);

  const markAllRead = (list) => {
    for (const t of list.filter(isUnread)) {
      api.markRead(t.id).then((at) => {
        if (at) setReads((m) => new Map(m).set(t.id, at));
      });
    }
  };

  // Actions ---------------------------------------------------------------
  const postThread = async (body, mentions) => {
    try {
      const thread = await api.create({ project: projectKey, page: pageKey, anchor: draft.anchor, body, mentions });
      upsert(thread);
      setDraft(null);
      setOpenId(thread.id);
    } catch (e) {
      fail(e);
    }
  };

  const reply = (threadId, body, mentions) =>
    requireUser(async () => {
      try {
        upsert(await api.reply(threadId, body, mentions));
      } catch (e) {
        fail(e);
      }
    });

  const setResolved = (thread, resolved) =>
    requireUser(async (u) => {
      try {
        upsert(await api.setResolved(thread.id, resolved, u));
        if (resolved && !showResolved) setOpenId(null);
      } catch (e) {
        fail(e);
      }
    });

  const deleteThread = async (thread) => {
    if (!window.confirm("Delete this thread and all its replies?")) return;
    try {
      await api.deleteThread(thread.id);
      setThreads((ts) => ts.filter((t) => t.id !== thread.id));
      setOpenId(null);
    } catch (e) {
      fail(e);
    }
  };

  const deleteComment = async (thread, comment) => {
    try {
      upsert(await api.deleteComment(thread.id, comment.id));
    } catch (e) {
      fail(e);
    }
  };

  // Show what a comment is about: restore saved UI state and open closed sections.
  const reveal = async (thread) => {
    if (hasState(thread) && restoreState) {
      try {
        await restoreState(thread.anchor.state);
      } catch (e) {
        console.warn("Mettle Comments: restoreState() failed", e);
      }
    }
    revealAnchor(thread.anchor);
    await nextFrame();
    await nextFrame();
    setLayoutTick((t) => t + 1);
  };

  const goToThread = (thread) => {
    const url = thread.anchor.url || thread.page;
    try {
      sessionStorage.setItem(DEEP_LINK_KEY, thread.id);
    } catch {
      /* ignore */
    }
    if (onNavigate) {
      deepLinked.current = false;
      onNavigate(url);
    } else {
      window.location.assign(url);
    }
  };

  const focusThread = async (thread) => {
    setDraft(null);
    // On another page (or the same page with a different query): go there first.
    const target = pathAndQuery(thread.anchor.url) || thread.page;
    if (thread.page !== pageKey || (thread.anchor.url && target !== window.location.pathname + window.location.search)) {
      goToThread(thread);
      return;
    }
    if (locate(thread).hidden) await reveal(thread);
    setOpenId(thread.id);
    const { y } = resolveAnchor(thread.anchor);
    window.scrollTo({ top: Math.max(0, y - window.innerHeight / 3), behavior: "smooth" });
  };

  // Links from notification emails (#mc-thread-<id>) open that thread.
  useEffect(() => {
    if (deepLinked.current) return;
    let wanted = null;
    try {
      wanted = sessionStorage.getItem(DEEP_LINK_KEY);
    } catch {
      /* ignore */
    }
    const thread = wanted && sorted.find((t) => t.id === wanted);
    if (!thread) return;
    try {
      sessionStorage.removeItem(DEEP_LINK_KEY);
    } catch {
      /* ignore */
    }
    deepLinked.current = true;
    setTimeout(() => focusThread(thread), 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted]);

  const saveName = async (name) => {
    try {
      await api.saveName(user.id, name);
      setUser({ ...user, name });
      setDialog(null);
      refreshMembers();
    } catch (e) {
      fail(e);
    }
  };

  const signOut = async () => {
    setDialog(null);
    setPanelOpen(false);
    setOpenId(null);
    setDraft(null);
    setPlacing(false);
    await api.auth.signOut();
  };

  // Render ----------------------------------------------------------------
  // Keep popovers clear of the side panel when it is open.
  const docWidth = document.documentElement.clientWidth - (panelOpen ? 372 : 0);

  const ui = (
    <div data-mettle-ui className="mc-root">
      <div className="mc-layer">
        {visible.map((thread) => {
          const pos = locate(thread);
          if (pos.hidden) return null; // e.g. inside a closed drawer: listed in Threads instead
          const author = thread.comments[0]?.author;
          return (
            <button
              key={thread.id}
              className={`mc-pin${thread.resolved ? " is-resolved" : ""}${thread.id === openId ? " is-open" : ""}${isUnread(thread) ? " is-unread" : ""}`}
              style={{ left: pos.x, top: pos.y, "--mc-color": colorFor(author?.id) }}
              onClick={() => (openId === thread.id ? setOpenId(null) : focusThread(thread))}
              title={`#${numberOf.get(thread.id)} · ${author?.name}`}
            >
              <span>{thread.resolved ? <IconCheck size={14} stroke={3} /> : initials(author?.name)}</span>
              {thread.comments.length > 1 && <em>{thread.comments.length}</em>}
            </button>
          );
        })}

        {draft && (
          <>
            <span
              className="mc-pin is-draft"
              style={{ left: draft.anchor.pageX, top: draft.anchor.pageY, "--mc-color": colorFor(user?.id) }}
            >
              <span><IconPlus size={14} stroke={3} /></span>
            </span>
            <Popover x={draft.anchor.pageX} y={draft.anchor.pageY} docWidth={docWidth}>
              <div className="mc-pop-head">
                <span className="mc-muted">New comment on {draft.anchor.label}</span>
                <button className="mc-icon" onClick={() => setDraft(null)} aria-label="Cancel"><IconX /></button>
              </div>
              <Composer
                autoFocus
                placeholder="Leave a comment… Type @ to mention someone"
                submitLabel="Post"
                onSubmit={postThread}
                onCancel={() => setDraft(null)}
                members={members}
                selfId={user?.id}
                onMentionStart={refreshMembers}
              />
            </Popover>
          </>
        )}

        {openThread && !draft && (() => {
          const pos = locate(openThread);
          return (
            <Popover x={pos.x} y={pos.y} docWidth={docWidth}>
              <ThreadView
                thread={openThread}
                newSince={seenBefore?.threadId === openThread.id ? seenBefore.at : null}
                number={numberOf.get(openThread.id)}
                user={user}
                members={members}
                membersById={membersById}
                onMentionStart={refreshMembers}
                hidden={pos.hidden}
                onReveal={() => reveal(openThread)}
                onClose={() => setOpenId(null)}
                onReply={(body, mentions) => reply(openThread.id, body, mentions)}
                onResolve={(r) => setResolved(openThread, r)}
                onDeleteThread={() => deleteThread(openThread)}
                onDeleteComment={(c) => deleteComment(openThread, c)}
              />
            </Popover>
          );
        })()}
      </div>

      {placing && (
        <>
          {hover && (
            <div className="mc-hover" style={{ left: hover.x, top: hover.y, width: hover.w, height: hover.h }}>
              <span>{hover.label}</span>
            </div>
          )}
          <div className="mc-banner">Click anything to comment on it · <kbd>Esc</kbd> to cancel</div>
        </>
      )}

      {panelOpen && (() => {
        // "All pages": this page first, then the others alphabetically, so each page's threads sit together.
        const scoped =
          panelScope === "all"
            ? [...allSorted].sort((a, b) =>
                a.page === b.page
                  ? a.createdAt - b.createdAt
                  : a.page === pageKey ? -1 : b.page === pageKey ? 1 : a.page.localeCompare(b.page),
              )
            : sorted;
        const list = scoped.filter((t) => showResolved || !t.resolved);
        const resolvedCount = (panelScope === "all" ? allSorted : sorted).filter((t) => t.resolved).length;
        let lastPage = null;
        return (
          <aside className="mc-panel">
            <header>
              <strong>Comments</strong>
              <button className="mc-icon" onClick={() => setPanelOpen(false)} aria-label="Close"><IconX /></button>
            </header>
            <div className="mc-tabs" role="tablist">
              <button role="tab" aria-selected={panelScope === "page"} className={panelScope === "page" ? "is-on" : ""} onClick={() => setPanelScope("page")}>
                This page <span>{openCount}</span>
              </button>
              <button role="tab" aria-selected={panelScope === "all"} className={panelScope === "all" ? "is-on" : ""} onClick={() => setPanelScope("all")}>
                All pages <span>{allOpenCount}</span>
              </button>
            </div>
            <div className="mc-toggle">
              <label>
                <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
                Show resolved ({resolvedCount})
              </label>
              {list.some(isUnread) && (
                <button className="mc-link" onClick={() => markAllRead(list)}>Mark all read</button>
              )}
            </div>
            <ul>
              {list.map((thread) => {
                const first = thread.comments[0];
                const last = thread.comments[thread.comments.length - 1];
                const elsewhere = thread.page !== pageKey;
                const hidden = !elsewhere && locate(thread).hidden;
                const heading = panelScope === "all" && thread.page !== lastPage ? thread.page : null;
                lastPage = thread.page;
                return (
                  <li key={thread.id}>
                    {heading && (
                      <div className="mc-page-heading">
                        {heading}
                        {heading === pageKey && <span className="mc-muted"> · this page</span>}
                      </div>
                    )}
                    <button className={thread.id === openId ? "is-active" : ""} onClick={() => focusThread(thread)}>
                      <div className="mc-row">
                        <Avatar author={first.author} />
                        <strong>{first.author.name}</strong>
                        <span className="mc-muted">#{numberOf.get(thread.id)} · {timeAgo(last.createdAt)}</span>
                        {isUnread(thread) && <span className="mc-badge mc-new">New</span>}
                        {thread.resolved && <span className="mc-badge">Resolved</span>}
                      </div>
                      <p className={isUnread(thread) ? "is-unread" : ""}>{first.body}</p>
                      <div className="mc-meta">
                        {thread.comments.length > 1 && (
                          <span>{thread.comments.length - 1} {thread.comments.length === 2 ? "reply" : "replies"}</span>
                        )}
                        {hidden && <span className="mc-goto"><IconEye size={13} /> Hidden on this view · click to show</span>}
                      </div>
                    </button>
                  </li>
                );
              })}
              {list.length === 0 && (
                <li className="mc-empty">
                  {panelScope === "all" ? "No comments in this project yet." : "No comments on this page yet."} Press <kbd>C</kbd> and click anywhere on the page.
                </li>
              )}
            </ul>
          </aside>
        );
      })()}

      <div className="mc-toolbar">
        {user ? (
          <>
            <button className={`mc-tool${placing ? " is-on" : ""}`} onClick={togglePlacing} title="Add a comment (C)">
              {placing ? <IconX /> : <IconMessagePlus />}
              {placing ? "Cancel" : "Comment"}
            </button>
            <button className={`mc-tool${panelOpen ? " is-on" : ""}`} onClick={() => setPanelOpen((p) => !p)} title="All comments on this page">
              <IconMessages />
              Threads <span className="mc-count">{openCount}</span>
              {anyUnread && <i className="mc-unread-dot" aria-label="New comments" />}
            </button>
            <button className="mc-tool mc-tool-icon" onClick={() => setDialog("invite")} title="Invite a teammate" aria-label="Invite a teammate">
              <IconUserPlus />
            </button>
            {viewers.length > 0 && (
              <div
                className="mc-viewers"
                title={viewers.map((v) => `${v.name} · ${v.samePage ? "on this page" : `on ${v.page}`}`).join("\n")}
                aria-label={`Also here: ${viewers.map((v) => `${v.name}, ${v.samePage ? "on this page" : `on ${v.page}`}`).join("; ")}`}
              >
                {viewers.slice(0, 3).map((v) => (
                  <Avatar key={v.id} author={v} />
                ))}
                {viewers.length > 3 && <span className="mc-avatar mc-more">+{viewers.length - 3}</span>}
              </div>
            )}
            <button className="mc-me" onClick={() => setDialog("profile")} title={`${user.name} · ${user.email}`}>
              <Avatar author={user} />
              {!connected && <i className="mc-offline" title="Reconnecting…" />}
            </button>
          </>
        ) : (
          authReady && (
            <button className="mc-tool" onClick={() => setDialog("signin")} title="Sign in to see and leave comments">
              <IconLogin />
              Sign in to comment
            </button>
          )
        )}
      </div>

      {dialog === "signin" && <SignInDialog onSend={(email) => api.auth.sendLink(email)} onClose={() => setDialog(null)} />}
      {dialog === "invite" && user && <InviteDialog onInvite={(email) => api.invite(email)} onClose={() => setDialog(null)} />}
      {dialog === "profile" && user && (
        <ProfileDialog user={user} onSave={saveName} onSignOut={signOut} onClose={() => setDialog(null)} />
      )}

      {error && <div className="mc-toast" role="alert">{error}</div>}
    </div>
  );

  return createPortal(ui, document.body);
}

// Pieces -------------------------------------------------------------------

function Avatar({ author }) {
  return (
    <span className="mc-avatar" style={{ "--mc-color": colorFor(author?.id) }}>
      {initials(author?.name)}
    </span>
  );
}

function Popover({ x, y, docWidth, children }) {
  const right = window.scrollX + docWidth - 8;
  let left = x + 24;
  if (left + POPOVER_WIDTH > right) left = x - 16 - POPOVER_WIDTH; // flip to the left of the pin
  left = Math.max(window.scrollX + 8, Math.min(left, right - POPOVER_WIDTH));
  return (
    <div className="mc-pop" style={{ left, top: Math.max(8, y - 20), width: POPOVER_WIDTH }}>
      {children}
    </div>
  );
}

function ThreadView({ thread, number, newSince, user, members, membersById, onMentionStart, hidden, onReveal, onClose, onReply, onResolve, onDeleteThread, onDeleteComment }) {
  const listRef = useRef(null);
  const owner = thread.comments[0]?.author;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [thread.comments.length]);

  return (
    <>
      <div className="mc-pop-head">
        <span className="mc-muted">#{number} · {thread.anchor.label}</span>
        <div className="mc-actions">
          <button
            className={`mc-icon${thread.resolved ? " is-on" : ""}`}
            onClick={() => onResolve(!thread.resolved)}
            title={thread.resolved ? "Reopen" : "Resolve"}
          ><IconCheck /></button>
          {user && (thread.createdBy === user.id || (!thread.createdBy && owner?.id === user.id)) && (
            <button className="mc-icon" onClick={onDeleteThread} title="Delete thread"><IconTrash /></button>
          )}
          <button className="mc-icon" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
      </div>
      {hidden && (
        <div className="mc-note">
          What this comment is on isn't showing right now: it may be in a closed drawer, another tab or filter, or
          it may have changed.{" "}
          <button className="mc-inline-link" onClick={onReveal}>Try to show it</button>
        </div>
      )}
      {thread.resolved && (
        <div className="mc-note">Resolved{thread.resolvedBy ? ` by ${thread.resolvedBy.name}` : ""}</div>
      )}
      <ol className="mc-comments" ref={listRef}>
        {thread.comments.map((c, i) => (
          <li key={c.id}>
            <div className="mc-row">
              <Avatar author={c.author} />
              <strong>{c.author.name}</strong>
              <span className="mc-muted">{timeAgo(c.createdAt)}</span>
              {newSince !== null && newSince !== undefined && c.author.id !== user?.id && c.createdAt > newSince && (
                <span className="mc-badge mc-new">New</span>
              )}
              {i > 0 && user && c.author.id === user.id && (
                <button className="mc-link" onClick={() => onDeleteComment(c)}>Delete</button>
              )}
            </div>
            <CommentBody body={c.body} mentions={c.mentions} membersById={membersById} />
          </li>
        ))}
      </ol>
      <Composer
        key={thread.id}
        placeholder="Reply… Type @ to mention someone"
        submitLabel="Reply"
        onSubmit={onReply}
        members={members}
        selfId={user?.id}
        onMentionStart={onMentionStart}
      />
    </>
  );
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Highlights the @names this comment mentions.
function CommentBody({ body, mentions, membersById }) {
  const names = (mentions || []).map((id) => membersById?.get(id)?.name).filter(Boolean);
  if (names.length === 0) return <p>{body}</p>;
  const pattern = new RegExp(
    `(${names.map((n) => `@${escapeRegExp(n)}`).sort((a, b) => b.length - a.length).join("|")})`,
    "g",
  );
  return (
    <p>
      {body.split(pattern).map((part, i) => (i % 2 ? <span key={i} className="mc-mention">{part}</span> : part))}
    </p>
  );
}

function Composer({ placeholder, submitLabel, onSubmit, onCancel, autoFocus, members = [], selfId, onMentionStart }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState([]);
  const [query, setQuery] = useState(null); // { start, q } while typing "@name"
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);

  const matches = query
    ? members.filter((m) => m.id !== selfId && m.name.toLowerCase().includes(query.q.toLowerCase())).slice(0, 6)
    : [];

  const updateQuery = (value, caret) => {
    const m = value.slice(0, caret).match(/(^|\s)@([^\s@]{0,30})$/);
    if (m) {
      if (!query) onMentionStart?.();
      setQuery({ start: caret - m[2].length - 1, q: m[2] });
      setIndex(0);
    } else if (query) {
      setQuery(null);
    }
  };

  const choose = (member) => {
    const el = inputRef.current;
    const caret = el.selectionStart;
    const insert = `@${member.name} `;
    setText(text.slice(0, query.start) + insert + text.slice(caret));
    setPicked((p) => (p.some((x) => x.id === member.id) ? p : [...p, member]));
    setQuery(null);
    const pos = query.start + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    const mentions = picked.filter((m) => body.includes(`@${m.name}`)).map((m) => m.id);
    setBusy(true);
    try {
      await onSubmit(body, mentions);
      setText("");
      setPicked([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mc-composer">
      {query && (
        <ul className="mc-mentions" role="listbox">
          {matches.map((m, i) => (
            <li key={m.id}>
              <button
                type="button"
                role="option"
                aria-selected={i === index}
                className={i === index ? "is-active" : ""}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(m);
                }}
                onMouseEnter={() => setIndex(i)}
              >
                <Avatar author={m} />
                {m.name}
              </button>
            </li>
          ))}
          {matches.length === 0 && (
            <li className="mc-mentions-empty">
              {members.length <= 1 ? "Teammates appear here once they've set their name." : "No matching teammates"}
            </li>
          )}
        </ul>
      )}
      <textarea
        ref={inputRef}
        autoFocus={autoFocus}
        rows={2}
        value={text}
        maxLength={5000}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          updateQuery(e.target.value, e.target.selectionStart);
        }}
        onSelect={(e) => updateQuery(e.target.value, e.target.selectionStart)}
        onBlur={() => setQuery(null)}
        onKeyDown={(e) => {
          if (query && matches.length > 0) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setIndex((i) => (i + step + matches.length) % matches.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              choose(matches[index]);
              return;
            }
          }
          if (query && e.key === "Escape") {
            e.stopPropagation();
            setQuery(null);
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape" && onCancel) {
            e.stopPropagation();
            onCancel();
          }
        }}
      />
      <div className="mc-composer-foot">
        <span className="mc-muted">@ to mention · Enter to send</span>
        <button className="mc-primary" disabled={!text.trim() || busy} onClick={submit}>{submitLabel}</button>
      </div>
    </div>
  );
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function Dialog({ title, children, onClose, onSubmit }) {
  return (
    <div className="mc-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="mc-dialog"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
      >
        <h2>{title}</h2>
        {children}
      </form>
    </div>
  );
}

// Shared by sign-in and invite: one email field, then a "sent" confirmation.
function EmailDialog({ title, intro, submitLabel, sentText, action, onClose }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState({ busy: false, error: null, sent: null });
  const trimmed = email.trim();
  const valid = EMAIL_RE.test(trimmed);

  const submit = async () => {
    if (!valid || state.busy) return;
    setState({ busy: true, error: null, sent: null });
    try {
      const result = await action(trimmed);
      setState({ busy: false, error: null, sent: sentText(trimmed, result) });
    } catch (e) {
      setState({ busy: false, error: e.message || String(e), sent: null });
    }
  };

  if (state.sent) {
    return (
      <Dialog title={title} onClose={onClose} onSubmit={onClose}>
        <p className="mc-muted">{state.sent}</p>
        <div className="mc-dialog-foot">
          <button type="submit" className="mc-primary" autoFocus>Done</button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={title} onClose={onClose} onSubmit={submit}>
      <p className="mc-muted">{intro}</p>
      <label className="mc-field">
        <span>Email</span>
        <input autoFocus type="email" value={email} maxLength={200} placeholder="name@example.com" onChange={(e) => setEmail(e.target.value)} />
        {state.error && <small className="mc-error">{state.error}</small>}
      </label>
      <div className="mc-dialog-foot">
        <button type="button" className="mc-link" onClick={onClose}>Cancel</button>
        <button type="submit" className="mc-primary" disabled={!valid || state.busy}>
          {state.busy ? "Sending…" : submitLabel}
        </button>
      </div>
    </Dialog>
  );
}

function SignInDialog({ onSend, onClose }) {
  return (
    <EmailDialog
      title="Sign in to comment"
      intro="Enter the email you were invited with. We'll send you a one-time sign-in link."
      submitLabel="Send link"
      sentText={(email) => `Check ${email} for a sign-in link. Open it in this browser to start commenting.`}
      action={onSend}
      onClose={onClose}
    />
  );
}

function InviteDialog({ onInvite, onClose }) {
  return (
    <EmailDialog
      title="Invite a teammate"
      intro="They'll get an email with a link to join. Once in, they can comment and be @mentioned."
      submitLabel="Send invite"
      sentText={(email, result) =>
        result?.alreadyMember
          ? `${email} already has access. They can sign in with that email.`
          : `Invite sent to ${email}.`
      }
      action={onInvite}
      onClose={onClose}
    />
  );
}

function ProfileDialog({ user, onSave, onSignOut, onClose }) {
  const [name, setName] = useState(user.name);
  const trimmed = name.trim();
  return (
    <Dialog title="Your profile" onClose={onClose} onSubmit={() => trimmed && onSave(trimmed)}>
      <label className="mc-field">
        <span>Name</span>
        <input autoFocus value={name} maxLength={60} placeholder="Your name" onChange={(e) => setName(e.target.value)} />
        <small className="mc-muted">Shown next to your comments and in @mentions.</small>
      </label>
      <div className="mc-field">
        <span>Email</span>
        <div className="mc-static">{user.email}</div>
        <small className="mc-muted">@mention emails go here. Teammates can't see it.</small>
      </div>
      <div className="mc-dialog-foot">
        <button type="button" className="mc-link mc-signout" onClick={onSignOut}>Sign out</button>
        <button type="button" className="mc-link" onClick={onClose}>Cancel</button>
        <button type="submit" className="mc-primary" disabled={!trimmed}>Save</button>
      </div>
    </Dialog>
  );
}
