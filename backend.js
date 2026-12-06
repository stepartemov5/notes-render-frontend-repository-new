import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm";

const SUPABASE_URL = "https://rjbpuolxyufkbwkrccob.supabase.co";
const SUPABASE_KEY = "sb_publishable_VrZgxu2EQu15YLPGacvLNg_wYZ-FQLK";

function captureAuthError() {
    const query = new URLSearchParams(location.search);
    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const code = query.get("error") || hash.get("error");
    if (!code) {
        return null;
    }
    const description = query.get("error_description") || hash.get("error_description") || "";
    const errorCode = query.get("error_code") || hash.get("error_code") || "";
    ["error", "error_code", "error_description", "state", "sb"].forEach(key => query.delete(key));
    const rest = query.toString();
    history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : ""));
    return { code, errorCode, description };
}

export const authCallbackError = captureAuthError();

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
    }
});

export const app = supabase;
export const db = supabase;
