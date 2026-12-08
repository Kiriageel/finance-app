// Controllo del codice (npm run lint): errori veri e dipendenze complete di useMemo/useCallback/useEffect.
module.exports = {
  root: true,
  env: { browser: true, es2022: true, node: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  settings: { react: { version: '18.3' } },
  plugins: ['react', 'react-hooks'],
  extends: ['eslint:recommended', 'plugin:react/recommended', 'plugin:react/jsx-runtime', 'plugin:react-hooks/recommended'],
  globals: { __VERSIONE_APP__: 'readonly', __URL_PRODUZIONE__: 'readonly', PublicKeyCredential: 'readonly' },
  ignorePatterns: ['dist', 'node_modules', 'public/sw.js'],
  rules: {
    'react/prop-types': 'off',
    'react/no-unescaped-entities': 'off',
    'no-unused-vars': ['warn', { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^(_|React$)' }],
    'no-empty': ['error', { allowEmptyCatch: true }],
    'no-useless-escape': 'off' // solo stile: le regex esistenti funzionano
  }
};
