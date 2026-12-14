const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { request, query } = require('./client.cjs');

async function user(name, index = 0) {
  const result = await request(query, { name }, index);
  assert.equal(result.errors, undefined, JSON.stringify(result.errors));
  return result.data.user;
}
function mutation(operation, accounts, amount, key = randomUUID(), index = 0) {
  return request(
    `mutation($key:String!,$value:String!){
    payment:${operation}(${accounts}, amount:$value, idempotencyKey:$key) {
      id amount status accountFromId accountToId createdAt
    }
  }`,
    { key, value: amount },
    index,
  );
}
function ok(result) {
  assert.equal(result.errors, undefined, JSON.stringify(result.errors));
  assert.equal(result.data.payment.status, 'COMPLETED');
  return result.data.payment;
}
function error(result, code) {
  assert.equal(
    result.errors?.[0]?.extensions.code,
    code,
    JSON.stringify(result),
  );
}

test('README responses match the API for all three users', async () => {
  const readme = readFileSync('README.md', 'utf8').replaceAll('\r\n', '\n');
  assert.ok(readme.includes(query));
  const responses = [...readme.matchAll(/```json\n([\s\S]*?)\n```/g)];
  assert.equal(responses.length, 3);
  for (const [index, name] of ['Alice', 'Bob', 'Charlie'].entries()) {
    assert.deepEqual(
      await request(query, { name }, index),
      JSON.parse(responses[index][1]),
    );
  }
});

test('seeded balances, holds, partial captures, failures and UTC boundaries', async () => {
  const alice = await user('Alice');
  assert.deepEqual(
    alice.accounts.map((a) => [a.currency, a.balance, a.available]),
    [
      ['USD', '5723.68', '5423.68'],
      ['USD', '501.23', '301.23'],
      ['EUR', '972.62', '972.62'],
      ['GBP', '0.00', '0.00'],
    ],
  );
  assert.equal(
    alice.accounts[0].transactions[0].createdAt,
    '2025-12-15T09:00:00.000Z',
  );
  assert.equal(alice.accounts[3].transactions.length, 0);
  assert.deepEqual(alice.monthlyStats[1], {
    month: '2026-01',
    income: '2550.40',
    expense: '265.66',
    count: 7,
  });
  const bob = await user('Bob', 1);
  assert.equal(bob.accounts[2].available, '116.67');
  assert.deepEqual(bob.monthlyStats.at(-1), {
    month: '2026-04',
    income: '400.00',
    expense: '400.00',
    count: 2,
  });
  const charlie = await user('Charlie');
  assert.equal(
    charlie.accounts[0].transactions[0].createdAt,
    '2026-01-01T01:00:00.000Z',
  );
  assert.equal(charlie.accounts[0].available, '1047.23');
  assert.equal(charlie.accounts[1].available, '0.00');
  assert.equal(await user('Nobody'), null);
  assert.deepEqual((await user('Dave')).accounts, []);
});

test('fragments, aliases, separate currencies and exact names', async () => {
  const result =
    await request(`query {user(name:"Alice"){ ...Report } other:user(name:"alice"){id} }
 fragment Report on User { list:accounts{id history:transactions{id}} monthlyStats{month currency} }`);
  assert.equal(result.data.other.id, 4);
  assert.equal(result.data.user.list[0].history[0].id, 1);
  assert.deepEqual(
    result.data.user.monthlyStats
      .filter((x) => x.month === '2026-02')
      .map((x) => x.currency),
    ['EUR', 'USD'],
  );
});

test('invalid inputs and reserved money never produce a posting', async () => {
  error(
    await mutation('withdraw', 'accountId:102', '301.24'),
    'INSUFFICIENT_FUNDS',
  );
  error(await mutation('deposit', 'accountId:9999', '1'), 'NOT_FOUND');
  error(await mutation('withdraw', 'accountId:201', '-1'), 'BAD_USER_INPUT');
  error(await mutation('deposit', 'accountId:201', '0.001'), 'BAD_USER_INPUT');
  error(
    await mutation('transfer', 'fromAccountId:101,toAccountId:101', '1'),
    'BAD_USER_INPUT',
  );
  error(
    await mutation('transfer', 'fromAccountId:101,toAccountId:103', '1'),
    'CURRENCY_MISMATCH',
  );
  assert.equal((await user('Alice')).accounts[1].available, '301.23');
});

test('concurrent retries commit once across instances and reject reused keys', async () => {
  const key = randomUUID();
  const before = (await user('alice')).accounts[0];
  const payments = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      mutation('deposit', 'accountId:401', '0.10', key, i),
    ),
  );
  const first = ok(payments[0]);
  assert.ok(first.id > 70);
  payments.forEach((p) => assert.deepEqual(ok(p), first));
  assert.deepEqual(
    ok(await mutation('deposit', 'accountId:401', '0.1', key, 1)),
    first,
  );
  error(
    await mutation('withdraw', 'accountId:401', '0.10', key),
    'IDEMPOTENCY_CONFLICT',
  );
  error(
    await mutation('deposit', 'accountId:401', '0.11', key),
    'IDEMPOTENCY_CONFLICT',
  );
  const after = (await user('alice', 1)).accounts[0];
  assert.equal(after.transactions.length, before.transactions.length + 1);
  assert.equal(after.balance, (Number(before.balance) + 0.1).toFixed(2));
});

test('two competing debits can spend the source only once', async () => {
  const before = (await user('Charlotte')).accounts[0].available;
  const key = randomUUID();
  const results = await Promise.all(
    [0, 1].map((i) =>
      mutation('withdraw', 'accountId:501', before, key + i, i),
    ),
  );
  const win = results.findIndex((r) => r.data?.payment);
  assert.notEqual(win, -1, JSON.stringify(results));
  error(results[1 - win], 'INSUFFICIENT_FUNDS');
  assert.equal((await user('Charlotte', 1)).accounts[0].available, '0.00');
  assert.deepEqual(
    ok(await mutation('withdraw', 'accountId:501', before, key + win, 1 - win)),
    ok(results[win]),
  );
  ok(await mutation('deposit', 'accountId:501', before));
});

test('opposing transfers preserve total, stay atomic and are visible on both replicas', async () => {
  const balances = async () =>
    Promise.all(
      ['alice', 'Charlotte'].map(
        async (name, i) => (await user(name, i)).accounts[0].balance,
      ),
    );
  const before = await balances();
  const send = (i) =>
    mutation(
      'transfer',
      i % 2
        ? 'fromAccountId:501,toAccountId:401'
        : 'fromAccountId:401,toAccountId:501',
      '0.25',
      randomUUID(),
      i,
    );
  (await Promise.all(Array.from({ length: 10 }, (_, i) => send(i)))).forEach(
    ok,
  );
  assert.deepEqual(await balances(), before);
  const payment = ok(await send(0));
  assert.equal(payment.accountToId, 501);
  assert.deepEqual(await balances(), [
    (Number(before[0]) - 0.25).toFixed(2),
    (Number(before[1]) + 0.25).toFixed(2),
  ]);
  ok(await send(1));
});
