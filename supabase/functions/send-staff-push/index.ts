import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as webPushModule from "npm:web-push@3.6.7";

const webpush = webPushModule.default ?? webPushModule;
if (typeof webpush.setVapidDetails !== "function" || typeof webpush.sendNotification !== "function") {
  throw new Error("Web Push no está disponible en este runtime");
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authorization = request.headers.get("Authorization");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!authorization || !serviceKey || !supabaseUrl) return json({ error: "Configuración incompleta" }, 500);

  const db = createClient(supabaseUrl, serviceKey);
  const token = authorization.replace(/^Bearer\s+/i, "");
  const { data: userData, error: userError } = await db.auth.getUser(token);
  if (userError || !userData.user || userData.user.app_metadata?.role !== "Administrador") return json({ error: "No autorizado" }, 403);

  const body = await request.json().catch(() => ({})) as { alert_id?: string };
  if (!body.alert_id) return json({ error: "Falta alert_id" }, 400);
  const { data: alert, error: alertError } = await db.from("staff_alerts").select("id,target_role,target_user_ids,alert_mode,message,expires_at")
    .eq("id", body.alert_id).eq("created_by", userData.user.id).gt("expires_at", new Date().toISOString()).single();
  if (alertError || !alert) return json({ error: alertError?.message || "Alerta no encontrada" }, 404);

  const { data: pushConfig, error: pushConfigError } = await db
    .from("staff_push_config")
    .select("vapid_public_key,vapid_private_key,vapid_subject")
    .eq("id", true)
    .single();
  if (pushConfigError || !pushConfig) return json({ error: "VAPID no configurado" }, 503);
  webpush.setVapidDetails(
    pushConfig.vapid_subject,
    pushConfig.vapid_public_key,
    pushConfig.vapid_private_key,
  );

  if (alert.target_role === "Personas" && !alert.target_user_ids?.length) return json({ ok: true, delivered: 0, registered: 0 });
  let recipientsQuery = db.from("profiles").select("id").eq("active", true).in("role", ["Chofer", "Auxiliar"]);
  if (alert.target_role === "Personas") recipientsQuery = recipientsQuery.in("id", alert.target_user_ids);
  else if (alert.target_role !== "Todos") recipientsQuery = recipientsQuery.eq("role", alert.target_role);
  const { data: recipients, error: recipientsError } = await recipientsQuery;
  if (recipientsError) return json({ error: recipientsError.message }, 500);
  if (!recipients.length) return json({ ok: true, delivered: 0, registered: 0 });

  const subscriptionsQuery = db.from("staff_push_subscriptions").select("id,endpoint,p256dh,auth")
    .in("user_id", recipients.map(recipient => recipient.id));
  const { data: subscriptions, error: subscriptionsError } = await subscriptionsQuery;
  if (subscriptionsError) return json({ error: subscriptionsError.message }, 500);

  let delivered = 0;
  for (const subscription of subscriptions || []) {
    try {
      const ttl = Math.ceil((Date.parse(alert.expires_at) - Date.now()) / 1000);
      if (ttl <= 0) break;
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify({ title: "Alerta de administración", body: alert.message, tag: alert.id, alert_mode: alert.alert_mode }),
        { TTL: ttl, urgency: "high" },
      );
      delivered += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from("staff_push_subscriptions").delete().eq("id", subscription.id);
    }
  }
  return json({ ok: true, delivered, registered: subscriptions?.length || 0 });
});
