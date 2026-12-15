const test = require('node:test');
const assert = require('node:assert/strict');

// Load modules in order (mirrors manifest.json)
require('../src/shared/defaults.js');
const settings = require('../src/core/settings.js');
const dom = require('../src/core/dom.js');
const theme = require('../src/features/theme.js');
const markdown = require('../src/features/markdown.js');
const emoji = require('../src/features/emoji.js');

test('mergeSettings preserves defaults and clamps invalid values', () => {
  const merged = settings.mergeSettings({
    theme: 'invalid-theme',
    sendBehavior: 'enter',
    threadWidth: 9999,
    compactMode: false,
    quickReactions: ['🔥', '  ', '🚀'],
  });

  assert.equal(merged.theme, 'aubergine');
  assert.equal(merged.sendBehavior, 'enter');
  assert.equal(merged.threadWidth, 760);
  assert.equal(merged.compactMode, false);
  assert.deepEqual(merged.quickReactions, ['🔥', '🚀']);
});

test('mergeSettings clamps low threadWidth to minimum 300', () => {
  const merged = settings.mergeSettings({ threadWidth: 100 });
  assert.equal(merged.threadWidth, 300);
});

test('fuzzyScore ranks exact > prefix > substring > subsequence > miss', () => {
  const exact = dom.fuzzyScore('dev', 'dev');
  const prefix = dom.fuzzyScore('dev', 'dev-ops');
  const substr = dom.fuzzyScore('dev', 'team-dev-chat');
  const subseq = dom.fuzzyScore('dev', 'd_e_v_room');
  const miss = dom.fuzzyScore('xyz', 'dev-ops');

  assert.ok(exact > prefix);
  assert.ok(prefix > substr);
  assert.ok(substr > subseq);
  assert.ok(subseq > 0);
  assert.equal(miss, -1);
});

test('extractUnreadCount parses English and Japanese unread labels', () => {
  assert.equal(dom.extractUnreadCount('Engineering, 5 unread messages'), 5);
  assert.equal(dom.extractUnreadCount('開発チーム、12件の未読'), 12);
  assert.equal(dom.extractUnreadCount('未読メッセージあり'), 1);
  assert.equal(dom.extractUnreadCount('General channel'), 0);
});

test('isIMEComposing detects IME composition states accurately', () => {
  assert.equal(dom.isIMEComposing({ isComposing: true, keyCode: 13, key: 'Enter' }), true);
  assert.equal(dom.isIMEComposing({ isComposing: false, keyCode: 229, key: 'Enter' }), true);
  assert.equal(dom.isIMEComposing({ isComposing: false, keyCode: 13, key: 'Process' }), true);
  assert.equal(dom.isIMEComposing({ isComposing: false, keyCode: 13, key: 'Enter' }), false);
});

test('tokenizeCode preserves exact source text and classifies tokens safely', () => {
  const sample = `const x = 42; // <script>alert("xss")</script>\nreturn "ok";`;
  const tokens = markdown.tokenizeCode(sample);
  const reconstructed = tokens.map((t) => t.text).join('');
  assert.equal(reconstructed, sample);

  const types = new Map(tokens.map((t) => [t.text, t.type]));
  assert.equal(types.get('const'), 'keyword');
  assert.equal(types.get('42'), 'number');
  assert.equal(types.get('// <script>alert("xss")</script>'), 'comment');
  assert.equal(types.get('"ok"'), 'string');
});

test('searchEmojis matches shortcodes, aliases, Japanese keywords, and boosts usage', () => {
  const byAlias = emoji.searchEmojis('lgtm', {});
  assert.equal(byAlias[0].emoji, '👍');

  const byJp = emoji.searchEmojis('ありがとう', {});
  assert.equal(byJp[0].code, 'pray');

  // Exact shortcode match stays first even when another emoji is used often
  const exactFirst = emoji.searchEmojis('heart', { blue_heart: 20 });
  assert.equal(exactFirst[0].code, 'heart');

  // Among similar partial matches, usage boost elevates frequently used emoji
  const boosted = emoji.searchEmojis('_heart', { purple_heart: 10 });
  assert.equal(boosted[0].code, 'purple_heart');
});

test('theme color darkness and scheme detection handle light, dark, and transparent backgrounds', () => {
  assert.equal(theme.isColorDark('rgb(26, 29, 33)'), true);
  assert.equal(theme.isColorDark('rgb(19, 19, 20)'), true);
  assert.equal(theme.isColorDark('rgb(255, 255, 255)'), false);
  assert.equal(theme.isColorDark('rgb(248, 249, 250)'), false);
  assert.equal(theme.isColorDark('rgba(0, 0, 0, 0)'), null);
  assert.equal(theme.detectColorScheme({ theme: 'dark' }), 'dark');
  assert.equal(theme.detectColorScheme({ theme: 'midnight' }), 'dark');
  assert.equal(theme.detectColorScheme({ theme: 'aubergine' }), 'light');
});
