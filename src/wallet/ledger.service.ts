import { Injectable } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { movement, type PaymentArgs } from './types.js';

function reject(message: string, code = 'BAD_USER_INPUT'): never {
  throw new GraphQLError(message, { extensions: { code } });
}

export function parseAmount(value: string) {
  if (!/^(0|[1-9]\d{0,15})(\.\d{1,2})?$/.test(value)) {
    reject(
      'Use a decimal string with at most 16 integer and 2 fractional digits.',
    );
  }
  const amount = new Prisma.Decimal(value);
  if (!amount.isPositive() || amount.isZero())
    reject('Amount must be positive.');
  return amount;
}

@Injectable()
export class LedgerService {
  constructor(private readonly db: PrismaService) {}

  async post(
    { amount: value, idempotencyKey: key }: PaymentArgs,
    from: number | null,
    to: number | null,
  ) {
    const amount = parseAmount(value);
    const ids = [from, to].filter((id): id is number => id !== null);
    if (from === to || ids.some((id) => !Number.isInteger(id) || id <= 0))
      reject('Use distinct positive account IDs.');
    if (!/^[a-zA-Z0-9._:-]{1,128}$/.test(key))
      reject('Invalid idempotency key.');

    return this.db.$transaction(
      async (tx) => {
        // Serialize even conflicting payloads for a single key. A hash collision
        // only queues unrelated requests. Equality uses the full unique key.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
        const previous = await tx.transaction.findUnique({
          where: { idempotencyKey: key },
        });
        if (previous) {
          if (
            previous.accountFromId !== from ||
            previous.accountToId !== to ||
            !previous.amount.equals(amount)
          )
            reject(
              'Key already used for a different payment.',
              'IDEMPOTENCY_CONFLICT',
            );
          return movement(previous);
        }

        const accounts = await tx.$queryRaw<{ id: number; currency: string }[]>`
        SELECT id, currency FROM accounts WHERE id IN (${Prisma.join(ids)})
        ORDER BY id FOR UPDATE`;
        if (accounts.length !== ids.length)
          reject('Unknown account.', 'NOT_FOUND');
        if (accounts.some((a) => a.currency !== accounts[0].currency))
          reject('Currency conversion is not supported.', 'CURRENCY_MISMATCH');

        // A separate READ COMMITTED statement sees the previous lock owner's commit.
        if (from !== null) {
          const [source] = await tx.$queryRaw<{ available: Prisma.Decimal }[]>`
          SELECT available FROM wallet_balances WHERE id = ${from}`;
          if (!source || source.available.lessThan(amount))
            reject('Insufficient available funds.', 'INSUFFICIENT_FUNDS');
        }
        const result = await tx.transaction.create({
          data: {
            accountFromId: from,
            accountToId: to,
            amount,
            idempotencyKey: key,
            status: 'COMPLETED',
          },
        });
        return movement(result);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 10000,
      },
    );
  }
}
