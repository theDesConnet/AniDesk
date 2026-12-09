<script>
    import Preloader from "../gui/Preloader.svelte";
    import { createEventDispatcher, onDestroy } from "svelte";
    import { getEpisodePlayback } from "../../episodePlayback.js";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import DropdownButton from "../buttons/DropdownButton.svelte";

    const dispatch = createEventDispatcher();

    export let args;
    export let showed;

    let currentDubberId,
        currentSourceId,
        currentSourceName,
        playingSettings,
        episodes;

    let dubberList = [];
    let playbackError = null;
    let selectionRequest = 0;
    let resolvingPlayback = false;
    let playbackLookup;
    let backgroundModal = document.querySelector(".modal-background");

    anixApi.episode.types(args.id).then((v) => {
        if (selectionRequest !== 0) return;
        const preferredDubberId = getPreferredDubberId(v.types);
        if (preferredDubberId !== null) {
            selectDubber(preferredDubberId);
        } else {
            episodes = { episodes: [] };
        }
        dubberList = v.types.map((x) => ({
            label: x.name,
            value: x.id,
            icon:
                x.icon == "" || !x.icon
                    ? "./assets/icons/defaultDubber.svg"
                    : x.icon,
            description: `${x.view_count} просмотров | ${x.episodes_count} эпизодов`,
        }));
    }).catch(() => {
        if (selectionRequest === 0) {
            episodes = { episodes: [] };
            playbackError = "Не удалось загрузить озвучки";
        }
    });

    let sourceList = {
        sources: [],
    };

    const playingSettingsRaw = localStorageWritable(
        "playingSettings",
        utils.playingDefaultSettings,
    );

    const unsubscribe = playingSettingsRaw.subscribe((value) => {
        playingSettings = value;
    });

    onDestroy(() => {
        selectionRequest++;
        playbackLookup?.abort();
        unsubscribe();
    });

    $: favoriteSourceName =
        utils.sourceValues.find((x) => x.value === playingSettings?.defaultSource)
            ?.label ?? null;

    function getPreferredDubberId(types) {
        if (!types.length) return null;
        if (!playingSettings?.rememberSelection) return types[0].id;

        const rememberedDubber =
            types.find((x) => x.id == playingSettings?.lastDubberId) ??
            types.find((x) => x.name == playingSettings?.lastDubberName);

        return rememberedDubber?.id ?? types[0].id;
    }

    function getPreferredSource(sources) {
        if (!sources.length) return null;

        if (playingSettings?.rememberSelection) {
            const rememberedSource =
                sources.find((x) => x.id == playingSettings?.lastSourceId) ??
                sources.find((x) => x.name == playingSettings?.lastSourceName);

            if (rememberedSource) {
                return rememberedSource;
            }
        }

        const matchedDefaultSource = sources.find(
            (x) => x.name == favoriteSourceName,
        );

        return matchedDefaultSource ?? sources[0];
    }

    async function selectDubber(id) {
        const request = ++selectionRequest;
        playbackLookup?.abort();
        currentDubberId = id;
        currentSourceId = null;
        sourceList = { sources: [] };
        playbackError = null;
        resolvingPlayback = false;
        episodes = null;
        try {
            const result = await anixApi.episode.sources(args.id, id);
            if (request !== selectionRequest) return;
            if (!Array.isArray(result.sources)) throw new Error("Missing sources");
            sourceList = result;
            selectSource(getPreferredSource(result.sources)?.id ?? null);
        } catch {
            if (request !== selectionRequest) return;
            episodes = { episodes: [] };
            playbackError = "Не удалось загрузить источники";
        }
    }

    function selectSource(src) {
        selectionRequest++;
        playbackLookup?.abort();
        playbackError = null;
        resolvingPlayback = false;
        currentSourceId = src;
        currentSourceName = sourceList.sources.find((x) => x.id == src)?.name;
        episodes = getEpisodes();
    }

    function setTitle(title) {
        dispatch("setTitle", title);
    }

    async function getEpisodes() {
        if (!currentDubberId || !currentSourceId) {
            return { episodes: [] };
        }

        const source = sourceList.sources.find((item) => item.id === currentSourceId);
        const result = await anixApi.episode.episodes(
            args.id,
            currentDubberId,
            currentSourceId,
        );
        if (!Array.isArray(result.episodes)) throw new Error("Missing episodes");
        return {
            ...result,
            episodes: result.episodes.map((episode) => episode.source?.name ? episode : { ...episode, source }),
        };
    }
</script>

{#snippet baseCard(x, clickCallback)}
    <button class="base-card" onclick={clickCallback}>
        <div class="base-card-name">
            {x.name}
        </div>
        <div class="right-menu flex-row">
            {#if x.is_watched}
                <img src="./assets/icons/checkmark.svg" alt="check" />
            {/if}
        </div>
    </button>
{/snippet}

<div class="modal-title">
    <span class="title">Выбор эпизода</span>
    <div class="modal-buttons flex-row">
        <DropdownButton
            placeholder="Озвучка"
            bind:values={dubberList}
            value={currentDubberId}
            onChange={(e, v) => {
                selectDubber(v);
            }}
            height={35}
            width={280}
            outsideElement={backgroundModal}
        />
        <DropdownButton
            placeholder="Источник"
            values={sourceList.sources.map((x) => ({
                label: x.name,
                value: x.id,
                description: `${x.episodes_count} эпизодов`,
            }))}
            value={currentSourceId}
            onChange={(e, v) => selectSource(v)}
            height={35}
            width={150}
            outsideElement={backgroundModal}
        />
    </div>
</div>
<div class="modal-content">
    {#if playbackError}
        <p role="status">{playbackError}</p>
    {/if}
    {#if resolvingPlayback}
        <Preloader />
    {/if}
    {#key currentSourceId}
        {#if episodes}
            {#await episodes}
                <div class="center">
                    <Preloader />
                </div>
            {:then i}
                {#if !i.episodes.length && !playbackError}
                    <p role="status">Нет доступных серий</p>
                {/if}
                {#each i.episodes as d}
                    {@render baseCard(d, async () => {
                        const request = ++selectionRequest;
                        playbackLookup?.abort();
                        const lookup = new AbortController();
                        playbackLookup = lookup;
                        resolvingPlayback = true;
                        playbackError = null;
                        const playback = await getEpisodePlayback(
                            d.url, currentSourceName, playingSettings.defaultQuality, lookup.signal,
                        ).catch(() => null);
                        if (request !== selectionRequest) return;
                        playbackLookup = null;
                        resolvingPlayback = false;
                        if (!playback) {
                            playbackError = "Не удалось получить ссылку на серию";
                            return;
                        }

                        updateViewportComponent(11, {
                            src: playback.src,
                            currentQuality: playback.quality,
                            avaliableQuality: playback.qualities,
                            release: args,
                            episodes: i.episodes,
                            currentEpisode: d,
                            episodeSource: sourceList.sources.find(x => x.id === currentSourceId),
                        });
                    })}
                {/each}
            {:catch}
                <p role="status">Не удалось загрузить серии</p>
            {/await}
        {:else}
            <div class="center">
                <Preloader />
            </div>
        {/if}
    {/key}
</div>

<style>
    .center {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
    }

    .modal-buttons {
        width: fit-content;
        margin-right: 25px;
        gap: 10px;
    }

    .modal-title {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
    }

    .base-card {
        display: flex;
        flex-direction: row;
        align-items: center;
        cursor: pointer;
        height: 40px;
        min-height: 40px;
        border-radius: 7px;
    }

    .base-card:hover {
        background-color: var(--select-button-color);
    }

    .base-card-name {
        margin-left: 10px;
        font-size: 18px;
        font-weight: bold;
        color: var(--main-text-color);
        display: flex;
        flex-direction: column;
    }

    .right-menu {
        margin-left: auto;
        margin-right: 0;
        justify-items: center;
    }
</style>
