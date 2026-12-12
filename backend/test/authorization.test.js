import test from 'node:test';
import assert from 'node:assert/strict';
import { isAuthorizedUsername, peerUsername } from '../src/utils/authorization.js';

const users = ['first-user', 'second-user'];

test('only the two configured usernames are authorized', () => {
  assert.equal(isAuthorizedUsername('first-user', users), true);
  assert.equal(isAuthorizedUsername('second-user', users), true);
  assert.equal(isAuthorizedUsername('third-user', users), false);
  assert.equal(isAuthorizedUsername('', users), false);
});

test('each authorized account resolves only to the other account', () => {
  assert.equal(peerUsername('first-user', users), 'second-user');
  assert.equal(peerUsername('second-user', users), 'first-user');
  assert.equal(peerUsername('third-user', users), null);
});

test('missing seed configuration never authorizes a username', () => {
  assert.equal(isAuthorizedUsername('first-user', []), false);
  assert.equal(peerUsername('first-user', []), null);
});
