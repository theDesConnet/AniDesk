<script>
    import TitleBar from "./components/gui/TitleBar.svelte";
    import LeftMenu from "./components/gui/LeftMenu.svelte";
    import HomePage from "./pages/Home.svelte";
    import anixartBridgeConfig from "../anixartBridge";
    import MetaInfo from "./components/gui/MetaInfo.svelte";
    import Utils from "./utils";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import BaseModal from "./components/modal/BaseModal.svelte";
    import FirstRunModal from "./components/modal/FirstRunModal.svelte";
    import { notificationCount } from "./components/stores/notificationCount";
    import { fade } from "svelte/transition";

    window.utils = Utils;
    const { apiHosts, defaultApiHost, createEndpoints } = anixartBridgeConfig;

    let guiSettings, endpointUrl;

    const guiSettingsRaw = localStorageWritable(
        "guiSettings",
        utils.guiDefaultSettings,
    );

    const endpointUrlRaw = localStorageWritable(
        "endpointUrl",
        defaultApiHost,
    );

    guiSettingsRaw.subscribe((value) => {
        guiSettings = value;
    });

    endpointUrlRaw.subscribe((value) => {
        endpointUrl = value;
    });

    document.body.classList = [`${guiSettings.theme}-theme`];

    let isFullscreen = false;

    let firstRun;

    const firstRunRaw = localStorageWritable("first_run", true);
    firstRunRaw.subscribe((value) => (firstRun = value));

    discordRPC.setActivity({
        type: 3,
        state: "Ожидание...",
        largeImageKey: "anidesk-transparent",
        largeImageText: "AniDesk - Anixart Client",
        instance: true,
        buttons: [
            { label: "Ссылка на клиент", url: "https://anidesk.ds1nc.ru/" },
        ],
    });

    window.waitForElm = (selector) => {
        return new Promise((resolve) => {
            if (document.querySelector(selector)) {
                return resolve(document.querySelector(selector));
            }

            const observer = new MutationObserver((mutations) => {
                if (document.querySelector(selector)) {
                    observer.disconnect();
                    resolve(document.querySelector(selector));
                }
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true,
            });
        });
    };

    /**
     * Глобальные переменные
     */
    window.baseSettings = settings.getAll().then((res) => (baseSettings = res));
    window.versions = prc
        .getVersions()
        .then((versions) => (window.versions = versions));
    const apiHost = apiHosts.includes(endpointUrl) ? endpointUrl : defaultApiHost;
    const bridge = window.anixartBridge;
    let requestId = 0;
    window.anixApi = createEndpoints(async (group, method, args) => {
        const token = window.anixSession?.token;
        if (!bridge.logRequests) return bridge.request(apiHost, token, group, method, args);

        const label = `[Anixart #${++requestId}] ${group}.${method}`;
        const startedAt = performance.now();
        console.info(`${label} → ${apiHost}`);
        try {
            const result = await bridge.request(apiHost, token, group, method, args);
            const elapsed = Math.round(performance.now() - startedAt);
            const code = Number.isInteger(result?.code) ? result.code : "unknown";
            if (code === 0) console.info(`${label} ← code ${code}, ${elapsed} ms`);
            else console.warn(`${label} ← code ${code}, ${elapsed} ms`);
            return result;
        } catch (error) {
            const elapsed = Math.round(performance.now() - startedAt);
            const status = error?.message?.match(/\bHTTP (\d{3})\b/)?.[1];
            console.warn(`${label} ← ${status ? `HTTP ${status}` : "request failed"}, ${elapsed} ms`);
            throw error;
        }
    });
    const userToken = localStorageWritable("user_token", null);
    userToken.subscribe((value) => {
        const session = typeof value === "string" ? JSON.parse(value) : value;
        window.anixSession = session?.token ? session : null;
    });
    window.setAnixSession = (session) =>
        userToken.set(session ? JSON.stringify(session) : null);
    window.profileSettings = null;
    window.profileSettingsReady = null;
    window.avaliableGPU = utils
        .checkGPUSupport()
        .then((res) => (avaliableGPU = res));

    if (anixSession) {
        const preferences = anixApi.profilePreference;
        window.profileSettingsReady = Promise.all([
            preferences.my(),
            preferences.social(),
            preferences.changeLoginInfo(),
        ]).then(([main, socials, login]) => {
            if ([main, socials, login].every((result) => result.code === 0)) {
                window.profileSettings = { main, socials, login };
            }
            return window.profileSettings;
        }).catch(() => null);
        refreshNotificationCount();
    }

    let views;

    let viewInfo = {
        viewportComponent: HomePage,
        args: {typeReleases: 0},
    };

    let viewInfoOld = {
        viewportComponent: null,
        args: null,
    };

    let scrollEvent = null;

    window.setViewportScrollEvent = (callback) => {
        scrollEvent = callback;
    };

    window.addEventListener("resize", function handleResize(event) {
        isFullscreen = window.innerHeight === screen.height;
    });

    function refreshNotificationCount() {
        if (!anixSession) return;
        anixApi.notification
            .count()
            .then((x) => {
                if (x.code === 0) notificationCount.set(x.count);
            })
            .catch(console.error);
    }

    setInterval(refreshNotificationCount, 1800000);
</script>

<main>
    {#if !isFullscreen}
        <TitleBar />
    {/if}
    <div class="main-content" class:fullscreen={isFullscreen}>
        <LeftMenu
            bind:viewportComponent={viewInfo.viewportComponent}
            bind:views
            bind:argsComponent={viewInfo.args}
            bind:viewInfoOld
        />
        {#key viewInfo}
            <MetaInfo />
            <div
                id="viewport"
                class="unselectable"
                tabindex="-1"
                on:scroll={scrollEvent}
                in:fade={{ duration: 200 }}
            >
                <svelte:component
                    this={viewInfo.viewportComponent}
                    args={viewInfo.args}
                ></svelte:component>
                {#if firstRun}
                    <BaseModal
                        modalComponent={FirstRunModal}
                        canCloseOnBackground={false}
                        showed={firstRun}
                        modalSize={{ width: "700px", height: "500px" }}
                        on:closeModal={() => (firstRun = false)}
                    />
                {/if}
            </div>
        {/key}
    </div>
</main>

<style>
    .main-content {
        display: flex;
        flex-direction: row;
        height: calc(100vh - 22px);
        width: 100vw;
        margin-top: 22px;
        position: relative;
        background-color: var(--background-color);
        overflow: hidden;
    }

    .fullscreen {
        margin-top: 0px;
        height: 100vh;
    }

    #viewport {
        overflow-y: auto;
        overflow-x: hidden;
        width: 100vw;
        z-index: 0;
        position: relative;
    }

    :global(::-webkit-scrollbar) {
        width: 10px;
        height: 17px;
    }

    /* Track */
    :global(::-webkit-scrollbar-track) {
        background-color: var(--alt-background-color);
        border-radius: 10px;
        opacity: 0.01;
    }

    /* Handle */
    :global(::-webkit-scrollbar-thumb) {
        background: #828282;
        border-radius: 10px;
        box-shadow: inset 0 0 6px var(--scroll-bar-handle-bg-color);
        -webkit-box-shadow: inset 0 0 6px var(--scroll-bar-handle-bg-color);
    }

    :global(::-webkit-scrollbar-thumb:window-inactive) {
        background: var(--scroll-bar-track-bg-color);
    }
</style>
