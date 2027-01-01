const config = {
    compilerOptions: {
        warningFilter: (warning) => {
            const ignore = [
                'legacy_mode_deprecated',
                'slot_element_deprecated',
                'event_directive_deprecated',
                'class_directive_deprecated',
                'svelte_component_deprecated',
                'svelte_self_deprecated',
                'action_deprecated',
                'a11y_media_has_caption',
                'a11y_no_redundant_roles',
                'a11y_consider_explicit_label',
                'a11y_no_noninteractive_tabindex',
                'a11y_click_events_have_key_events',
                'a11y_no_static_element_interactions',
                'a11y_no_noninteractive_element_interactions',
            ]
            return !ignore.includes(warning.code)
        },
    }
};

module.exports = config;
