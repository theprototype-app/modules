// The README's settings table, from the one table in src/recipe.js. --write puts it in the README.
import fs from 'node:fs';
import { markdownTable } from '../src/recipe.js';

const file = new URL('../README.md', import.meta.url);
if (process.argv.includes('--write')) {
	const text = fs.readFileSync(file, 'utf8');
	fs.writeFileSync(file, text.replace(/(<!-- table from [^\n]*-->\n)[\s\S]*?(\n<!-- end of table -->)/, (_, a, b) => a + markdownTable() + b));
} else console.log(markdownTable());
