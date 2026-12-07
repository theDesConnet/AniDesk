<script>
    import { createEventDispatcher } from "svelte";
    import TextboxElement from "./TextboxElement.svelte";
    import BaseMainButton from "../buttons/BaseMainButton.svelte";
    import InfoElement from "./InfoElement.svelte";

    const dispatch = createEventDispatcher();

    export let showed;
    dispatch("setTitle", "Смена почты");

    let isSaving = false;

    let unsavedParams = {
        currentPassword: "",
        oldEmail: "",
        newEmail: "",
    };

    const emailHint = profileSettings.main?.email_hint;
    let confirmation = null;
    let code = "";
    let warn = null;

    async function changeEmail() {
        const newEmail = unsavedParams.newEmail.trim();
        const currentEmail = unsavedParams.oldEmail.trim();
        if (!newEmail || !currentEmail || !unsavedParams.currentPassword) {
            warn = "Заполните все поля";
            return;
        }

        warn = null;
        isSaving = true;
        try {
            const result = await anixApi.profilePreference.changeEmail({
                current_password: unsavedParams.currentPassword,
                current_email: currentEmail,
                new_email: newEmail,
            });
            if (result.code === 0 && result.hash) {
                confirmation = { new_email: newEmail, hash: result.hash };
                unsavedParams.currentPassword = "";
            } else {
                warn = "Не удалось отправить код. Проверьте почту и пароль.";
            }
        } catch {
            warn = "Не удалось отправить код";
        } finally {
            isSaving = false;
        }
    }

    async function verifyEmail() {
        if (!/^\d+$/.test(code.trim())) {
            warn = "Введите код из письма";
            return;
        }

        warn = null;
        isSaving = true;
        try {
            const result = await anixApi.profilePreference.changeEmailVerify({
                ...confirmation,
                code: Number(code.trim()),
            });
            if (result.code === 0) {
                anixApi.profilePreference.my().then((settings) => {
                    if (settings.code === 0) profileSettings.main = settings;
                }).catch(console.error);
                dispatch("closeModal");
            } else {
                warn = "Не удалось подтвердить код. Проверьте его или запросите новый.";
            }
        } catch {
            warn = "Не удалось подтвердить смену почты";
        } finally {
            isSaving = false;
        }
    }
</script>

{#if showed}
    <div class="modal-title">Смена почты</div>
    <div class="modal-content">
        <div class="center">
            {#if warn}
                <InfoElement
                    title="Внимание"
                    description={warn}
                    type="warning"
                />
            {/if}
            {#if !confirmation}
                <TextboxElement
                    title="Текущий пароль"
                    type="password"
                    placeholder="Текущий пароль"
                    onChangeCallback={(e) =>
                        (unsavedParams.currentPassword = e.target.value)}
                    required={true}
                    disabled={isSaving}
                />
                <TextboxElement
                    title="Текущая почта"
                    type="email"
                    placeholder={emailHint ?? "Текущая почта"}
                    onChangeCallback={(e) =>
                        (unsavedParams.oldEmail = e.target.value)}
                    required={true}
                    disabled={isSaving}
                />
                <TextboxElement
                    title="Новая почта"
                    type="email"
                    placeholder="myemail@example.com"
                    onChangeCallback={(e) =>
                        (unsavedParams.newEmail = e.target.value)}
                    required={true}
                    disabled={isSaving}
                />
                <BaseMainButton
                    style="primary"
                    type="submit"
                    isLoading={isSaving}
                    disabled={isSaving}
                    borderRadius={6}
                    onClickCallback={changeEmail}
                    width="80%">Отправить код</BaseMainButton
                >
            {:else}
                <TextboxElement
                    title="Код из письма"
                    placeholder={confirmation.new_email}
                    onChangeCallback={(e) => (code = e.target.value)}
                    required={true}
                    disabled={isSaving}
                />
                <BaseMainButton
                    style="primary"
                    type="submit"
                    isLoading={isSaving}
                    disabled={isSaving}
                    borderRadius={6}
                    onClickCallback={verifyEmail}
                    width="80%">Подтвердить смену почты</BaseMainButton
                >
                <BaseMainButton
                    style="primary"
                    disabled={isSaving}
                    borderRadius={6}
                    onClickCallback={() => {
                        confirmation = null;
                        code = "";
                        warn = null;
                    }}
                    width="80%">Вернуться к данным</BaseMainButton
                >
            {/if}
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
