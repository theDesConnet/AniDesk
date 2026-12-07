<script>
    import { createEventDispatcher } from "svelte";
    import TextboxElement from "./TextboxElement.svelte";
    import BaseMainButton from "../buttons/BaseMainButton.svelte";
    import InfoElement from "./InfoElement.svelte";

    const dispatch = createEventDispatcher();

    export let showed;
    dispatch("setTitle", "Смена пароля");

    let isSaving = false;

    let unsavedParams = {
        currentPassword: null,
        newPassword: null,
        repeatPassword: null
    }

    let warn = null;

    async function changePassword() {
        isSaving = true;

        if (unsavedParams.currentPassword == null || unsavedParams.newPassword == null || unsavedParams.repeatPassword == null) {
            warn = "Заполните все поля";
            isSaving = false;
            return;
        }

        if (unsavedParams.newPassword != unsavedParams.repeatPassword) {
            warn = "Пароли не совпадают";
            isSaving = false;
            return;
        }

        try {
            const res = await anixApi.profilePreference.changePassword({
                current_password: unsavedParams.currentPassword,
                new_password: unsavedParams.newPassword,
            });
            if (res.code === 0 && res.token) {
                setAnixSession({ ...anixSession, token: res.token });
                dispatch("closeModal");
            } else {
                warn = "Не удалось сменить пароль";
            }
        } catch {
            warn = "Не удалось сменить пароль";
        } finally {
            isSaving = false;
        }

    }
</script>

{#if showed}
    <div class="modal-title">Смена пароля</div>
    <div class="modal-content">
        <div class="center">
            {#if warn}
            <InfoElement title="Внимание" description={warn} type="warning" />
            {/if}
            <TextboxElement
                title="Текущий пароль"
                type="password"
                placeholder="Текущий пароль"
                onChangeCallback={(e) => (unsavedParams.currentPassword = e.target.value)}
                required={true}
                disabled={isSaving}
            />
            <TextboxElement
                title="Новый пароль"
                type="password"
                placeholder="Новый пароль"
                onChangeCallback={(e) => (unsavedParams.newPassword = e.target.value)}
                required={true}
                disabled={isSaving}
            />
            <TextboxElement
                title="Повторите пароль"
                type="password"
                placeholder="Повторите пароль"
                onChangeCallback={(e) => (unsavedParams.repeatPassword = e.target.value)}
                required={true}
                disabled={isSaving}
            />
            <BaseMainButton style="primary" type="submit" isLoading={isSaving} disabled={isSaving} borderRadius={6} onClickCallback={async () => await changePassword()} width="80%">Изменить пароль</BaseMainButton>
        </div>
    </div>
{/if}

<style>
    .center {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
    }
</style>
