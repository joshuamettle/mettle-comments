// Supabase Edge Function: emails people who were @mentioned in a comment.
// Called by the comments_notify_mentions database trigger (see mentions.sql).
//
// Sends through a Google Workspace / Gmail account over SMTP (port 465).
//
// Secrets (Edge Functions -> Secrets):
//   SMTP_USER   the Google account to send from, e.g. you@yourcompany.com
//   SMTP_PASS   an app password for that account (not its normal password)
//   SITE_URL    fallback for links when a thread has no recorded site
// Optional: SMTP_HOST (default smtp.gmail.com), MAIL_FROM_NAME (default "Mettle Comments")
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { comment_id } = await req.json().catch(() => ({}));
  if (typeof comment_id !== "string") return json({ error: "comment_id required" }, 400);

  const user = Deno.env.get("SMTP_USER");
  const pass = Deno.env.get("SMTP_PASS");
  const siteUrl = (Deno.env.get("SITE_URL") || "http://localhost:5173").replace(/\/$/, "");
  if (!user || !pass) return json({ error: "SMTP_USER and SMTP_PASS must be set" }, 500);
  const fromName = (Deno.env.get("MAIL_FROM_NAME") || "Mettle Comments").replace(/["<>]/g, "");
  const from = `"${fromName}" <${user}>`;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Claim the comment: only the first call for a comment gets a row back,
  // so repeated calls can never send the same emails twice.
  const { data: comment, error } = await db
    .from("comments")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", comment_id)
    .is("notified_at", null)
    .select("id, thread_id, author_id, author_name, body, mentions")
    .maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!comment) return json({ sent: 0, reason: "already notified or not found" });

  const ids = (comment.mentions as string[]).filter((id) => id !== comment.author_id);
  if (ids.length === 0) return json({ sent: 0 });

  const [{ data: thread }, { data: profiles }] = await Promise.all([
    db.from("threads").select("page, anchor, origin").eq("id", comment.thread_id).single(),
    db.from("profiles").select("id, name").in("id", ids),
  ]);

  // Emails come from each person's sign-in, never from the browser.
  const members: { name: string; email: string }[] = [];
  for (const profile of profiles ?? []) {
    const { data } = await db.auth.admin.getUserById(profile.id);
    if (data?.user?.email) members.push({ name: profile.name, email: data.user.email });
  }

  // Link back to the site the thread was left on; fall back to SITE_URL.
  const origin = /^https?:\/\/[^/\s]+$/.test(thread?.origin ?? "") ? thread!.origin : siteUrl;
  const link = `${origin}${thread?.page ?? "/"}#mc-thread-${comment.thread_id}`;
  const where = thread?.anchor?.label ? ` on ${thread.anchor.label}` : "";
  const results: { to: string; ok: boolean; error?: string }[] = [];
  const mailer = members.length
    ? nodemailer.createTransport({
        host: Deno.env.get("SMTP_HOST") || "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user, pass },
      })
    : null;

  for (const member of members) {
    const html = `
      <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#17171a;max-width:520px">
        <p style="margin:0 0 12px">Hi ${escapeHtml(member.name)},</p>
        <p style="margin:0 0 12px"><strong>${escapeHtml(comment.author_name)}</strong> mentioned you in a comment${escapeHtml(where)}:</p>
        <blockquote style="margin:0 0 20px;padding:12px 14px;background:#f4f4f6;border-radius:8px;white-space:pre-wrap">${escapeHtml(comment.body)}</blockquote>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#17171a;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Open the comment</a>
        <p style="margin:24px 0 0;color:#6b6b76;font-size:12px">Sent by Mettle Comments</p>
      </div>`;
    try {
      await mailer!.sendMail({
        from,
        to: member.email,
        subject: `${comment.author_name} mentioned you in a comment`,
        html,
        text: `${comment.author_name} mentioned you in a comment${where}:\n\n${comment.body}\n\nOpen it: ${link}`,
      });
      results.push({ to: member.email, ok: true });
    } catch (err) {
      results.push({ to: member.email, ok: false, error: String(err) });
    }
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length) console.error("Some mention emails failed", failed);
  return json({ sent: results.length - failed.length, failed: failed.length });
});
