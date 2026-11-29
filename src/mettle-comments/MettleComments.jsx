import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconLogin, IconMessagePlus, IconMessages, IconPlus, IconTrash, IconUserPlus, IconX } from "@tabler/icons-react";
import { createSupabaseApi } from "./supabaseApi";
import { makeAnchor, resolveAnchor, describeElement } from "./anchor";
import { colorFor, initials, timeAgo } from "./util";
import "./styles.css";

const POPOVER_WIDTH = 320;
const DEEP_LINK_KEY = "mettle-comments:open-thread";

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
 */
export function MettleComments({ supabaseUrl, supabaseKey, project, page }) {
  const api = useMemo(() => createSupabaseApi(supabaseUrl, supabaseKey), [supabaseUrl, supabaseKey]);
  const pageKey = page ?? window.location.pathname;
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
  const [dialog, setDialog] = useState(null); // "signin" | "profile" | "invite"
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState(null);
  const [, setLayoutTick] = useState(0);
  const [members, setMembers] = useState([]);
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
      api.list(projectKey, pageKey).then((t) => !cancelled && setThreads(t)).catch((e) => !cancelled && fail(e));
    refresh();
    const unsubscribe = api.subscribe(
      (event) => {
        if (event.type === "thread" && event.thread.project === projectKey && event.thread.page === pageKey) upsert(event.thread);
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
  }, [api, projectKey, pageKey, upsert, fail, userId]);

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
      setDraft({ anchor: makeAnchor(e.target, e.clientX, e.clientY) });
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

  const sorted = useMemo(() => [...threads].sort((a, b) => a.createdAt - b.createdAt), [threads]);
  const numberOf = useMemo(() => new Map(sorted.map((t, i) => [t.id, i + 1])), [sorted]);
  const openCount = sorted.filter((t) => !t.resolved).length;
  const visible = sorted.filter((t) => showResolved || !t.resolved || t.id === openId);
  const openThread = sorted.find((t) => t.id === openId) || null;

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

  const focusThread = (thread) => {
    setDraft(null);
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
    const thread = wanted && threads.find((t) => t.id === wanted);
    if (!thread) return;
    try {
      sessionStorage.removeItem(DEEP_LINK_KEY);
    } catch {
      /* ignore */
    }
    deepLinked.current = true;
    setTimeout(() => focusThread(thread), 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads]);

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
          const pos = resolveAnchor(thread.anchor);
          const author = thread.comments[0]?.author;
          return (
            <button
              key={thread.id}
              className={`mc-pin${thread.resolved ? " is-resolved" : ""}${thread.id === openId ? " is-open" : ""}${pos.detached ? " is-detached" : ""}`}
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
          const pos = resolveAnchor(openThread.anchor);
          return (
            <Popover x={pos.x} y={pos.y} docWidth={docWidth}>
              <ThreadView
                thread={openThread}
                number={numberOf.get(openThread.id)}
                user={user}
                members={members}
                membersById={membersById}
                onMentionStart={refreshMembers}
                detached={pos.detached}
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

      {panelOpen && (
        <aside className="mc-panel">
          <header>
            <div>
              <strong>Comments</strong>
              <span className="mc-muted"> · {openCount} open</span>
            </div>
            <button className="mc-icon" onClick={() => setPanelOpen(false)} aria-label="Close"><IconX /></button>
          </header>
          <label className="mc-toggle">
            <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
            Show resolved ({sorted.length - openCount})
          </label>
          <ul>
            {sorted.filter((t) => showResolved || !t.resolved).map((thread) => {
              const first = thread.comments[0];
              const last = thread.comments[thread.comments.length - 1];
              return (
                <li key={thread.id}>
                  <button className={thread.id === openId ? "is-active" : ""} onClick={() => focusThread(thread)}>
                    <div className="mc-row">
                      <Avatar author={first.author} />
                      <strong>{first.author.name}</strong>
                      <span className="mc-muted">#{numberOf.get(thread.id)} · {timeAgo(last.createdAt)}</span>
                      {thread.resolved && <span className="mc-badge">Resolved</span>}
                    </div>
                    <p>{first.body}</p>
                    {thread.comments.length > 1 && (
                      <span className="mc-muted">{thread.comments.length - 1} {thread.comments.length === 2 ? "reply" : "replies"}</span>
                    )}
                  </button>
                </li>
              );
            })}
            {sorted.length === 0 && <li className="mc-empty">No comments yet. Press <kbd>C</kbd> and click anywhere on the page.</li>}
          </ul>
        </aside>
      )}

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
            </button>
            <button className="mc-tool mc-tool-icon" onClick={() => setDialog("invite")} title="Invite a teammate" aria-label="Invite a teammate">
              <IconUserPlus />
            </button>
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

function ThreadView({ thread, number, user, members, membersById, onMentionStart, detached, onClose, onReply, onResolve, onDeleteThread, onDeleteComment }) {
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
      {detached && <div className="mc-note">The element this was pinned to has changed. Shown at its original spot.</div>}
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
