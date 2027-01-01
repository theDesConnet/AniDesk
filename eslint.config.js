const js = require('@eslint/js');
const globals = require('globals');
const svelte = require('eslint-plugin-svelte');

module.exports = [
  {
    ignores: ['node_modules/**', 'public/build/**', 'out/**'],
  },
  js.configs.recommended,
  ...svelte.configs['flat/recommended'],
  {
    rules: {
      'svelte/require-each-key': 'off',
      'svelte/no-at-html-tags': 'off',
      'svelte/no-dom-manipulating': 'off',
      'svelte/no-useless-mustaches': 'off',
    },
  },
  {
    files: ['src/app/**/*.{js,svelte}', 'rollup.config.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        Hls: 'readonly',
        analytics: 'readonly',
        anixApi: 'readonly',
        anixSession: 'writable',
        avaliableGPU: 'writable',
        baseSettings: 'writable',
        discordRPC: 'readonly',
        elecWindow: 'readonly',
        firstRun: 'writable',
        prc: 'readonly',
        profileSettings: 'writable',
        profileSettingsReady: 'writable',
        setAnixSession: 'readonly',
        setViewportScrollEvent: 'readonly',
        settings: 'readonly',
        titleBarAPI: 'readonly',
        updateViewportComponent: 'readonly',
        utils: 'readonly',
        waitForElm: 'readonly',
        winApi: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': 'off',
    },
  },
  {
    files: ['src/*.js', 'src/aptabase/**/*.js', 'test/**/*.js', 'forge.config.js', 'svelte.config.js'],
    languageOptions: {
      globals: globals.node,
      sourceType: 'commonjs',
    },
  },
];
