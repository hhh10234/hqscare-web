import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import angular from 'angular-eslint';

const COMMON_PATTERNS = [
  {
    group: ['@core/api/**', '@core/api'],
    message: "Hand-written code must import generated API via '@api/*', not '@core/api'.",
  },
  {
    group: ['../../*'],
    message: "Relative imports must not go beyond one level ('../'). Use layer alias instead.",
  },
];

function makeRestrictedImports(extraPatterns = []) {
  return [
    'error',
    {
      paths: [
        {
          name: '@core/api',
          message: "Hand-written code must import generated API via '@api/*', not '@core/api'.",
        },
      ],
      patterns: [...COMMON_PATTERNS, ...extraPatterns],
    },
  ];
}

export default tseslint.config(
  {
    ignores: [
      'src/app/core/api/**',
      'openapi/**',
      'dist/**',
      'coverage/**',
      '.angular/**',
      '.claude/**',
    ],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
  },
  {
    files: ['src/**/*.ts'],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        {
          assertionStyle: 'never',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': true,
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
        },
      ],
      'no-console': 'error',
      'no-restricted-imports': makeRestrictedImports([]),
    },
  },
  {
    files: ['src/app/core/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@features/**', '@features'],
          message: 'Core layer must not depend on features layer.',
        },
        {
          group: ['@layout/**', '@layout'],
          message: 'Core layer must not depend on layout layer.',
        },
        {
          group: ['../*'],
          message: 'Relative import from core root escapes into sibling layers.',
        },
      ]),
    },
  },
  {
    files: ['src/app/core/*/**/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@features/**', '@features'],
          message: 'Core layer must not depend on features layer.',
        },
        {
          group: ['@layout/**', '@layout'],
          message: 'Core layer must not depend on layout layer.',
        },
      ]),
    },
  },
  {
    files: ['src/app/shared/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@core/**', '@core'],
          message: 'Shared layer must not depend on core layer.',
        },
        {
          group: ['@api/**', '@api'],
          message: 'Shared layer must not depend on generated API models or services.',
        },
        {
          group: ['@features/**', '@features'],
          message: 'Shared layer must not depend on features layer.',
        },
        {
          group: ['@layout/**', '@layout'],
          message: 'Shared layer must not depend on layout layer.',
        },
        {
          group: ['../*'],
          message: 'Relative import from shared root escapes into sibling layers.',
        },
      ]),
    },
  },
  {
    files: ['src/app/shared/*/**/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@core/**', '@core'],
          message: 'Shared layer must not depend on core layer.',
        },
        {
          group: ['@api/**', '@api'],
          message: 'Shared layer must not depend on generated API models or services.',
        },
        {
          group: ['@features/**', '@features'],
          message: 'Shared layer must not depend on features layer.',
        },
        {
          group: ['@layout/**', '@layout'],
          message: 'Shared layer must not depend on layout layer.',
        },
      ]),
    },
  },
  {
    files: ['src/app/layout/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@features/**', '@features'],
          message: 'Layout layer must not depend on features layer.',
        },
        {
          group: ['../*'],
          message: 'Relative import from layout root escapes into sibling layers.',
        },
      ]),
    },
  },
  {
    files: ['src/app/layout/*/**/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@features/**', '@features'],
          message: 'Layout layer must not depend on features layer.',
        },
      ]),
    },
  },
  {
    files: ['src/app/features/*/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@layout/**', '@layout'],
          message: 'Features must not depend on layout.',
        },
        {
          group: ['@features/**', '@features'],
          message:
            'Cross-feature imports via @features/* are forbidden. Feature internal imports must be relative.',
        },
        {
          group: ['../*'],
          message: 'Relative import from feature root escapes into sibling features.',
        },
      ]),
    },
  },
  {
    files: ['src/app/features/*/*/**/*.ts'],
    rules: {
      'no-restricted-imports': makeRestrictedImports([
        {
          group: ['@layout/**', '@layout'],
          message: 'Features must not depend on layout.',
        },
        {
          group: ['@features/**', '@features'],
          message:
            'Cross-feature imports via @features/* are forbidden. Feature internal imports must be relative.',
        },
      ]),
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['src/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {},
  },
);
