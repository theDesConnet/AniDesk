import { AniLibriaParser } from "anixartjs/dist/utils/linkParser/anilibria";
import { KodikParser } from "anixartjs/dist/utils/linkParser/kodik";
import utils from "./utils";

export async function getEpisodePlayback(url, sourceName, preferredQuality) {
    let links;
    switch (sourceName) {
        case "Kodik":
            links = await KodikParser.getDirectLinks(url);
            break;
        case "Liberty":
        case "Libria":
            links = await utils.fallback(() => AniLibriaParser.getDirectLinks(url), 3);
            break;
        case "Sibnet": {
            const src = await utils.fallback(() => Sibnet.Parse(url), 3);
            links = src ? { unknown: [{ src }] } : null;
            break;
        }
    }

    const qualities = {};
    for (const [quality, variants] of Object.entries(links ?? {})) {
        const source = variants.find((variant) => variant.src);
        if (source) {
            const src = source.src.startsWith("//") ? `https:${source.src}` : source.src;
            if (URL.canParse(src)) qualities[quality] = { src };
        }
    }

    const quality = [String(preferredQuality), "720", ...Object.keys(qualities).reverse()]
        .find((option) => Object.hasOwn(qualities, option));
    return quality === undefined ? null : { qualities, quality, src: qualities[quality].src };
}
