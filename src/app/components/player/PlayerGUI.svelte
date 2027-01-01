<script>
    import { onDestroy } from "svelte";
    import PlayerDropdown from "./PlayerDropdown.svelte";
    import PlayerSettings from "./PlayerSettings.svelte";

    export let args;
    export let video;
    export let isFullscreen;
    export let isHidden;
    export let isPaused;
    export let currentTime;
    export let durationTime;
    export let progressPercent;
    export let loadedPercent;
    export let isScrubbing = false;
    export let playVideo;
    export let changeEpisode;
    export let startPlayback;
    export let cEpisode;
    export let dropdownShowed = false;
    export let transparentPercent = 50;
    export let changeQuality;
    export let changeUpscale;
    export let upscaleEnabled;
    export let changeAspectRatio;
    export let aspectRatio;

    let showTimelineMouse = false;
    let showSettings = false;
    let mousePosPercent = 0;
    let dropdownElements, dropdownType;
    let dropdownHistory = [];
    let dropdownRequest = 0;
    let dropdownError = null;
    let relatedMaxPage = 0;
    export let volumePercent = 50;

    function onClickGui() {
        dropdownRequest++;
        dropdownError = null;
        if (showSettings) {
            showSettings = false;
        }

        if (dropdownShowed) {
            dropdownShowed = false;
        }
    }

    function onElementClick(e) {
        const request = ++dropdownRequest;
        dropdownError = null;
        selectDropdownItem(e.detail, request).catch(() => {
            if (request === dropdownRequest) dropdownError = "Не удалось загрузить список";
        });
    }

    async function selectDropdownItem(argsElement, request) {
        const relatedRelease = argsElement.history.find(x => x.type === "related")?.selectedValue;
        const releaseId = relatedRelease?.id ?? args.release.id;
        const nextPage = (elements, type) => {
            if (request === dropdownRequest) argsElement.nextPage(argsElement.value, elements, type);
        };

        switch (argsElement.type) {
            case "episodes":
                playVideo(argsElement.value, relatedRelease ? {
                    ...relatedRelease,
                    related: args.release.related,
                    related_count: args.release.related_count,
                } : args.release, argsElement.elements.map(x => x.value));
                argsElement.close();
                break;

            case "dubbers": {
                const s = await anixApi.episode.sources(
                    releaseId,
                    argsElement.value.id,
                );
                if (request !== dropdownRequest) return;

                let elements = [];
                let type = "sources";

                if (s.sources.length == 1) {
                    const ep = await anixApi.episode.episodes(
                        releaseId,
                        argsElement.value.id,
                        s.sources[0].id,
                    );

                    type = "episodes";

                    elements = ep.episodes.map((x) => ({
                        title: x.name,
                        subtitle: `${argsElement.value.name} | ${s.sources[0].name}`,
                        value: x.source?.name ? x : { ...x, source: s.sources[0] },
                    }));
                } else {
                    elements = s.sources.map((x) => ({
                        title: x.name,
                        subtitle: `${x.episodes_count} Эпизодов`,
                        image: {
                            type: "default",
                            src: x.icon ?? "./assets/icons/defaultDubber.svg",
                        },
                        value: x,
                    }));
                }

                nextPage(elements, type);
                break;
            }

            case "sources": {
                const dubber = argsElement.history.find(
                    (x) => x.type == "dubbers",
                ).selectedValue;

                const ep = await anixApi.episode.episodes(
                    releaseId,
                    dubber.id,
                    argsElement.value.id,
                );
                nextPage(
                    ep.episodes.map((x) => ({
                        title: x.name,
                        subtitle: `${dubber.name} | ${argsElement.value.name}`,
                        value: x.source?.name ? x : { ...x, source: argsElement.value },
                    })),
                    "episodes",
                );
                break;
            }

            case "related": {
                const dubbers = await anixApi.episode.types(
                    argsElement.value.id,
                );
                nextPage(
                    dubbers.types.map((z) => ({
                        title: z.name,
                        subtitle: `${z.episodes_count} Эпизодов`,
                        image: {
                            type: "default",
                            src: z.icon ?? "./assets/icons/defaultDubber.svg",
                        },
                        value: z,
                    })),
                    "dubbers",
                );
                break;
            }
        }
    }

    function showEpisodesDropdown(e) {
        e.stopPropagation();
        dropdownRequest++;
        dropdownHistory = [];
        dropdownError = null;
        dropdownElements = args.episodes.map((x) => ({
            title: x.name,
            subtitle: x.source?.name,
            value: x,
        }));
        dropdownType = "episodes";
        dropdownShowed = true;
    }

    async function showDubbersDropdown(e) {
        e.stopPropagation();
        const request = ++dropdownRequest;
        dropdownError = null;
        try {
            const dubbers = await anixApi.episode.types(args.release.id);
            if (request !== dropdownRequest) return;
            dropdownHistory = [];
            dropdownElements = dubbers.types.map((z) => ({
                title: z.name,
                subtitle: `${z.episodes_count} Эпизодов`,
                image: {
                    type: "default",
                    src: z.icon ?? "./assets/icons/defaultDubber.svg",
                },
                value: z,
            }));
            dropdownType = "dubbers";

            dropdownShowed = true;
        } catch {
            if (request === dropdownRequest) dropdownError = "Не удалось загрузить озвучки";
        }
    }

    async function showRelatedReleasesDropdown(e) {
        e.stopPropagation();
        const request = ++dropdownRequest;
        dropdownError = null;
        try {
            const related = await anixApi.related.get(
                args.release.related.id,
                0,
            );
            if (request !== dropdownRequest) return;
            dropdownHistory = [];
            relatedMaxPage = related.total_page_count;
            dropdownElements = related.content.map((b) => ({
                title: b.title_ru,
                subtitle: b.title_original,
                description: b.description,
                image: {
                    type: "poster",
                    src: b.image,
                },
                value: b,
            }));
            dropdownType = "related";
            dropdownShowed = true;
        } catch {
            if (request === dropdownRequest) dropdownError = "Не удалось загрузить связанные релизы";
        }
    }

    onDestroy(() => dropdownRequest++);

    function playerMouseMove(e) {
        if (isScrubbing) {
            const timelineContainer = document.querySelector(".gui-timeline");
            const rect = timelineContainer.getBoundingClientRect();

            const percent =
                (Math.min(Math.max(0, e.x - rect.x), rect.width) / rect.width) *
                100;

            video.currentTime = (video.duration / 100) * percent;
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = percent;
        }
    }

    function playerMouseUp(e) {
        if (isScrubbing) {
            isScrubbing = false;
            startPlayback();
        }
    }

    function timelineMouseMove(e) {
        const timelineContainer = document.querySelector(".gui-timeline");
        const rect = timelineContainer.getBoundingClientRect();

        const percent =
            (Math.min(Math.max(0, e.x - rect.x), rect.width) / rect.width) *
            100;
        mousePosPercent = percent;

        if (isScrubbing) {
            video.currentTime = (video.duration / 100) * percent;
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = percent;
        }
    }

    function timelineMouseDown(e) {
        if (!isScrubbing) {
            isScrubbing = true;
            video.pause();

            const timelineContainer = document.querySelector(".gui-timeline");
            const rect = timelineContainer.getBoundingClientRect();

            const percent =
                (Math.min(Math.max(0, e.x - rect.x), rect.width) / rect.width) *
                100;

            video.currentTime = (video.duration / 100) * percent;
            currentTime = utils.returnFormatedTime(video.currentTime);
            progressPercent = percent;
        }
    }

    function timelineMouseUp(e) {
        isScrubbing = false;
        startPlayback();
    }

    function timelineKeyDown(event) {
        if (!video || !Number.isFinite(video.duration)) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const direction = event.key === "ArrowRight" ? 1 : -1;
        video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + direction * 5));
        currentTime = utils.returnFormatedTime(video.currentTime);
        progressPercent = (video.currentTime / video.duration) * 100;
    }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div
    class="player-gui"
    class:hide-gui={isHidden && !isPaused}
    style="--back-transparent: {transparentPercent / 100}"
    onmousemove={playerMouseMove}
    onmouseup={playerMouseUp}
    onclick={onClickGui}
>
    <div class="gui-top-bar">
        <div class="gui-title flex-column">
            <span class="gui-release-title">{args.release.title_ru}</span>
            <span class="gui-release-episode">
                {#if cEpisode}
                    {cEpisode.source?.type?.name ?? args.episodes[0]?.source?.type?.name ?? ""} | {cEpisode.name}
                {/if}
            </span>
        </div>
    </div>
    <div class="gui-middle-bar">
        <button
            class="gui-play-button"
            onclick={(e) => {
                if (!video) return;
                if (video.paused) startPlayback();
                else video.pause();
                e.target.blur();
            }}
        >
            {#if isPaused}
                ▶
            {:else}
                ❚❚
            {/if}
        </button>
    </div>
    <div class="gui-dropdown-left flew-column">
        {#if dropdownError}
            <p role="status">{dropdownError}</p>
        {/if}
        <PlayerDropdown
            elements={dropdownElements}
            bind:historyElements={dropdownHistory}
            bind:isShow={dropdownShowed}
            bind:type={dropdownType}
            on:elementClick={onElementClick}
        />
    </div>
    <div class="gui-settings-dropdown flew-column">
        <PlayerSettings
            bind:isShow={showSettings}
            currentSettings={{
                currentQuality: args.currentQuality,
                avaliableQuality: args.avaliableQuality,
                upscaleEnabled,
                aspectRatio,
            }}
            {changeQuality}
            {changeUpscale}
            {changeAspectRatio}
            {video}
        />
    </div>
    <div class="gui-bottom-bar flex-column">
        <div class="top-content container flex-row">
            <div class="left-content">
                <div class="time-container">
                    <div class="time-info flex-row">
                        <span id="current-time">{currentTime ?? "00:00"}</span>
                        <span class="delimiter">/</span>
                        <span id="duration-time">{durationTime ?? "00:00"}</span
                        >
                    </div>
                </div>
            </div>
            <div class="right-content flex-row">
                <div class="gui-volume-control">
                    <input
                        type="range"
                        id="volume-position"
                        min="0"
                        max="1"
                        step="0.01"
                        class="volume-input"
                        style="--volume-position: {volumePercent}%"
                        oninput={function () {
                            volumePercent =
                                ((this.value - this.min) /
                                    (this.max - this.min)) *
                                100;
                        }}
                    />
                </div>
                <button
                    class="gui-bottom-button"
                    onclick={(e) => {
                        e.stopPropagation();
                        showSettings = !showSettings;
                    }}
                >
                    <img
                        src="./assets/icons/settingsFilled.svg"
                        alt="settings"
                        width="28px"
                        height="28px"
                    />
                </button>
                <button class="gui-bottom-button" onclick={() => {}}>
                    <img
                        src="./assets/icons/pipButton.svg"
                        alt="PiP"
                        width="30px"
                        height="28px"
                    />
                </button>
                <button
                    class="gui-bottom-button"
                    onclick={() => {
                        isFullscreen
                            ? elecWindow.exitFullscreen()
                            : elecWindow.enterFullscreen();
                    }}
                >
                    <img
                        src="./assets/icons/{isFullscreen
                            ? 'exitFullscreen.svg'
                            : 'joinFullscreen.svg'}"
                        alt="fullscreen"
                        width="20px"
                        height="20px"
                    />
                </button>
            </div>
        </div>
        <div class="middle-content container flex-row">
            <div
                class="gui-timeline"
                role="slider"
                tabindex="0"
                aria-label="Позиция воспроизведения"
                aria-valuemin="0"
                aria-valuemax={video?.duration ?? 0}
                aria-valuenow={video?.currentTime ?? 0}
                onkeydown={timelineKeyDown}
                onmouseenter={() => {
                    showTimelineMouse = true;
                }}
                onmouseleave={() => {
                    showTimelineMouse = false;
                }}
                onmousemove={timelineMouseMove}
                onmousedown={timelineMouseDown}
                onmouseup={timelineMouseUp}
            >
                <div
                    class="timeline"
                    style="--progress-position: {progressPercent}%; --loaded-position: {loadedPercent}%"
                >
                    <div
                        class="timeline-dot"
                        style={isScrubbing ? "--scale: 1.6" : ""}
                    ></div>
                    <div
                        class="timeline-mouse"
                        style="--mouse-position: {mousePosPercent}%"
                        class:hide={!showTimelineMouse || isScrubbing}
                    ></div>
                </div>
            </div>
        </div>
        <div class="bottom-content container flex-row">
            <div class="left-content flex-row">
                <button
                    class="player-bottom-button"
                    onclick={showEpisodesDropdown}
                >
                    <img src="./assets/icons/episodeIcon.svg" alt="episode" />
                    <span>Серии</span>
                </button>
                <button
                    class="player-bottom-button"
                    onclick={showDubbersDropdown}
                >
                    <img
                        src="./assets/icons/dubbersIcon.svg"
                        width="22px"
                        alt="dubbers"
                    />
                    <span>Озвучка</span>
                </button>
                <button
                    class="player-bottom-button"
                    class:bottom-disabled={args.release.related_count == 0}
                    onclick={(e) => {
                        if (args.release.related_count > 0)
                            showRelatedReleasesDropdown(e);
                    }}
                >
                    <img src="./assets/icons/linkedRelease.svg" alt="linked" />
                    <span>Связанные релизы</span>
                </button>
            </div>
            <div class="right-content flex-row">
                <button
                    class="player-bottom-button"
                    onclick={() => {
                        video.currentTime = video.currentTime + 85;
                        progressPercent =
                            (video.currentTime / video.duration) * 100;
                        currentTime = utils.returnFormatedTime(
                            video.currentTime,
                        );
                    }}
                >
                    <img src="./assets/icons/skipOp.svg" alt="skipOp" />
                    <span>Пропуск опенинга</span>
                </button>
                <button
                    class="player-bottom-button"
                    class:bottom-disabled={!cEpisode || cEpisode.position === args.episodes.at(-1)?.position}
                    onclick={() => changeEpisode(1)}
                >
                    <img src="./assets/icons/next.svg" alt="next" />
                    <span>{cEpisode ? args.episodes[args.episodes.findIndex(
                        (x) => x.position === cEpisode.position,
                    ) + 1]?.name ?? "Серия отсутствует" : "Серия отсутствует"}</span>
                </button>
            </div>
        </div>
    </div>
</div>

<style>
    .player-gui {
        width: 100%;
        height: 100%;
        position: absolute;
        z-index: 2;
        background-color: rgba(0, 0, 0, var(--back-transparent));
        transition: opacity 0.5s;
        opacity: 1;
    }

    .gui-dropdown-left {
        position: absolute;
        bottom: 140px;
        z-index: 3;
    }

    .gui-settings-dropdown {
        position: absolute;
        bottom: 140px;
        right: 10px;
        z-index: 3;
    }

    .bottom-disabled {
        opacity: 0.7;
    }

    .bottom-disabled:hover {
        background-color: var(--alt-background-color) !important;
    }

    .bottom-disabled:active {
        background-color: var(--alt-background-color) !important;
    }

    .bottom-disabled:hover {
        cursor: default;
    }

    .player-bottom-button {
        height: 43px;
        display: flex;
        justify-content: center;
        align-items: center;
        margin: 0 5px;
        padding: 0 20px;
        border-radius: 40px;
        background-color: var(--alt-background-color);
        transition: background-color 0.15s ease-in-out;
        margin-bottom: 12px;
        margin-top: 8px;
        color: var(--main-text-color);
    }

    .player-bottom-button:hover {
        background-color: var(--select-button-left-color);
    }

    .player-bottom-button:active {
        background-color: var(--click-on-button-player-color);
    }

    .player-bottom-button img {
        margin-right: 8px;
    }

    .player-bottom-button:first-child {
        margin-left: 4px;
    }

    .player-bottom-button:last-child {
        margin-right: 4px;
    }

    .player-bottom-button span {
        font-size: 14px;
        font-weight: 500;
        white-space: pre;
    }

    .timeline {
        width: 100%;
        height: 5px;
        background-color: var(--alt-background-color);
        border-radius: 5px;
        position: relative;
    }

    .timeline .timeline-mouse {
        position: absolute;
        left: 0;
        height: 5px;
        background-color: var(--main-text-color);
        opacity: 0.4;
        width: var(--mouse-position, 0);
        border-radius: 5px;
    }

    .timeline .timeline-dot {
        --scale: 1.3;
        position: absolute;
        left: var(--progress-position, 0);
        transform: translateX(-50%) scale(var(--scale));
        transition: transform 150ms ease-in-out;
        aspect-ratio: 1 / 1;
        border-radius: 100%;
        height: 200%;
        top: -50%;
        background-color: var(--main-text-color);
        z-index: 2;
    }

    .timeline .timeline-dot:hover {
        --scale: 1.6;
    }

    .timeline::before {
        content: "";
        width: var(--loaded-position, 0);
        background-color: var(--player-timeline-loaded-color);
        height: 5px;
        border-radius: 5px;
        position: absolute;
        left: 0;
        transition: all 0.1s ease-in-out;
    }

    .timeline::after {
        content: "";
        width: var(--progress-position, 0);
        background-color: var(--player-timeline-progress-color);
        height: 5px;
        border-radius: 5px;
        position: absolute;
        left: 0;
    }

    .left-content {
        margin-left: 15px;
    }

    .time-info {
        align-items: center;
        justify-content: center;
        justify-items: center;
        background-color: var(--alt-background-color);
        color: var(--main-text-color);
        border-radius: 50px;
        padding: 0 15px;
        font-size: 12px;
        width: max-content;
        height: 30px;
        margin-bottom: 5px;
        min-width: 76px;
    }

    .delimiter {
        margin: 0 auto;
    }

    .hide-gui {
        animation: hide-gui 0.25s forwards;
    }

    /* Keyframe animations */
    @keyframes hide-gui {
        100% {
            opacity: 0;
            display: none;
        }
    }

    .gui-bottom-bar {
        position: absolute;
        bottom: 0;
        left: 0;
        right: 0;
        display: flex;
        z-index: 3;
        justify-content: space-between;
        color: var(--main-text-color);
        font-size: 12px;
        align-items: center;
        vertical-align: middle;
    }

    .gui-middle-bar {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        left: 0;
        right: 0;
        z-index: 3;
        display: flex;
        width: 100%;
        justify-content: center;
        align-items: center;
    }

    .time-container {
        height: 100%;
        display: flex;
        align-items: end;
    }

    .gui-timeline {
        width: 100%;
        margin: 5px 15px;
        display: flex;
        text-align: center;
        justify-content: center;
        align-items: center;
        position: relative;
        height: 15px;
    }

    .gui-play-button {
        display: flex;
        border-radius: 100%;
        width: 60px;
        height: 60px;
        text-align: center;
        justify-content: center;
        align-items: center;
        background-color: var(--player-middle-button);
        transition: background-color 0.2s ease-in-out;
        color: var(--main-text-color);
    }

    .gui-play-button:hover {
        background-color: var(--player-middle-button-select);
    }

    .gui-volume-control {
        display: flex;
        margin-right: 8px;
        text-align: center;
        justify-content: center;
        align-items: center;
    }

    .gui-title {
        margin-left: 35px;
        margin-top: 20px;
    }

    .gui-release-title {
        font-size: 24px;
        color: #fff;
        font-weight: 400;
    }

    .gui-release-episode {
        color: var(--secondary-text-color);
    }

    .gui-bottom-button {
        width: 45px;
        height: 45px;
        border-radius: 100%;
        display: flex;
        margin: 3px;
        transition: background-color 0.2s ease-in-out;
        justify-content: center;
        align-items: center;
        color: var(--main-text-color);
    }

    .gui-bottom-button:hover {
        background-color: var(--player-middle-button-select);
    }

    .container {
        width: 100%;
    }

    .right-content {
        margin-left: auto;
        margin-right: 10px;
    }

    .volume-input {
        appearance: none;
        width: 100px;
        height: 6px;
        border-radius: 9999px;
        background: linear-gradient(90deg, #ffffff var(--volume-position, 0), #5a5a5a var(--volume-position, 0));
        cursor: pointer;
    }

    .volume-input::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 9999px;
        background: #f0f0f0;
        box-shadow: none;
    }
</style>
