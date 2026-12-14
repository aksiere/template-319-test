import { Args, Info, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  GraphQLError,
  Kind,
  type GraphQLResolveInfo,
  type SelectionSetNode,
} from 'graphql';
import { LedgerService } from './wallet/ledger.service.js';
import { AccountArgs, Movement, TransferArgs, User } from './wallet/types.js';
import { UserService } from './wallet/user.service.js';

// Walk schema field names rather than response aliases. A skipped branch
// may over-fetch, but fragments must never produce a missing result.
function selection(info: GraphQLResolveInfo) {
  const fields = new Set<string>();
  const visited = new Set<string>();
  function visit(set?: SelectionSetNode) {
    for (const node of set?.selections ?? []) {
      if (node.kind === Kind.FRAGMENT_SPREAD) {
        const name = node.name.value;
        if (visited.has(name)) continue;
        visited.add(name);
        visit(info.fragments[name].selectionSet);
      } else {
        if (node.kind === Kind.FIELD) fields.add(node.name.value);
        visit(node.selectionSet);
      }
    }
  }
  info.fieldNodes.forEach((node) => visit(node.selectionSet));
  return {
    accounts: fields.has('accounts'),
    transactions: fields.has('transactions'),
    monthlyStats: fields.has('monthlyStats'),
  };
}

@Resolver()
export class AppResolver {
  constructor(
    private readonly users: UserService,
    private readonly ledger: LedgerService,
  ) {}

  @Query(() => String)
  ping(): string {
    return 'pong';
  }

  @Query(() => User, { nullable: true })
  user(@Args('name') name: string, @Info() info: GraphQLResolveInfo) {
    if (!name.trim() || name.length > 128 || name.includes('\0'))
      throw new GraphQLError('Invalid user name.', {
        extensions: { code: 'BAD_USER_INPUT' },
      });
    return this.users.getUser(name, selection(info));
  }

  @Mutation(() => Movement)
  deposit(@Args() args: AccountArgs) {
    return this.ledger.post(args, null, args.accountId);
  }

  @Mutation(() => Movement)
  withdraw(@Args() args: AccountArgs) {
    return this.ledger.post(args, args.accountId, null);
  }

  @Mutation(() => Movement)
  transfer(@Args() args: TransferArgs) {
    return this.ledger.post(args, args.fromAccountId, args.toAccountId);
  }
}
