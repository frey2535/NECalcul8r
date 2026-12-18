import { invokeEdgeFunction } from "./edgeFunctionClient";
import { daysFromNow, httpError, todayISODate } from "./localDb";
import { requireSupabase } from "./supabaseClient";
import { isSignedOutError, signedOutError, sessionRecoveryError, withAuthTimeout } from "../lib/authRecovery";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function makeInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  const cryptoApi = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function activeEntitlement(entitlement) {
  if (!entitlement || entitlement.status !== "active") return false;
  if (!entitlement.expires_at) return true;
  return new Date(entitlement.expires_at).getTime() >= Date.now();
}

function entitlementMetadata(entitlement) {
  const metadata = entitlement?.metadata;
  return metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : {};
}

function positiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const PLAN_LIMITS = {
  free: 5,
  individual_6_15: 15,
  individual_16_25: 25,
  individual_26_35: 35,
  individual_36_plus: null,
  company_0_10: null,
  company_11_20: null,
  company_unlimited: null,
  owner_full_access: null,
};

const PLAN_TABLES = {
  free: false,
};
const KNOWN_PLAN_KEYS = new Set(Object.keys(PLAN_LIMITS));

function planKeyForEntitlement(entitlement) {
  const metadata = entitlementMetadata(entitlement);
  if (KNOWN_PLAN_KEYS.has(metadata.plan_key)) return metadata.plan_key;
  if (KNOWN_PLAN_KEYS.has(metadata.calculator_tier_id)) return metadata.calculator_tier_id;
  if (entitlement.source === "owner_grant" || entitlement.access_type === "permanent") return "owner_full_access";
  if (entitlement.org_id || String(metadata.customer_tier_id || "").startsWith("company")) return "company_unlimited";
  return "individual_36_plus";
}

function entitlementScore(entitlement) {
  const planKey = planKeyForEntitlement(entitlement);
  const limit = PLAN_LIMITS[planKey];
  if (limit == null) return 1000;
  return Number(limit) || 0;
}

function mostPermissiveEntitlement(entitlements) {
  return [...entitlements]
    .filter(activeEntitlement)
    .sort((a, b) => {
      const scoreDiff = entitlementScore(b) - entitlementScore(a);
      if (scoreDiff) return scoreDiff;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    })[0];
}

function applyEntitlement(profile, entitlements = []) {
  if (profile.access_status === "disabled") return profile;
  const entitlement = mostPermissiveEntitlement(entitlements);
  if (!entitlement) return profile;
  const metadata = entitlementMetadata(entitlement);
  const planKey = planKeyForEntitlement(entitlement);
  const calculatorLimit = PLAN_LIMITS[planKey];
  const hasNecTables = PLAN_TABLES[planKey] ?? true;
  return {
    ...profile,
    access_type: entitlement.access_type || profile.access_type,
    access_status: "active",
    subscription_status: entitlement.subscription_status || profile.subscription_status || "active",
    purchase_source: entitlement.source || profile.purchase_source,
    trial_end_date: entitlement.expires_at ? entitlement.expires_at.slice(0, 10) : profile.trial_end_date,
    plan_key: planKey,
    customer_tier_id: metadata.customer_tier_id || profile.customer_tier_id || null,
    calculator_tier_id: metadata.calculator_tier_id || planKey,
    calculator_limit: calculatorLimit == null ? null : positiveNumber(metadata.calculator_limit) ?? calculatorLimit,
    has_nec_tables: Boolean(metadata.has_nec_tables ?? hasNecTables),
    can_export_complete_reports: Boolean(metadata.can_export_complete_reports ?? hasNecTables),
    company_seat_limit: positiveNumber(metadata.company_seat_limit),
    seat_limit: positiveNumber(metadata.seat_limit) ?? positiveNumber(entitlement.seats) ?? positiveNumber(profile.seat_limit),
  };
}

async function getOrgByInvite(client, inviteCode) {
  const code = String(inviteCode || "").trim().toUpperCase();
  if (!code) return null;
  const { data, error } = await client.rpc("organization_by_invite", { code });
  if (error) throw error;
  return Array.isArray(data) ? data[0] || null : data;
}

async function createOrganization(client, organizationName) {
  const name = String(organizationName || "").trim();
  if (!name) return null;
  const { data, error } = await client
    .from("organizations")
    .insert({
      name,
      invite_code: makeInviteCode(),
      access_status: "trial",
      purchase_source: "manual",
      seat_limit: 1,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

function abortedError(signal) {
  return Boolean(signal?.aborted);
}

function isMissingSchema(error) {
  return error?.code === "PGRST202" || /could not find the function|schema cache/i.test(error?.message || "");
}

function mappedSessionProfile(payload) {
  if (!payload || payload.profile == null) return null;
  return mapProfile(applyEntitlement(payload.profile, payload.entitlements || []), payload.org);
}

async function sessionProfileFromEdge(signal) {
  try {
    const payload = await invokeEdgeFunction("get-session-profile", {}, { signal });
    return { found: true, profile: mappedSessionProfile(payload) };
  } catch (error) {
    if (abortedError(signal) || error?.name === "AbortError") throw error;
    if (/not deployed/i.test(error?.message || "")) return { found: false };
    return { found: false };
  }
}

async function sessionProfileFromRpc(client, signal) {
  const { data, error } = await withSignal(client.rpc("session_profile"), signal);
  if (error) {
    if (isMissingSchema(error)) return { found: false };
    throw error;
  }
  return { found: true, profile: mappedSessionProfile(data) };
}

function withSignal(query, signal) {
  if (signal && typeof query.abortSignal === "function") return query.abortSignal(signal);
  return query;
}

async function existingProfileFromTables(client, authUser, signal) {
  const { data: profile, error } = await withSignal(
    client.from("profiles").select("*").eq("id", authUser.id),
    signal,
  ).maybeSingle();
  if (error) throw error;
  if (!profile) return null;

  let org = null;
  if (profile.org_id) {
    const { data: orgData, error: orgError } = await withSignal(
      client.from("organizations").select("*").eq("id", profile.org_id),
      signal,
    ).maybeSingle();
    if (orgError) throw orgError;
    org = orgData;
  }

  const entitlementFilters = [`profile_id.eq.${authUser.id}`];
  if (profile.org_id) entitlementFilters.push(`org_id.eq.${profile.org_id}`);
  const { data: entitlements = [], error: entitlementError } = await withSignal(
    client.from("entitlements").select("*").or(entitlementFilters.join(",")).order("created_at", { ascending: false }),
    signal,
  );
  if (entitlementError) throw entitlementError;

  return mapProfile(applyEntitlement(profile, entitlements || []), org);
}

async function profileFor(authUser, signal) {
  const client = requireSupabase();
  const edge = await sessionProfileFromEdge(signal);
  if (edge.found) {
    if (edge.profile) return edge.profile;
  } else {
    const rpc = await sessionProfileFromRpc(client, signal);
    if (rpc.found) {
      if (rpc.profile) return rpc.profile;
    } else {
      const existing = await existingProfileFromTables(client, authUser, signal);
      if (existing) return existing;
    }
  }

  const metadata = authUser.user_metadata || {};
  const createdByRpc = await completeRegistrationProfile(client, {
    organizationName: metadata.organization_name,
    inviteCode: metadata.invite_code,
    signal,
  });
  if (createdByRpc) {
    let createdOrg = null;
    if (createdByRpc.org_id) {
      const { data: orgData, error: orgError } = await withSignal(
        client.from("organizations").select("*").eq("id", createdByRpc.org_id),
        signal,
      ).maybeSingle();
      if (orgError) throw orgError;
      createdOrg = orgData;
    }
    return mapProfile(createdByRpc, createdOrg);
  }

  const profilePayload = await buildProfilePayload(client, authUser, {
    organizationName: metadata.organization_name,
    inviteCode: metadata.invite_code,
  });
  const { data: created, error: createError } = await withSignal(
    client.from("profiles").insert(profilePayload).select("*"),
    signal,
  ).single();
  if (createError) throw createError;

  let createdOrg = null;
  if (created.org_id) {
    const { data: orgData, error: orgError } = await withSignal(
      client.from("organizations").select("*").eq("id", created.org_id),
      signal,
    ).maybeSingle();
    if (orgError) throw orgError;
    createdOrg = orgData;
  }
  return mapProfile(created, createdOrg);
}

function mapProfile(profile, org) {
  const orgRole = profile.org_role || (profile.org_id ? "member" : "individual");
  return {
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name || String(profile.email || "").split("@")[0],
    role: profile.role || "user",
    org_id: profile.org_id || null,
    org_name: org?.name || null,
    org_role: orgRole,
    invite_code: orgRole === "owner" ? org?.invite_code || null : null,
    access_type: profile.access_type || "trial",
    access_status: profile.access_status || "trial",
    trial_start_date: profile.trial_start_date,
    trial_end_date: profile.trial_end_date,
    purchase_source: profile.purchase_source || "manual",
    subscription_status: profile.subscription_status || null,
    plan_key: profile.plan_key || null,
    customer_tier_id: profile.customer_tier_id || null,
    calculator_tier_id: profile.calculator_tier_id || null,
    calculator_limit: positiveNumber(profile.calculator_limit),
    has_nec_tables: Boolean(profile.has_nec_tables),
    can_export_complete_reports: Boolean(profile.can_export_complete_reports),
    company_seat_limit: positiveNumber(profile.company_seat_limit),
    seat_limit: positiveNumber(profile.seat_limit),
    is_platform_admin: Boolean(profile.is_platform_admin),
    created_date: profile.created_date || profile.created_at,
    updated_date: profile.updated_date || profile.updated_at,
  };
}

async function buildProfilePayload(client, authUser, { organizationName, inviteCode }) {
  const invitedOrg = await getOrgByInvite(client, inviteCode);
  const createdOrg = invitedOrg ? null : await createOrganization(client, organizationName);
  const org = invitedOrg || createdOrg;
  const isOwner = Boolean(createdOrg);
  return {
    id: authUser.id,
    email: normalizeEmail(authUser.email),
    full_name: normalizeEmail(authUser.email).split("@")[0],
    org_id: org?.id || null,
    org_role: isOwner ? "owner" : org ? "member" : "individual",
    role: "user",
    access_type: "trial",
    access_status: "trial",
    trial_start_date: todayISODate(),
    trial_end_date: daysFromNow(30),
    purchase_source: "manual",
    subscription_status: null,
  };
}

async function completeRegistrationProfile(client, { organizationName, inviteCode, signal }) {
  const query = withSignal(client.rpc("complete_registration_profile", {
    organization_name: String(organizationName || "").trim() || null,
    invite_code: String(inviteCode || "").trim().toUpperCase() || null,
  }), signal);
  const { data, error } = await query;
  if (!error) return data;
  if (error.code === "PGRST202" || /complete_registration_profile/i.test(error.message || "")) {
    return null;
  }
  throw error;
}

async function verifiedProfile(authUser, signal) {
  try {
    return await profileFor(authUser, signal);
  } catch (error) {
    if (error?.type === "session_recovery") throw error;
    // The credentials/session were verified. A database or entitlement failure must not
    // masquerade as bad credentials, and must never grant access on incomplete data.
    throw sessionRecoveryError(error, "Signed in, but account details could not load. Retry connection.");
  }
}

export const supabaseAuth = {
  async me() {
    return withAuthTimeout(async (signal) => {
      const client = requireSupabase();
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) {
        if (isSignedOutError(sessionError)) throw signedOutError();
        throw sessionRecoveryError(sessionError);
      }
      if (!sessionData?.session) throw signedOutError();

      const authUser = sessionData.session.user;
      if (!authUser) throw signedOutError();
      return verifiedProfile(authUser, signal);
    });
  },

  async loginViaEmailPassword(email, password) {
    const client = requireSupabase();
    const { data, error } = await withAuthTimeout((signal) => client.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    }));
    if (error) throw error;
    if (!data?.user || !data?.session) throw signedOutError();
    return withAuthTimeout((signal) => verifiedProfile(data.user, signal));
  },

  async register({ email, password, organizationName, inviteCode }) {
    const client = requireSupabase();
    const normalized = normalizeEmail(email);
    if (!normalized || !password) throw httpError("Email and password are required");
    if (password.length < 6) throw httpError("Password must be at least 6 characters");

    const { data, error } = await client.auth.signUp({
      email: normalized,
      password,
      options: {
        data: {
          organization_name: String(organizationName || "").trim() || null,
          invite_code: String(inviteCode || "").trim().toUpperCase() || null,
        },
      },
    });
    if (error) throw error;
    if (!data?.user) throw httpError("Registration did not return a user.");

    if (!data.session) {
      return {
        access_token: null,
        pendingEmailConfirmation: true,
        user: {
          email: normalized,
        },
      };
    }

    const createdByRpc = await completeRegistrationProfile(client, { organizationName, inviteCode });
    if (!createdByRpc) {
      const profile = await buildProfilePayload(client, data.user, { organizationName, inviteCode });
      const { error: profileError } = await client.from("profiles").insert(profile);
      if (profileError && profileError.code !== "23505") throw profileError;
    }

    return {
      access_token: data.session?.access_token || null,
      user: await profileFor(data.user),
    };
  },

  async resetPasswordRequest(email) {
    const client = requireSupabase();
    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await client.auth.resetPasswordForEmail(normalizeEmail(email), { redirectTo });
    if (error) throw error;
    return { ok: true };
  },

  async resetPassword({ newPassword }) {
    if (!newPassword || newPassword.length < 6) {
      throw httpError("Password must be at least 6 characters");
    }
    const client = requireSupabase();
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return { ok: true };
  },

  async deleteAccount() {
    const client = requireSupabase();
    const data = await invokeEdgeFunction("delete-account", {});
    await client.auth.signOut().catch(() => undefined);
    if (typeof window !== "undefined") window.location.href = "/landing";
    return data || { ok: true };
  },

  setToken() {
    // Supabase persists its own session; this keeps the existing auth facade compatible.
  },

  async logout(redirectUrl) {
    const client = requireSupabase();
    await client.auth.signOut();
    if (typeof window !== "undefined") {
      window.location.href = typeof redirectUrl === "string" && redirectUrl.startsWith("/")
        ? redirectUrl
        : "/landing";
    }
  },

  redirectToLogin() {
    if (typeof window !== "undefined") window.location.href = "/login";
  },

  loginWithProvider() {
    throw httpError("Google sign-in is not configured for this app.");
  },
};
