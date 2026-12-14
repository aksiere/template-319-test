import {
  ArgsType,
  Field,
  GraphQLISODateTime,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { TransactionStatus } from '../generated/prisma/enums.js';
import type { Transaction } from '../generated/prisma/client.js';

registerEnumType(TransactionStatus, { name: 'TransactionStatus' });

@ObjectType('Transaction')
export class Movement {
  @Field(() => Int) id!: number;
  @Field() amount!: string;
  @Field(() => GraphQLISODateTime) createdAt!: Date;
  @Field(() => TransactionStatus) status!: TransactionStatus;
  @Field(() => Int, { nullable: true }) accountFromId!: number | null;
  @Field(() => Int, { nullable: true }) accountToId!: number | null;
  @Field(() => Int, { nullable: true }) parentId!: number | null;
}

export function movement(row: Transaction): Movement {
  const {
    id,
    amount,
    createdAt,
    status,
    accountFromId,
    accountToId,
    parentId,
  } = row;
  return {
    id,
    amount: amount.toFixed(2),
    createdAt,
    status,
    accountFromId,
    accountToId,
    parentId,
  };
}

@ObjectType()
export class Account {
  @Field(() => Int) id!: number;
  @Field() currency!: string;
  @Field() balance!: string;
  @Field() available!: string;
  @Field(() => [Movement]) transactions!: Movement[];
}

@ObjectType()
export class MonthlyStat {
  @Field() month!: string;
  @Field() currency!: string;
  @Field() income!: string;
  @Field() expense!: string;
  @Field(() => Int) count!: number;
}

@ObjectType()
export class User {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field(() => [Account]) accounts!: Account[];
  @Field(() => [MonthlyStat]) monthlyStats!: MonthlyStat[];
}

@ArgsType()
export class PaymentArgs {
  @Field() amount!: string;
  @Field() idempotencyKey!: string;
}

@ArgsType()
export class AccountArgs extends PaymentArgs {
  @Field(() => Int) accountId!: number;
}

@ArgsType()
export class TransferArgs extends PaymentArgs {
  @Field(() => Int) fromAccountId!: number;
  @Field(() => Int) toAccountId!: number;
}
