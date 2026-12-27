import js from '@eslint/js'
import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'

export default ts.config(
  { ignores: ['apps/**/build/', '**/dist', '**/.wrangler', '**/node_modules', '**/test-results', '**/playwright-report'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } },
  {
    files: ['web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error',
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/server/**', 'server', 'server/*'], message: 'The web build may not import the room code or its rounds.' }] }],
    },
  },
  // Logs hold no paths and no wording, so the room writes no logs at all.
  { files: ['server/src/**/*.ts'], rules: { 'no-console': 'error' } },
)
