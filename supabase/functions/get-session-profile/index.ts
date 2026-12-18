import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { requireUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const { client, user } = await requireUser(req);
    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) {
      return jsonResponse({ profile: null, org: null, entitlements: [] });
    }

    let org = null;
    if (profile.org_id) {
      const { data, error } = await client
        .from("organizations")
        .select("*")
        .eq("id", profile.org_id)
        .maybeSingle();
      if (error) throw error;
      org = data;
    }

    const filters = [`profile_id.eq.${user.id}`];
    if (profile.org_id) filters.push(`org_id.eq.${profile.org_id}`);
    const { data: entitlements = [], error: entitlementError } = await client
      .from("entitlements")
      .select("*")
      .or(filters.join(","))
      .order("created_at", { ascending: false });
    if (entitlementError) throw entitlementError;

    return jsonResponse({ profile, org, entitlements: entitlements || [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load session profile";
    const status = message === "Authentication required" ? 401 : 500;
    return jsonResponse({ error: message }, status);
  }
});
