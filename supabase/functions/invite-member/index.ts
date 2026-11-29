// Supabase Edge Function: a signed-in teammate invites someone by email.
// Supabase Auth sends the invite email (through the SMTP settings, e.g. a Google account).
//
// Secrets (Edge Functions -> Secrets):
//   SITE_URL  where Mettle Comments lives, e.g. https://mettle-comments.vercel.app
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_INVITES_PER_DAY = 20;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Only signed-in teammates can invite.
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await admin.auth.getUser(token);
  const inviter = auth?.user;
  if (!inviter) return json({ error: "Sign in to invite teammates." }, 401);

  const { email: raw } = await req.json().catch(() => ({}));
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: "Enter a valid email address." }, 400);

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("invites")
    .select("id", { count: "exact", head: true })
    .eq("invited_by", inviter.id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_INVITES_PER_DAY) {
    return json({ error: `You can send up to ${MAX_INVITES_PER_DAY} invites a day.` }, 429);
  }

  const siteUrl = (Deno.env.get("SITE_URL") || "").replace(/\/$/, "");
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: siteUrl || undefined,
    data: { invited_by: inviter.id },
  });
  if (error) {
    if (/already (been )?registered|already exists/i.test(error.message)) {
      return json({ ok: true, alreadyMember: true });
    }
    console.error("Invite failed", error.message);
    return json({ error: `Couldn't send the invite: ${error.message}` }, 400);
  }

  await admin.from("invites").insert({ email, invited_by: inviter.id });
  return json({ ok: true });
});
