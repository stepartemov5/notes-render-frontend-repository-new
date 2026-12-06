import { supabase } from "./backend.js";
import { forgetUser } from "./database.js";

const YANDEX_PROVIDER = "custom:yandex";

function yandexAvatar(meta) {
    if (!meta.default_avatar_id || meta.is_avatar_empty) {
        return "";
    }

    return `https://avatars.yandex.net/get-yapic/${meta.default_avatar_id}/islands-200`;
}

function identityAvatar(user) {
    const identity = (user.identities || []).find(item => item.identity_data && item.identity_data.avatar_url);
    return identity ? identity.identity_data.avatar_url : "";
}

function mapUser(user) {
    if (!user) {
        return null;
    }

    const meta = user.user_metadata || {};
    return {
        uid: user.id,
        createdAt: user.created_at || "",
        email: user.email || meta.email || meta.default_email || "",
        displayName: meta.full_name || meta.name || meta.real_name || meta.display_name || meta.preferred_username || meta.login || "",
        photoURL: meta.avatar_url || meta.picture || identityAvatar(user) || yandexAvatar(meta)
    };
}

export async function login() {
    const { error } = await supabase.auth.signInWithOAuth({
        provider: YANDEX_PROVIDER,
        options: {
            redirectTo: location.origin + location.pathname
        }
    });

    if (error) {
        console.error("Не удалось войти через Яндекс. Ошибка", error);
        throw error;
    }

    await new Promise(() => {});
}

export async function logout() {
    const { data } = await supabase.auth.getSession();
    const uid = data && data.session ? data.session.user.id : null;

    const { error } = await supabase.auth.signOut({ scope: navigator.onLine ? "global" : "local" });

    if (error) {
        throw error;
    }

    if (uid) {
        await forgetUser(uid);
    }
}

export function onUserChanged(callback) {
    let lastId;

    supabase.auth.onAuthStateChange((event, session) => {
        const user = mapUser(session && session.user);
        const id = user ? user.uid : null;

        if (id === lastId) {
            return;
        }

        lastId = id;
        setTimeout(() => callback(user), 0);
    });
}
