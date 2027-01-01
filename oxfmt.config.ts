import { defineConfig } from 'oxfmt';

export default defineConfig({
  printWidth: 120,
  singleQuote: true,
  // The texts of agents, skills and docs stay as they were written, and so does what oxlint leaves out.
  // .claude, compare and cook are notes and tries beside the product, outside of git.
  ignorePatterns: [
    '.claude',
    'compare',
    'cook',
    '**/*.md',
    '**/*.html',
    '**/*.svg',
    'package-lock.json',
    'designs',
    'web/src/scenery',
  ],
});
