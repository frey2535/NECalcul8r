#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_REF = process.env.PROJECT_REF || "gqdxvctvufalunaaopyj";
const token = process.env.SUPABASE_ACCESS_TOKEN || "";
if (!token) {
  console.error("SUPABASE_ACCESS_TOKEN is required.");
  process.exit(1);
}
if (token.startsWith("eyJ")) {
  console.error("SUPABASE_ACCESS_TOKEN looks like a JWT. Use a Supabase Personal Access Token (sbp_).");
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(
  resolve(root, "supabase/migrations/20261218163000_fix_session_profile_rls.sql"),
  "utf8",
);

const terminateSql = `
select pg_terminate_backend(pid)
from pg_stat_activity
where datname = current_database()
  and pid <> pg_backend_pid()
  and backend_type = 'client backend'
  and usename in ('authenticator', 'anon', 'authenticated')
  and state in ('active', 'idle in transaction')
  and query_start < clock_timestamp() - interval '8 seconds'
  and query not ilike '%pg_stat_activity%'
  and query not ilike '%pg_terminate_backend%';
`.trim();

async function runQuery(query, label) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  const text = await response.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* keep text */ }
  if (!response.ok) {
    console.error(`${label} failed HTTP ${response.status}`);
    console.error(typeof body === "string" ? body : JSON.stringify(body, null, 2));
    throw new Error(`${label} failed`);
  }
  console.log(`${label} ok`);
  return body;
}

await runQuery(terminateSql, "terminate hung PostgREST backends");
await runQuery(migration, "apply session RLS fix");
const probe = await runQuery("select public.current_is_platform_admin() as is_admin;", "probe current_is_platform_admin");
console.log("probe", JSON.stringify(probe));
