import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderStylesheet } from '../src/ui/styles.ts';
import { readFileSync } from 'node:fs';


function rule(css: string, selector: string): string {
  const start = css.includes(selector + '{') ? css.indexOf(selector + '{') : css.indexOf(selector.trim() + ' {');
  assert.notEqual(start, -1, 'Missing CSS rule: ' + selector);
  const end = css.indexOf('}', start);
  return css.slice(start + selector.length + 1, end);
}


describe('sales tax form spacing', () => {
  it('places the save action in its own row and separates it from the next heading', () => {
    const css = renderStylesheet();
    assert.ok(rule(css, '.form-actions').includes('margin-top:12px'));
    assert.ok(rule(css, '.panel form').includes('margin-bottom:20px'));
    assert.ok(rule(css, '.panel-subheading').includes('padding-top:16px'));
    const client = readFileSync(new URL('../src/ui/client-js.ts', import.meta.url), 'utf8');
    assert.ok(client.includes("const actions = el('div', { class: 'form-actions' });"));
    assert.ok(client.includes('Save company profile'));
    assert.ok(client.includes("el('h2', { class: 'panel-subheading' }, '50-state nexus tracker')"));
  });
});
