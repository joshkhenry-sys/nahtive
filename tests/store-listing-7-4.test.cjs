const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const {apple,google,subscription} = JSON.parse(fs.readFileSync(path.join(root,'docs/store/metadata-en-US.json'),'utf8'));
test('Store metadata fits field limits', () => {
  for (const [field,limit] of [[apple.name,30],[apple.subtitle,30],[apple.promotional_text,170],[apple.description,4000],[google.name,30],[google.short_description,80],[google.full_description,4000]]) assert.ok([...field].length <= limit);
  assert.ok(Buffer.byteLength(apple.keywords,'utf8') <= 100);
});
test('Premium copy preserves planned subscriber policy and draft billing status', () => {
  for (const description of [apple.description,google.full_description]) {
    assert.match(description,/60 minutes of live Converse per account per month/);
    assert.doesNotMatch(description,/unlimited/i);
  }
  assert.equal(subscription.intended_us_monthly_price,'19.99 USD');
  assert.match(subscription.native_status,/Not activated/);
});
test('Support and deletion information is linked without claiming automatic deletion', () => {
  const support=fs.readFileSync(path.join(root,'support/index.html'),'utf8');
  const homepage=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.match(support,/id="delete-account"/);
  assert.match(support,/mailto:joshk\.henry@gmail\.com/);
  assert.match(support,/href="\/privacy"/);
  assert.match(support,/href="\/terms"/);
  assert.match(homepage,/href="\/support"[^>]*>Support<\/a>/);
  assert.equal(google.account_deletion_url,'https://www.nahtive.com/support#delete-account');
  assert.equal(apple.support_url,'https://www.nahtive.com/support');
});
