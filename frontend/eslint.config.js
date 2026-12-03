
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),

  // Browser-based React application.
  {
    files: ['src/**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
  },

  // Node.js unit tests and configuration files.
  {
    files: ['test/**/*.js', '*.config.js'],
    extends: [
      js.configs.recommended,
    ],
    languageOptions: {
      globals: globals.nodeBuiltin,
    },
  },

  // Allow intentional property exclusion in Markdown renderers.
  {
    files: ['src/components/RagAnswerBody/RagAnswerBody.jsx'],
    rules: {
      'no-unused-vars': ['error', {
        ignoreRestSiblings: true,
      }],
    },
  },
])
