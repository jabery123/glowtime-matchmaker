// Shared settings for the staging browser checks. Everything secret comes from environment
// variables; nothing is written to disk or printed. Refuses to run against anything but staging.
export const STAGING_REF = "hafrlbsrjbusxciaidjb";
const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};
export const APP_URL = process.env.APP_URL ?? "http://127.0.0.1:8080";
export const SUPABASE_URL = need("STAGING_SUPABASE_URL");
export const ANON_KEY = need("STAGING_ANON_KEY");
export const SERVICE_KEY = need("STAGING_SERVICE_ROLE_KEY");
export const DATABASE_URL = process.env.STAGING_DATABASE_URL; // booking check only
if (!SUPABASE_URL.includes(STAGING_REF))
  throw new Error("refusing: STAGING_SUPABASE_URL is not the staging project");
if (DATABASE_URL && !DATABASE_URL.includes(STAGING_REF))
  throw new Error("refusing: STAGING_DATABASE_URL is not the staging project");
