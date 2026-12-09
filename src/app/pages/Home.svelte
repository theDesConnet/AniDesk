<script>
    import AnimeRowItem from "../components/elements/AnimeFullRowCard.svelte";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import Preloader from "../components/gui/Preloader.svelte";
    import BaseMainButton from "../components/buttons/BaseMainButton.svelte";

    export let args;
    let page = 0;
    let filterArgs = { sort: 0, status_id: null, category_id: null };
    let allData = [];
    let updateInfo = false;
    let lastPage = 0;
    const releaseIds = new Set();
    let firstData = loadFirstPage();

    async function fetchPage(pageNumber) {
        const result = await anixApi.filter.get(filterArgs, pageNumber, true);
        if (result.code !== 0 || !Array.isArray(result.content)) {
            throw new Error("Anixart catalog request failed");
        }
        return result;
    }

    function acceptPage({ content, total_page_count: totalPages }, pageNumber) {
        const releases = content.filter(({ id }) => {
            if (releaseIds.has(id)) return false;
            releaseIds.add(id);
            return true;
        });
        if (!releases.length) lastPage = pageNumber;
        else if (Number.isInteger(totalPages) && totalPages > pageNumber) lastPage = totalPages - 1;
        return releases;
    }

    function loadFirstPage() {
        const request = fetchPage(0).then(result => {
            if (firstData !== request) return [];
            lastPage = Infinity;
            return acceptPage(result, 0);
        });
        return request;
    }

    function setReleasesType(type) {
        if (args.typeReleases === type) return;
        let viewport = document.getElementById("viewport");

        args.typeReleases = type;
        page = 0;
        lastPage = 0;
        allData = [];
        updateInfo = false;
        releaseIds.clear();
        switch (type) {
            case 0:
                filterArgs = { sort: 0, status_id: null, category_id: null };
                break;

            case 1:
                filterArgs.status_id = 2;
                filterArgs.category_id = null;
                break;

            case 2:
                filterArgs.status_id = 3;
                filterArgs.category_id = null;
                break;

            case 3:
                filterArgs.status_id = 1;
                filterArgs.category_id = null;
                break;

            case 4:
                filterArgs.category_id = 2;
                filterArgs.status_id = null;
                break;
        }

        firstData = loadFirstPage();
        viewport.scrollTop = 0;
    }

    setViewportScrollEvent(async (e) => {
        if (
            e.srcElement.scrollTop >= e.srcElement.scrollHeight - 2000 &&
            !updateInfo && page < lastPage
        ) {
            updateInfo = true;
            const currentList = firstData;
            try {
                const data = await fetchPage(page + 1);
                if (firstData !== currentList) return;
                page++;
                allData = allData.concat(acceptPage(data, page));
            } catch (error) {
                console.error(error);
            } finally {
                if (firstData === currentList) updateInfo = false;
            }
        }
    });
</script>

<MetaInfo subTitle="Главная" />

<div class="releases-type flex-row">
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 0}
        onclick={() => setReleasesType(0)}>Последние</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 1}
        onclick={() => setReleasesType(1)}>Онгоинги</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 2}
        onclick={() => setReleasesType(2)}>Анонсы</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 3}
        onclick={() => setReleasesType(3)}>Завершенные</button
    >
    <button
        class="releases-type-title flex-column"
        class:selected={args?.typeReleases == 4}
        onclick={() => setReleasesType(4)}>Фильмы</button
    >
</div>
<div class="releases-container flex-column">
    {#await firstData}
        <Preloader />
    {:then releases}
        {#each releases as Release}
            <AnimeRowItem anime={Release} />
        {/each}
        {#each allData as Release}
            <AnimeRowItem anime={Release} />
        {/each}
    {:catch}
        <div class="catalog-error" role="status">
            <p>Не удалось загрузить каталог</p>
            <BaseMainButton onClickCallback={() => (firstData = loadFirstPage())}>
                Повторить
            </BaseMainButton>
        </div>
    {/await}
</div>

<style>
    .catalog-error {
        margin: 2rem auto;
        text-align: center;
    }

    .releases-container {
        width: 100%;
        height: 100%;
    }

    .releases-type {
        width: 100%;
        height: 50px;
        justify-content: center;
        align-items: center;
        position: sticky;
        top: 0;
        background-color: var(--background-color);
        z-index: 1;
    }

    .releases-type-title {
        margin-right: auto;
        height: 100%;
        padding-left: 20px;
        padding-right: 20px;
        display: flex;
        justify-content: center;
        align-items: center;
        color: var(--third-text-color);
        transition: all 0.3s ease;
        font-weight: 400;
        font-size: 16px;
        position: relative;
    }

    .releases-type-title:hover {
        cursor: pointer;
        background-color: var(--alt-background-color);
    }

    .releases-type-title:last-child {
        margin-right: 80px;
    }

    .releases-type-title:first-child {
        margin-left: 80px;
    }

    .selected {
        font-weight: bold;
        color: var(--main-text-color);
    }

    .selected:hover {
        background-color: var(--background-color);
        cursor: default;
    }

    .selected::after {
        content: "";
        position: absolute;
        bottom: 0;
        left: 0;
        width: 100%;
        height: 2px;
        background-color: var(--main-text-color);
        animation: line-grow 0.5s cubic-bezier(0.55, 0, 0.1, 1) forwards;
    }

    @keyframes line-grow {
        0% {
            width: 0; /* Линия отсутствует */
            left: 50%;
        }
        100% {
            width: 100%; /* Линия полностью растянута */
            left: 0;
        }
    }
</style>
