export const lang = "ru";
export const locale = "ru-RU";

export function t(text, vars) {
    let result = String(text);

    if (vars) {
        result = result.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match));
    }

    return result;
}
