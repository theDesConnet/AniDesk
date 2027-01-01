import svelte from 'rollup-plugin-svelte';
import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import livereload from 'rollup-plugin-livereload';
import terser from '@rollup/plugin-terser';
import css from 'rollup-plugin-css-only';
import { spawn } from 'child_process';
import { optimize } from 'svgo';

const production = !process.env.ROLLUP_WATCH;

function serve() {
    let server;

    function toExit() {
        if (server) server.kill(0);
    }

    return {
        writeBundle() {
            if (server) return;
            server = spawn('npm', ['run', 'start', '--', '--dev'], {
                stdio: ['ignore', 'inherit', 'inherit'],
                shell: true
            });

            process.on('SIGTERM', toExit);
            process.on('exit', toExit);
        }
    };
}

export default {
    input: 'src/app/app.js',
    output: {
        sourcemap: true,
        format: 'iife',
        name: 'anideskMain',
        file: 'public/build/bundle.js'
    },
    plugins: [
        svelte({
            compilerOptions: {
                dev: !production
            },
            onwarn: (warning, handler) => {
                if ([
                    'legacy_mode_deprecated',
                    'slot_element_deprecated',
                    'event_directive_deprecated',
                    'class_directive_deprecated',
                    'svelte_component_deprecated',
                    'svelte_self_deprecated',
                    'action_deprecated',
                ].includes(warning.code)) return;
                handler(warning);
            }
        }),
        {
            name: 'svg-icons',
            transform(source, id) {
                if (!id.endsWith('.svg')) return null;
                const { data } = optimize(source, {
                    path: id,
                    plugins: ['removeDimensions', 'preset-default'],
                });
                return { code: 'export default ' + JSON.stringify(data), map: { mappings: '' } };
            }
        },
        resolve({
            browser: true,
            dedupe: ['svelte']
        }),
        css({ output: 'bundle.css' }),
        commonjs(),
        !production && serve(),
        !production && livereload('public'),
        production && terser(),
        
    ],
    watch: {
        clearScreen: false
    }
};
