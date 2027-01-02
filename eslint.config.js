import js from '@eslint/js'
import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'

export default ts.config(
  { ignores: ['**/.venv/**', 'apps/**/build/', 'core/**/build/', 'web/backup/', '**/dist', '**/.wrangler', '**/node_modules', '**/test-results', '**/playwright-report', 'core/target', 'core/wasm/pkg', 'core/cheat/pkg'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } },
  {
    files: ['web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error',
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/server/**', 'server', 'server/*'], message: 'The web build may not import the room code or its rounds.' }] }],
      // The rule above does not see import(), which is how our pages load each other.
      'no-restricted-syntax': ['error', { selector: 'ImportExpression[source.value=/(^|\\u002F)server(\\u002F|$)/], ImportExpression > TemplateLiteral', message: 'The web build may not import the room code or its rounds.' }],
    },
  },
  // fast-check 5 answers with a promise. Nobody waits for it here, and a failing test still shows a tick.
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', { selector: "ExpressionStatement > CallExpression[callee.object.name='fc'][callee.property.name='assert']", message: 'Return or await fc.assert, or a failing test looks green.' }] },
  },
  // Logs hold no paths and no wording. Only server/src/log.ts may write one, and it names a step and a kind of error.
  { files: ['server/src/**/*.ts'], rules: { 'no-console': 'error' } },
)
