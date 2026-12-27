import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SECRET_KEY_SUPABASE") ?? "";
if (!PROJECT_ID || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing FIREBASE_PROJECT_ID, SUPABASE_URL or Supabase service-role secret");
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const firebaseKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
type User = { uid: string; email: string; admin: boolean };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const clean = (v: unknown, max = 80) => typeof v === "string" ? v.trim().slice(0, max) : "";

async function authenticate(req: Request): Promise<User> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("AUTH_REQUIRED");
  const { payload } = await jwtVerify(token, firebaseKeys, {
    issuer: `https://securetoken.google.com/${PROJECT_ID}`,
    audience: PROJECT_ID,
  });
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("INVALID_TOKEN");
  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email.toLowerCase().trim() : "",
    admin: payload.admin === true || payload.soulxAdmin === true,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST_REQUIRED" }, 405);
  try {
    const user = await authenticate(req);
    const body = await req.json().catch(() => ({}));
    const action = clean(body.action, 40);

    if (action === "health") return json({ ok: true, service: "rapid-handler", uid: user.uid });

    if (action === "register-account") {
      if (!user.email) return json({ ok: false, error: "VERIFIED_EMAIL_REQUIRED" }, 403);
      const { data, error } = await db.rpc("soulx_register_account", {
        p_uid: user.uid, p_email: user.email,
        p_username: clean(body.username, 24).toLowerCase(),
        p_display_name: clean(body.displayName, 60),
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "username-search") {
      const q = clean(body.query, 24).toLowerCase().replace(/^@/, "");
      if (q.length < 3) return json({ ok: true, users: [] });
      const { data, error } = await db.from("soulx_profiles")
        .select("uid,username,display_name,photo_url,about")
        .eq("discoverable", true).ilike("username", `${q}%`).neq("uid", user.uid)
        .limit(20);
      if (error) throw error;
      return json({ ok: true, users: data ?? [] });
    }

    if (action === "send-message") {
      const conversationId = clean(body.conversationId, 100);
      const text = clean(body.text, 5000);
      if (!conversationId || (!text && !body.mediaUrl)) return json({ ok: false, error: "MESSAGE_REQUIRED" }, 400);
      const { data: member, error: memberErr } = await db.from("soulx_conversation_members")
        .select("conversation_id").eq("conversation_id", conversationId).eq("uid", user.uid).maybeSingle();
      if (memberErr) throw memberErr;
      if (!member) return json({ ok: false, error: "NOT_A_MEMBER" }, 403);
      const { data, error } = await db.from("soulx_messages").insert({
        conversation_id: conversationId, sender_uid: user.uid,
        body: text, media_url: clean(body.mediaUrl, 1500) || null,
        message_type: clean(body.messageType, 20) || "text",
      }).select("id,conversation_id,sender_uid,body,media_url,message_type,created_at").single();
      if (error) throw error;
      return json({ ok: true, message: data });
    }

    if (action === "set-account-policy") {
      if (!user.admin) return json({ ok: false, error: "ADMIN_REQUIRED" }, 403);
      const limit = Number(body.defaultLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) return json({ ok: false, error: "LIMIT_MUST_BE_1_TO_20" }, 400);
      const email = clean(body.email, 254).toLowerCase();
      const emailLimit = body.emailLimit == null ? null : Number(body.emailLimit);
      if (email && emailLimit !== null && (!Number.isInteger(emailLimit) || emailLimit < 0 || emailLimit > 20)) return json({ ok: false, error: "INVALID_EMAIL_LIMIT" }, 400);
      const { error } = await db.from("soulx_account_policy").upsert({
        id: 1, default_limit: limit, updated_by: user.uid, updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      if (email) {
        const { error: overrideError } = await db.from("soulx_email_policy").upsert({
          email, account_limit: emailLimit, updated_by: user.uid, updated_at: new Date().toISOString(),
        });
        if (overrideError) throw overrideError;
      }
      return json({ ok: true, defaultLimit: limit, email: email || null, emailLimit });
    }

    if (action === "get-account-policy") {
      const { data: base, error } = await db.from("soulx_account_policy").select("default_limit").eq("id", 1).maybeSingle();
      if (error) throw error;
      return json({ ok: true, defaultLimit: base?.default_limit ?? 2 });
    }

    return json({ ok: false, error: "UNKNOWN_ACTION" }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "INTERNAL_ERROR";
    const status = msg === "AUTH_REQUIRED" || msg === "INVALID_TOKEN" ? 401 : 500;
    console.error("rapid-handler:", msg);
    return json({ ok: false, error: status === 401 ? msg : "SERVER_ERROR" }, status);
  }
});
