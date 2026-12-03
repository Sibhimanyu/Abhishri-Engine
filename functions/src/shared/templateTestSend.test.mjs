import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_NUMBERS, templateTestPlan } from './staffMessages.mjs';

const approved = (submittedText, extra = {}) => ({ status: 'approved', templateId: 'tpl_1', submittedText, ...extra });

test('only the three test numbers are offered', () => {
  assert.deepEqual(TEST_NUMBERS, ['+918825622360', '+919566562440', '+918825765505']);
});

test('a test number in any written form is accepted and sent in Arattai form', () => {
  const t = { signInCode: approved({ title: '', body: 'Your code is {code}.' }) };
  for (const typed of ['8825622360', '+91 88256 22360', '918825622360', '+918825622360']) {
    const plan = templateTestPlan('signInCode', t, typed);
    assert.equal(plan.error, undefined, typed);
    assert.equal(plan.to, '918825622360');
  }
});

test('any other number is refused', () => {
  const t = { signInCode: approved({ title: '', body: 'Your code is {code}.' }) };
  for (const typed of ['9876543210', '', null, '8825622361']) {
    assert.match(templateTestPlan('signInCode', t, typed).error, /test numbers/);
  }
});

test('the sign-in code is sent as an authentication template with its sample code', () => {
  const t = { signInCode: approved({ title: '', body: 'Your code is {code}.' }) };
  const plan = templateTestPlan('signInCode', t, '9566562440');
  assert.deepEqual(plan, { to: '919566562440', templateId: 'tpl_1', type: 'authentication', values: { code: '482915' } });
});

test('other events are transaction templates filled with their own sample values', () => {
  const body = '{requester} sent {itemTitle} for approval.\n{link}';
  const t = { approvalRequested: approved({ title: 'Approval needed', body }) };
  const plan = templateTestPlan('approvalRequested', t, '8825765505');
  assert.equal(plan.type, 'transaction');
  assert.equal(plan.values.requester, 'Lakshmi');
  assert.ok(plan.values.item_title);
  assert.equal(plan.values.link, undefined, 'the link is fixed template text, not a value');
});

test('the values fill exactly the placeholders of the approved text, not the edited wording', () => {
  const t = { signInCode: approved({ title: '', body: 'Code {code}' }) };
  assert.deepEqual(Object.keys(templateTestPlan('signInCode', t, '8825622360').values), ['code']);
});

test('a template that is not approved cannot be tested', () => {
  for (const state of [undefined, { status: 'under_review', templateId: 'x' }, { status: 'approved' }]) {
    assert.match(templateTestPlan('signInCode', { signInCode: state }, '8825622360').error, /approved/);
  }
});

test('an unknown event is refused', () => {
  assert.match(templateTestPlan('nope', {}, '8825622360').error, /Unknown/);
});
