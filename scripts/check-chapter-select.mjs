import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';

test('chapter previews keep offline JPEG data out of the HTML parser', {
  skip: !module.registerHooks && 'Node 22.15+ for CSS imports'
}, async t => {
  const hooks = module.registerHooks({load(url, context, next) {
    if (url.endsWith('/chapter-select.css')) return {format:'module', shortCircuit:true, source:''};
    return next(url, context);
  }});
  t.after(() => hooks.deregister());
  const {chapterPicker} = await import('../src/ui/chapter-select.js');
  const photos = ['landing','outpost','industry','garden','spaceport','blue-mars'];
  const chapters = [1,2,3,4,5,6].map(i => ({key:i===6 ? 'blue_mars' : 'ch'+i, name:'Chapter '+i}));
  const buttons = [], campaign = [], launches = [];
  const targets = {
    '#chsel': {append:button => buttons.push(button)},
    '.chapterCampaign': {append:button => campaign.push(button)}
  };
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  globalThis.document = {createElement:() => ({
    image: {},
    set innerHTML(html) { assert.doesNotMatch(html, /data:image|journey[/]/); },
    querySelector(selector) { return selector === 'img' ? this.image : targets[selector]; }
  })};
  const classic = {};
  chapterPicker(chapters, i => launches.push(i), classic);
  assert.equal(campaign[0], classic);
  assert.deepEqual(buttons.map(b => b.image.src), photos.map(name => 'journey/'+name+'.jpg'));
  for (const button of buttons) button.onclick();
  assert.deepEqual(launches, [0,1,2,3,4,5]);
});
