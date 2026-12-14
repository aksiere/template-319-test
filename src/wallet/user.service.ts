import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  movement,
  type Account,
  type MonthlyStat,
  type User,
} from './types.js';

export interface Selection {
  accounts: boolean;
  transactions: boolean;
  monthlyStats: boolean;
}

@Injectable()
export class UserService {
  constructor(private readonly db: PrismaService) {}

  getUser(name: string, fields: Selection): Promise<User | null> {
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({ where: { name } });
        if (!user) return null;
        const accounts = fields.accounts
          ? await this.accounts(tx, user.id, fields.transactions)
          : [];
        const monthlyStats = fields.monthlyStats
          ? await this.stats(tx, user.id)
          : [];
        return { ...user, accounts, monthlyStats };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async accounts(
    tx: Prisma.TransactionClient,
    userId: number,
    history: boolean,
  ) {
    const rows = await tx.$queryRaw<Omit<Account, 'transactions'>[]>`
      SELECT id, currency, (balance + 0.00)::text AS balance, (available + 0.00)::text AS available
      FROM wallet_balances WHERE user_id = ${userId} ORDER BY id`;
    const accounts: Account[] = rows.map((row) => ({
      ...row,
      transactions: [],
    }));
    if (history && accounts.length) {
      const byId = new Map(accounts.map((a) => [a.id, a]));
      const ids = [...byId.keys()];
      const entries = await tx.transaction.findMany({
        where: {
          OR: [{ accountFromId: { in: ids } }, { accountToId: { in: ids } }],
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      for (const row of entries) {
        const item = movement(row);
        if (row.accountFromId !== null)
          byId.get(row.accountFromId)?.transactions.push(item);
        if (row.accountToId !== null)
          byId.get(row.accountToId)?.transactions.push(item);
      }
    }
    return accounts;
  }

  private stats(tx: Prisma.TransactionClient, userId: number) {
    return tx.$queryRaw<MonthlyStat[]>`
      SELECT to_char(e.created_at AT TIME ZONE 'UTC','YYYY-MM') AS month, a.currency,
             sum(greatest(e.delta,0.00))::text AS income,
             sum(greatest(-e.delta,0.00))::text AS expense,
             count(*)::int AS count
      FROM wallet_entries e
      JOIN accounts a ON a.id=e.account_id
      LEFT JOIN accounts peer ON peer.id=e.peer_id
      WHERE a.user_id=${userId} AND peer.user_id IS DISTINCT FROM a.user_id AND e.delta <> 0
      GROUP BY 1,2 ORDER BY 1,2`;
  }
}
