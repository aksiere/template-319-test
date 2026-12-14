import { expect, test } from '@jest/globals';
import { parseAmount } from '../../dist/wallet/ledger.service.js';

test.each([
  '0',
  '0.00',
  '-1',
  '1.001',
  '1e2',
  'NaN',
  'Infinity',
  ' 1',
  '+1',
  '00.1',
  '10000000000000000.00',
  '',
])('rejects %j', (value) => {
  expect(() => parseAmount(value)).toThrow();
});
test('retains cents above the safe integer range', () => {
  expect(parseAmount('9999999999999999.99').toFixed(2)).toBe(
    '9999999999999999.99',
  );
  expect(parseAmount('0.1').plus(parseAmount('0.20')).toFixed(2)).toBe('0.30');
});
