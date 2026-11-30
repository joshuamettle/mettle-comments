// Mettle Comments data layer: Supabase database, Realtime and Auth.
// Tables and access rules: supabase/schema.sql, mentions.sql and auth.sql.
import { createClient } from "@supabase/supabase-js";

const THREAD_SELECT =
  "id, project, origin, page, anchor, resolved, resolved_by, created_by, created_at, comments(id, author_id, author_name, body, mentions, created_at)";

function toThread(row) {
  return {
    id: row.id,
    project: row.project,
    origin: row.origin,
    page: row.page,
    anchor: row.anchor,
    resolved: row.resolved,
    resolvedBy: row.resolved_by,
    createdBy: row.created_by,
    createdAt: Date.parse(row.created_at),
    comments: (row.comments || [])
      .map((c) => ({
        id: c.id,
        author: { id: c.author_id, name: c.author_name },
        body: c.body,
        mentions: c.mentions || [],
        createdAt: Date.parse(c.created_at),
      }))
      .sort((a, b) => a.createdAt - b.createdAt),
  };
}

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

function friendlyAuthError(error) {
  const msg = error?.message || "";
  if (/signups? not allowed|otp_disabled|user not found/i.test(msg) || error?.code === "otp_disabled") {
    return "That email hasn't been invited yet. Ask a teammate to invite you.";
  }
  if (/rate limit|too many/i.test(msg)) return "Too many sign-in emails were sent. Please wait a few minutes and try again.";
  return msg || "Something went wrong.";
}

export function createSupabaseApi(url, key) {
  const db = createClient(url, key);

  async function getThread(id) {
    const row = check(await db.from("threads").select(THREAD_SELECT).eq("id", id).maybeSingle());
    return row ? toThread(row) : null;
  }

  return {
    auth: {
      async currentUser() {
        const { data } = await db.auth.getSession();
        return data.session?.user ?? null;
      },
      onChange(callback) {
        const { data } = db.auth.onAuthStateChange((_event, session) => callback(session?.user ?? null));
        return () => data.subscription.unsubscribe();
      },
      // Sends a one-time sign-in link. Only invited people can sign in.
      async sendLink(email) {
        const { error } = await db.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + window.location.pathname },
        });
        if (error) throw new Error(friendlyAuthError(error));
      },
      async signOut() {
        await db.auth.signOut();
      },
    },

    async getProfile(id) {
      return check(await db.from("profiles").select("id, name").eq("id", id).maybeSingle());
    },

    async saveName(id, name) {
      check(await db.from("profiles").update({ name }).eq("id", id));
    },

    // Teammates who can be @mentioned. Emails are never readable from the browser.
    async listMembers() {
      return check(await db.from("profiles").select("id, name").order("name"));
    },

    async invite(email) {
      const { data, error } = await db.functions.invoke("invite-member", { body: { email } });
      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        throw new Error(detail?.error || error.message);
      }
      return data;
    },

    // Every thread in the project, across all pages.
    async list(project) {
      const rows = check(await db.from("threads").select(THREAD_SELECT).eq("project", project).order("created_at"));
      return rows.map(toThread).filter((t) => t.comments.length > 0);
    },

    async create({ project, page, anchor, body, mentions = [] }) {
      const id = check(
        await db.rpc("create_thread", {
          p_project: project,
          p_origin: window.location.origin,
          p_page: page,
          p_anchor: anchor,
          p_body: body,
          p_mentions: mentions,
        }),
      );
      return getThread(id);
    },

    // Author is filled in by the database from the signed-in user.
    async reply(threadId, body, mentions = []) {
      check(await db.from("comments").insert({ thread_id: threadId, body, mentions }));
      return getThread(threadId);
    },

    async setResolved(threadId, resolved, user) {
      check(
        await db
          .from("threads")
          .update({ resolved, resolved_by: resolved && user ? { id: user.id, name: user.name } : null })
          .eq("id", threadId),
      );
      return getThread(threadId);
    },

    async deleteThread(threadId) {
      const rows = check(await db.from("threads").delete().eq("id", threadId).select("id"));
      if (!rows.length) throw new Error("Only the person who started a thread can delete it.");
    },

    async deleteComment(threadId, commentId) {
      const rows = check(await db.from("comments").delete().eq("id", commentId).select("id"));
      if (!rows.length) throw new Error("You can only delete your own comments.");
      return getThread(threadId);
    },

    // When this person last read each thread: Map(threadId -> ms). Returns null if
    // read tracking isn't set up in the database yet (supabase/reads.sql).
    async listReads() {
      const { data, error } = await db.from("thread_reads").select("thread_id, read_at");
      if (error) return null;
      return new Map(data.map((r) => [r.thread_id, Date.parse(r.read_at)]));
    },

    async markRead(threadId) {
      const { data, error } = await db.rpc("mark_thread_read", { p_thread: threadId });
      if (error) return null;
      return Date.parse(data);
    },

    // Who else is here right now. Joins a live channel for the project, shares
    // { id, name, origin, page } and calls onChange with everyone connected (one entry per
    // person, however many tabs they have open). Nothing is stored.
    presence(project, me, onChange) {
      const channel = db.channel(`presence:${project}`, { config: { presence: { key: me.id } } });
      let current = { id: me.id, name: me.name, origin: me.origin, page: me.page };
      const emit = () => {
        const people = Object.entries(channel.presenceState()).map(([id, metas]) => ({
          id,
          name: metas[metas.length - 1]?.name,
          // One entry per tab: where each tab is (site address + page).
          places: metas.map((m) => ({ origin: m.origin, page: m.page })),
        }));
        onChange(people);
      };
      channel
        .on("presence", { event: "sync" }, emit)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") channel.track(current);
        });
      return {
        update(changes) {
          current = { ...current, ...changes };
          channel.track(current);
        },
        leave() {
          db.removeChannel(channel);
        },
      };
    },

    // Any change to a thread or its comments refetches that thread so every
    // viewer gets the same complete shape the widget renders.
    subscribe(onEvent, { onOpen, onError } = {}) {
      const pending = new Map();
      const refresh = (threadId) => {
        clearTimeout(pending.get(threadId));
        pending.set(
          threadId,
          setTimeout(async () => {
            pending.delete(threadId);
            try {
              const thread = await getThread(threadId);
              if (thread && thread.comments.length > 0) onEvent({ type: "thread", thread });
              else if (!thread) onEvent({ type: "delete", id: threadId });
            } catch {
              /* next change or reconnect will catch up */
            }
          }, 60),
        );
      };

      const channel = db
        .channel("mettle-comments")
        .on("postgres_changes", { event: "*", schema: "public", table: "threads" }, (p) => {
          if (p.eventType === "DELETE") onEvent({ type: "delete", id: p.old.id });
          else refresh(p.new.id);
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, (p) => {
          const threadId = p.eventType === "DELETE" ? p.old.thread_id : p.new.thread_id;
          // With access rules on, deletes only carry the comment id: reload the page's threads.
          if (threadId) refresh(threadId);
          else onEvent({ type: "reload" });
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") onOpen?.();
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") onError?.();
        });

      return () => {
        pending.forEach(clearTimeout);
        db.removeChannel(channel);
      };
    },
  };
}
