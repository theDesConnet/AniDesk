<!--Anidesk player-->

<script>
    export let args;
    import {
        ModeA,
        ModeBB,
        ModeB,
        DoG,
        BilateralMean,
        CNNM,
        CNNSoftM,
        CNNSoftVL,
        CNNVL,
        CNNUL,
        CNNx2M,
        CNNx2VL,
        DenoiseCNNx2VL,
        GANx3L,
        GANx4UUL,
        GANUUL,
        ModeAA,
        ModeCA,
        CNNx2UL,
        ModeC,
    } from "anime4k-webgpu";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import PlayerGui from "../components/player/PlayerGUI.svelte";
    import { onMount, onDestroy, tick } from "svelte";
    import { getEpisodePlayback, getStreamFormat } from "../episodePlayback.js";
    import { renderAnime4K } from "../components/player/anime4kRenderer.js";
    import { playerSettingsStore } from "../components/stores/pageHistory.js";
    import utils from "../utils";

    const upscaleModeMap = {
        0: DoG,
        1: BilateralMean,
        2: CNNM,
        3: CNNSoftM,
        4: CNNSoftVL,
        5: CNNVL,
        6: CNNUL,
        7: GANUUL,
        8: CNNx2M,
        9: CNNx2VL,
        10: DenoiseCNNx2VL,
        11: CNNx2UL,
        12: GANx3L,
        13: GANx4UUL,
        14: ModeA,
        15: ModeB,
        16: ModeC,
        17: ModeAA,
        18: ModeBB,
        19: ModeCA,
    };

    const PLAYER_LAST_VOLUME_KEY = "PlayerLastVolume";
    const PLAYER_SAVE_VOLUME_ENABLED_KEY = "PlayerSaveUserVolumeEnabled";

    let currentTime,
        durationTime,
        upscaleSettings,
        playerSettings,
        playingSettings,
        volPercent,
        persistedVolume = null,
        persistedSaveVolumeEnabled = null;

    let video,
        canvas,
        timePos,
        volControl,
        timeout,
        mainDiv,
        hls,
        currentEpisode,
        startTimestamp;

    let progressPercent, loadedPercent;

    let isHidden, isPaused, isTimePosClick, isFullscreen;
    let pressedKeys = new Set();

    const unsubscribePlayerSettings = playerSettingsStore.subscribe((value) => {
        playerSettings = value;
    });

    const playingSettingsRaw = localStorageWritable(
        "playingSettings",
        utils.playingDefaultSettings,
    );

    const unsubscribePlayingSettings = playingSettingsRaw.subscribe((value) => {
        playingSettings = value;
    });

    const upscaleSettingsRaw = localStorageWritable(
        "upscaleSettings",
        utils.upscaleDefaultSettings,
    );

    const unsubscribeUpscaleSettings = upscaleSettingsRaw.subscribe((value) => {
        upscaleSettings = value;
    });

    let upscaleEnabled = upscaleSettings.enabled;
    let upscaleVisible = false;
    let upscaleSession;
    let mediaSession;
    let mediaStartupTimeout;
    let episodeLookup;
    const windowListeners = new AbortController();
    let resolvingEpisode = false;
    let pendingEpisode;
    let streamFormat;
    let autoplayBlocked = false;
    let destroyed = false;

    async function changeUpscale(enabled) {
        upscaleEnabled = enabled;
        if (!enabled) {
            stopUpscale();
            return;
        }
        await tick();
        renderUpscale();
    }

    function updatePlayingSettings(patch) {
        playingSettings = {
            ...playingSettings,
            ...patch,
        };
        playingSettingsRaw.set(playingSettings);
    }

    function persistPlayerSettings(nextSettings) {
        playerSettings = nextSettings;
        playerSettingsStore.set(nextSettings);
        localStorage.setItem("playerSettings", JSON.stringify(nextSettings));
    }

    function rememberPlaybackSelection(source) {
        if (!playingSettings?.rememberSelection || !source) return;

        updatePlayingSettings({
            lastDubberId: source.type?.id ?? null,
            lastDubberName: source.type?.name ?? null,
            lastSourceId: source.id ?? null,
            lastSourceName: source.name ?? null,
        });
    }

    //aspect-16-9
    //aspect-4-3
    //aspect-fit
    let aspectRatio = `aspect-${playerSettings.defaultAspectRatio}`;

    function changeAspectRatio(aspect) {
        playerSettings.defaultAspectRatio = aspect;
        aspectRatio = `aspect-${aspect}`;
    }

    function clampVolume(value) {
        return Math.min(1, Math.max(0, Number(value) || 0));
    }

    function saveVolumePreference(volume) {
        if (!playerSettings?.saveUserVolume?.enabled) return;

        const normalizedVolume = clampVolume(volume);

        persistPlayerSettings({
            ...playerSettings,
            saveUserVolume: {
                ...playerSettings.saveUserVolume,
                lastValue: normalizedVolume,
            },
        });

        settings.set(PLAYER_LAST_VOLUME_KEY, normalizedVolume);
        settings.set(PLAYER_SAVE_VOLUME_ENABLED_KEY, true);
    }

    async function loadPersistedVolume() {
        const [savedVolume, savedSaveVolumeEnabled] =
            await Promise.all([
                settings.get(PLAYER_LAST_VOLUME_KEY),
                settings.get(PLAYER_SAVE_VOLUME_ENABLED_KEY),
            ]);

        persistedVolume =
            typeof savedVolume === "number" ? clampVolume(savedVolume) : null;
        persistedSaveVolumeEnabled =
            typeof savedSaveVolumeEnabled === "boolean"
                ? savedSaveVolumeEnabled
                : null;
    }

    function getPersistedPlayerSettings() {
        try {
            const rawSettings = localStorage.getItem("playerSettings");
            return rawSettings ? JSON.parse(rawSettings) : null;
        } catch (error) {
            return null;
        }
    }

    function getEffectivePlayerSettings() {
        const effectiveSettings = {
            ...utils.playerDefaultSettings,
            ...(getPersistedPlayerSettings() ?? playerSettings ?? {}),
        };

        if (persistedSaveVolumeEnabled !== null) {
            effectiveSettings.saveUserVolume = {
                ...effectiveSettings.saveUserVolume,
                enabled: persistedSaveVolumeEnabled,
            };
        }

        return effectiveSettings;
    }

    function getInitialVolume() {
        const effectivePlayerSettings = getEffectivePlayerSettings();

        if (
            effectivePlayerSettings?.saveUserVolume?.enabled &&
            persistedVolume !== null
        ) {
            return persistedVolume;
        }

        if (effectivePlayerSettings?.saveUserVolume?.enabled) {
            return clampVolume(
                effectivePlayerSettings.saveUserVolume.lastValue ??
                    effectivePlayerSettings.defaultVolume / 100,
            );
        }

        return clampVolume(effectivePlayerSettings?.defaultVolume / 100);
    }

    function syncPersistedVolume() {
        if (!video || video.muted) return;

        saveVolumePreference(video.volume);
    }

    function syncVolumeUI(volume = video?.volume ?? 0) {
        const normalizedVolume = clampVolume(volume);

        volPercent = normalizedVolume * 100;
        if (volControl) {
            volControl.value = normalizedVolume;
        }
    }

    function setVolume(volume, persist = true) {
        if (!video) return;

        const normalizedVolume = clampVolume(volume);
        video.volume = normalizedVolume;
        syncVolumeUI(normalizedVolume);

        if (persist) {
            saveVolumePreference(normalizedVolume);
        }
    }

    let loading = true;

    function hideOnIdle() {
        if (timeout) {
            clearTimeout(timeout);
        }

        timeout = setTimeout(() => {
            if (!isHidden) {
                isHidden = true;
            }
        }, playerSettings.timeHideInterface);

        if (isHidden) {
            isHidden = false;
        }
    }

    function handleResize(event) {
        isFullscreen = window.innerHeight === screen.height;
    }

    document.addEventListener("mousemove", hideOnIdle);

    window.addEventListener("resize", handleResize);

    onMount(() => {
        init().catch(error => {
            if (destroyed) return;
            loading = false;
            playbackError = "Не удалось запустить плеер";
            console.error(error);
        });
    });

    let playbackError = null;

    function stopMedia() {
        mediaSession?.abort();
        clearTimeout(mediaStartupTimeout);
        stopUpscale();
        const previousHls = hls;
        hls = null;
        previousHls?.destroy();
    }

    function failPlayback(session, message) {
        if (!session || session !== mediaSession || session.signal.aborted) return;
        const name = pendingEpisode?.episode.name;
        playbackError = name ? `${name} — ${message}` : message;
        pendingEpisode = null;
        loading = false;
        stopMedia();
        video.removeAttribute("src");
        video.load();
    }

    function loadMedia(stream, nextEpisode = null) {
        stopMedia();
        const session = new AbortController();
        mediaSession = session;
        pendingEpisode = nextEpisode;
        autoplayBlocked = false;
        playbackError = null;
        loading = true;
        loadedPercent = 0;
        // Bound startup only. Buffering after the first frame is handled by the player.
        mediaStartupTimeout = setTimeout(() => {
            failPlayback(session, "Источник видео не ответил вовремя");
        }, 30000);

        try {
            video.removeAttribute("src");
            video.load();
            streamFormat = getStreamFormat(stream);
            if (streamFormat === "hls" && Hls.isSupported()) {
                hls = new Hls();
                hls.on(Hls.Events.ERROR, (_, error) => {
                    if (!error.fatal) return;
                    const manifestError = error.details?.startsWith("manifest") ||
                        error.details?.startsWith("levelLoad");
                    failPlayback(session, manifestError
                        ? "Не удалось загрузить манифест HLS"
                        : "Не удалось воспроизвести поток HLS");
                });
                hls.on(Hls.Events.BUFFER_APPENDED, (_, data) => {
                    if (session.signal.aborted) return;
                    const end = data.frag?._streams?.video?.endPTS;
                    if (Number.isFinite(end) && video.duration > 0) {
                        loadedPercent = (end / video.duration) * 100;
                    }
                });
                hls.loadSource(stream.src);
                hls.attachMedia(video);
            } else {
                video.src = stream.src;
            }
        } catch (error) {
            failPlayback(session, "Не удалось открыть источник видео");
            console.warn("Media setup failed", error.name);
        }
        return session;
    }

    async function startPlayback(session = mediaSession) {
        if (!session || session.signal.aborted) return false;
        try {
            await video.play();
            return !session.signal.aborted;
        } catch (error) {
            if (session.signal.aborted || error.name === "AbortError") return false;
            if (error.name === "NotAllowedError") {
                clearTimeout(mediaStartupTimeout);
                loading = false;
                isPaused = true;
                autoplayBlocked = true;
                playbackError = "Автовоспроизведение заблокировано. Нажмите кнопку воспроизведения";
            } else {
                failPlayback(session, error.name === "NotSupportedError" && streamFormat === "unknown"
                    ? "Не удалось распознать формат видео"
                    : "Не удалось начать воспроизведение");
            }
            return false;
        }
    }

    async function playVideo(episode, release = args.release, episodes = args.episodes) {
        if (destroyed) return;
        episodeLookup?.abort();
        const lookup = new AbortController();
        episodeLookup = lookup;
        resolvingEpisode = true;
        playbackError = null;
        const source = getEpisodeSource(episode, episodes);

        const playback = await getEpisodePlayback(
            episode.url, source?.name, playingSettings.defaultQuality, lookup.signal,
        ).catch(() => null);
        if (lookup.signal.aborted) return;
        episodeLookup = null;
        resolvingEpisode = false;
        if (!playback) {
            playbackError = `${episode.name} — не удалось получить ссылку на серию`;
            return;
        }

        await startPlayback(loadMedia(playback, { episode, source, release, episodes, playback }));
    }

    function getEpisodeSource(episode, episodes) {
        if (typeof episode.source !== "number") return episode.source;
        return episodes.find(({ source }) => source?.id === episode.source)?.source;
    }

    function changeEpisode(offset) {
        if (!currentEpisode) return;
        const index = args.episodes.findIndex(episode => episode.position === currentEpisode.position);
        const episode = args.episodes[index + offset];
        if (index >= 0 && episode) playVideo(episode);
    }

    function confirmEpisode() {
        if (!pendingEpisode) return;
        const { episode, source, release, episodes, playback } = pendingEpisode;
        pendingEpisode = null;
        currentEpisode = episode;
        args.currentEpisode = episode;
        args.release = release;
        args.episodes = episodes;
        args.src = playback.src;
        args.avaliableQuality = playback.qualities;
        args.currentQuality = playback.quality;
        rememberPlaybackSelection(source);

        const sourceId = source?.id ?? episode.source_id;
        if (anixSession && !playingSettings.disableHistory && sourceId != null) {
            Promise.all([
                anixApi.episode.watch(release.id, sourceId, episode.position),
                anixApi.history.add(release.id, sourceId, episode.position),
            ]).catch(console.error);
        }

        analytics.trackEvent("play_anime", {
            source: source?.name,
            name: episode.name,
            releaseTitle: args.release.title_ru,
            dubber: source?.type?.name,
        });

        startTimestamp = Date.now();

        discordRPC.setActivity({
            type: 3,
            state: `${episode.name}`,
            details: args.release.title_ru.slice(0, 127),
            largeImageKey: "anidesk-transparent",
            largeImageText: "AniDesk - Anixart Client",
            startTimestamp: startTimestamp - video.currentTime * 1000,
            endTimestamp:
                startTimestamp + (video.duration - video.currentTime) * 1000,
            instance: true,
            buttons: [
                {
                    label: "Ссылка на релиз",
                    url: `https://anixart.app/release/${args.release.id}`,
                },
                { label: "Ссылка на клиент", url: "https://anidesk.ds1nc.ru/" },
            ],
        });
    }

    function stopUpscale() {
        upscaleVisible = false;
        const previous = upscaleSession;
        upscaleSession = undefined;
        previous?.controller.abort();
    }

    function renderUpscale() {
        if (!upscaleEnabled || !avaliableGPU || !canvas || !video?.videoWidth ||
            video.readyState < video.HAVE_CURRENT_DATA || mediaSession?.signal.aborted) return;

        const size = `${video.videoWidth}x${video.videoHeight}`;
        if (upscaleSession?.size === size) return;
        stopUpscale();
        const controller = new AbortController();
        upscaleSession = { controller, size };

        function onError(error) {
            if (controller.signal.aborted) return;
            console.warn("Anime4K disabled", error.message);
            upscaleEnabled = false;
            stopUpscale();
        }

        renderAnime4K(video, canvas, upscaleModeMap[upscaleSettings.mode], {
            signal: controller.signal,
            onFrame: () => {
                upscaleVisible = true;
            },
            onError,
        }).catch(onError);
    }

    function changeQuality(quality) {
        const stream = args.avaliableQuality[String(quality)];
        if (!stream || pendingEpisode || !currentEpisode) return;

        const currentTime = video.currentTime;
        const wasPlaying = !video.paused;
        const session = loadMedia(stream);
        video.addEventListener("loadedmetadata", () => {
            video.currentTime = currentTime;
            if (wasPlaying) startPlayback(session);
        }, { once: true, signal: session.signal });

        args.src = stream.src;
        args.currentQuality = quality;
    }

    async function init() {
        await loadPersistedVolume();
        if (destroyed) return;

        video.volume = getInitialVolume();

        volControl = mainDiv.querySelector("#volume-position");

        syncVolumeUI(video.volume);

        volControl.oninput = () => {
            setVolume(volControl.value);
        };

        saveVolumePreference(video.volume);

        video.onloadedmetadata = () => {
            durationTime = utils.returnFormatedTime(video.duration);
        };

        video.onloadeddata = () => {
            if (!mediaSession?.signal.aborted) {
                clearTimeout(mediaStartupTimeout);
                if (video.paused) loading = false;
                renderUpscale();
            }
        };
        video.onresize = renderUpscale;
        video.onerror = () => {
            if (video.error && video.error.code !== MediaError.MEDIA_ERR_ABORTED) {
                failPlayback(mediaSession, streamFormat === "unknown" &&
                    video.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
                    ? "Не удалось открыть источник или распознать формат видео"
                    : "Не удалось загрузить видео");
            }
        };

        video.onwaiting = () => {
            if (!video.paused && !mediaSession?.signal.aborted) loading = true;
        };

        video.onplaying = () => {
            clearTimeout(mediaStartupTimeout);
            loading = false;
            if (!mediaSession?.signal.aborted) {
                if (autoplayBlocked) {
                    autoplayBlocked = false;
                    playbackError = null;
                }
                confirmEpisode();
            }
        };

        video.onvolumechange = () => {
            syncVolumeUI(video.volume);
            syncPersistedVolume();
        };

        const listenerOptions = { signal: windowListeners.signal };
        window.addEventListener("wheel", (e) => {
            if (e.deltaY > 0) {
                setVolume(video.volume - 0.05);
            } else if (e.deltaY < 0) {
                setVolume(video.volume + 0.05);
            }
        }, listenerOptions);

        window.addEventListener("keydown", (e) => {
            pressedKeys.add(e.code);

            for (const [action, keys] of Object.entries(
                playerSettings.hotkeys,
            )) {
                if (keys.length !== pressedKeys.size) continue;

                if (keys.every((key) => pressedKeys.has(key))) {
                    switch (action) {
                        case "hotkeyPlayPause":
                            if (video.paused) startPlayback();
                            else video.pause();
                            break;

                        case "hotkeyMute":
                            video.muted = !video.muted;
                            break;

                        case "hotkeyFullscreen":
                            isFullscreen
                                ? elecWindow.exitFullscreen()
                                : elecWindow.enterFullscreen();
                            break;

                        case "hotkeyForward":
                            video.currentTime += 10;
                            break;

                        case "hotkeyBackward":
                            video.currentTime -= 10;
                            break;

                        case "hotkeySkipOpening":
                            video.currentTime += 85;
                            break;

                        case "hotkeyNextEpisode":
                            changeEpisode(1);
                            break;

                        case "hotkeyPrevEpisode":
                            changeEpisode(-1);
                            break;
                    }

                    pressedKeys.clear();
                    break;
                }
            }

            switch (e.code) {
                case "Escape":
                    if (isFullscreen) {
                        elecWindow.exitFullscreen();
                    }
                    updateViewportComponent(8, { id: args.release.id });
                    break;
            }
        }, listenerOptions);

        window.addEventListener("keyup", (e) => {
            pressedKeys.delete(e.code);
        }, listenerOptions);

        // Очищаем массив нажатых клавиш при потере фокуса окна, чтобы небыло проблем
        // когда клавиша осталась в массиве из-за чего хоткеи перестают работать
        window.addEventListener("blur", () => {
            pressedKeys.clear();
        }, listenerOptions);

        startTimestamp = Date.now();

        video.onpause = () => {
            isPaused = true;
            if (pendingEpisode) return;
            loading = false;
            if (!currentEpisode) return;

            discordRPC.setActivity({
                type: 3,
                state: `${currentEpisode.name}`,
                details: args.release.title_ru.slice(0, 127),
                largeImageKey: "anidesk-transparent",
                largeImageText: "AniDesk - Anixart Client",
                instance: true,
                buttons: [
                    {
                        label: "Ссылка на релиз",
                        url: `https://anixart.app/release/${args.release.id}`,
                    },
                    {
                        label: "Ссылка на клиент",
                        url: "https://anidesk.ds1nc.ru/",
                    },
                ],
            });
        };

        video.onplay = (e) => {
            isPaused = false;
            if (pendingEpisode) return;
            loading = false;
            if (!currentEpisode) return;

            startTimestamp = Date.now();

            discordRPC.setActivity({
                type: 3,
                state: `${currentEpisode.name}`,
                details: args.release.title_ru.slice(0, 127),
                largeImageKey: "anidesk-transparent",
                largeImageText: "AniDesk - Anixart Client",
                startTimestamp: startTimestamp - video.currentTime * 1000,
                endTimestamp:
                    startTimestamp +
                    (video.duration - video.currentTime) * 1000,
                instance: true,
                buttons: [
                    {
                        label: "Ссылка на релиз",
                        url: `https://anixart.tv/release/${args.release.id}`,
                    },
                    {
                        label: "Ссылка на клиент",
                        url: "https://anidesk.ds1nc.ru/",
                    },
                ],
            });
        };

        video.onended = () => {
            if (playerSettings.autoplayEpisode && !resolvingEpisode && !pendingEpisode) {
                changeEpisode(1);
            }
        };

        video.ontimeupdate = () => {
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = (video.currentTime / video.duration) * 100;
        };

        isPaused = true;
        const { src, currentEpisode: episode, release, episodes } = args;
        const playback = {
            src,
            type: args.avaliableQuality[args.currentQuality]?.type,
            qualities: args.avaliableQuality,
            quality: args.currentQuality,
        };
        const source = args.episodeSource ?? getEpisodeSource(episode, episodes);
        await startPlayback(loadMedia(playback, { episode, source, release, episodes, playback }));
    }

    onDestroy(() => {
        destroyed = true;
        episodeLookup?.abort();
        windowListeners.abort();
        stopMedia();
        unsubscribePlayerSettings();
        unsubscribePlayingSettings();
        unsubscribeUpscaleSettings();
        document.removeEventListener("mousemove", hideOnIdle);
        window.removeEventListener("resize", handleResize);
        if (video) {
            video.onpause = null;
            video.onplay = null;
            video.onended = null;
            video.ontimeupdate = null;
            video.onloadedmetadata = null;
            video.onloadeddata = null;
            video.onresize = null;
            video.onerror = null;
            video.onwaiting = null;
            video.onplaying = null;
            video.onvolumechange = null;
            if (!video.muted) syncPersistedVolume();
            video.pause();
            video.removeAttribute("src");
            video.load();
        }
        video = null;

        if (volControl) {
            volControl.oninput = null;
        }
        clearTimeout(timeout);
    });
</script>

<div class="anidesk-player full" bind:this={mainDiv}>
    {#if playbackError}
        <p class="playback-error" role="status">{playbackError}</p>
    {/if}
    <PlayerGui
        {playVideo}
        {changeEpisode}
        {startPlayback}
        {args}
        {isHidden}
        {isFullscreen}
        {isPaused}
        {video}
        {isTimePosClick}
        {timePos}
        {progressPercent}
        {loadedPercent}
        {volControl}
        {canvas}
        {mainDiv}
        {currentTime}
        {durationTime}
        cEpisode={currentEpisode}
        transparentPercent={playerSettings.opacityInterface}
        {changeQuality}
        {changeUpscale}
        {upscaleEnabled}
        {changeAspectRatio}
        aspectRatio={utils.aspectRatioValues.find(
            (x) => x.value == playerSettings.defaultAspectRatio,
        ).label}
        bind:volumePercent={volPercent}
    />

    <span class:hide={!loading && !resolvingEpisode} class="loader"></span>

    {#if upscaleEnabled && avaliableGPU}
        <canvas
            class="player-canvas {aspectRatio}"
            class:waiting-for-frame={!upscaleVisible}
            bind:this={canvas}
            width={screen.width}
            height={screen.height}
        ></canvas>
    {/if}
    <video
        class="player-video full"
        crossorigin="anonymous"
        class:waiting-for-frame={upscaleVisible}
        bind:this={video}
    ></video>
</div>

<style>
    .waiting-for-frame {
        visibility: hidden;
    }

    .playback-error {
        position: absolute;
        top: 3rem;
        left: 50%;
        transform: translateX(-50%);
        z-index: 20;
        color: white;
        background: #222;
        padding: 0.5rem 1rem;
        border-radius: 6px;
    }

    .full {
        width: 100%;
        height: 100%;
        overflow: hidden;
    }

    .loader {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 30px;
        height: 30px;
        border: 3px solid var(--player-timeline-progress-color);
        border-bottom-color: transparent;
        border-radius: 50%;
        display: inline-block;
        box-sizing: border-box;
        animation: rotation 1s linear infinite;
        z-index: 1;
    }

    @keyframes rotation {
        0% {
            transform: translate(-50%, -50%) rotate(0deg);
        }
        100% {
            transform: translate(-50%, -50%) rotate(360deg);
        }
    }

    canvas,
    video {
        cursor: none;
    }

    .player-canvas {
        height: 100%;
        overflow: hidden;
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
    }

    .aspect-16-9 {
        aspect-ratio: 16 / 9;
    }

    .aspect-4-3 {
        aspect-ratio: 4 / 3;
    }

    .aspect-fit {
        width: 100%;
    }

    .anidesk-player {
        background-color: black;
    }
</style>
