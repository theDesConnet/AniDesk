import utils from "./utils";

export function getStreamFormat({ src, type }) {
    const mime = type?.split(";")[0].trim().toLowerCase();
    if (mime === "hls" || mime?.endsWith("mpegurl")) return "hls";
    if (mime === "mp4" || mime?.startsWith("video/") || mime?.startsWith("audio/")) return "native";

    const path = new URL(src).pathname.toLowerCase();
    if (path.endsWith(".m3u8")) return "hls";
    if (/\.(mp4|m4v|webm|mov|ogv|ogg)$/.test(path)) return "native";
    return "unknown";
}

export async function getEpisodePlayback(url, sourceName, preferredQuality, signal) {
    signal?.throwIfAborted();
    let links;
    switch (sourceName) {
        case "Kodik":
            links = await window.mediaParser.kodik(url);
            break;
        case "Liberty":
        case "Libria":
            links = await utils.fallback(() => window.mediaParser.libria(url), 3, signal);
            break;
        case "Sibnet":
            links = await window.mediaParser.sibnet(url);
            break;
    }
    signal?.throwIfAborted();

    const qualities = {};
    for (const [quality, variants] of Object.entries(links ?? {})) {
        const source = variants.find((variant) => variant.src);
        if (source) {
            const src = source.src.startsWith("//") ? `https:${source.src}` : source.src;
            if (URL.canParse(src)) qualities[quality] = { src, type: source.type };
        }
    }

    const quality = [String(preferredQuality), "720", ...Object.keys(qualities).reverse()]
        .find((option) => Object.hasOwn(qualities, option));
    return quality === undefined ? null : { qualities, quality, ...qualities[quality] };
}
