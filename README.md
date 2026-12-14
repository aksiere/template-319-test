# Wallet

GraphQL wallet built with NestJS, Prisma and PostgreSQL. Two stateless API
instances serve requests through nginx. This is an AI-assisted reference
implementation. [DECISIONS.md](DECISIONS.md) records the technical choices
and separates them from the owner's personal review.

## Start

Run `docker compose up` (or `make up`) with Docker Compose v2. On first
start the migration job installs the schema and fixtures. Wait for nginx
to start, then check the service.

```sh
docker compose ps
curl -fsS http://127.0.0.1:3000/health
curl -fsS http://127.0.0.1:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ user(name: \"Alice\") { name accounts { id currency balance available } } }"}'
```

The two app containers listen on port 3917 internally. Only nginx publishes
a host port. Use `WALLET_PORT` to change it. After edits run `docker compose up --build`.
`make down` retains data. Only remove the database volume when intentionally
resetting a disposable environment.

**Deployment boundary.** Compose defaults to a loopback-only demo with
sample accounts, no authentication and a known database password. Before
exposing this service, disable demo mode (`WALLET_DEMO=false`), provision
a strong `WALLET_API_TOKEN` and a URL-safe `POSTGRES_PASSWORD` before first
initialization, and use TLS at the ingress. Authenticated requests use
`Authorization: Bearer <token>`. The token grants administrative access to
all wallets. A trusted upstream must enforce end-user access, rate limits
and payment authorization. Use a separate restricted runtime database role
and a migration credential for a live deployment. The bundled fixture
migration is for this exercise only.

## Query

```graphql
query Wallet($name: String!) {
  user(name: $name) {
    name
    accounts {
      currency
      balance
      available
      transactions { amount createdAt }
    }
    monthlyStats {
      month
      income
      expense
      count
    }
  }
}
```

Pass `{"name":"Alice"}`, `{"name":"Bob"}` or `{"name":"Charlie"}` as variables.
Names are exact and case-sensitive. An unknown name returns `user: null`.
Add `id` to accounts to identify them in mutations. Amounts are positive
decimal strings. Account balances can be signed. History includes every
status, ordered by time and then ID. Request `status accountFromId accountToId parentId`
to distinguish holds, direction and linked entries.

Statistics group external settled cash flows by UTC month and currency.
Request `monthlyStats { month currency income expense count }` to label each
row. The original selection above omits currency. For Alice and Bob, pairs
of rows for the same month are EUR then USD. All single rows in the three
examples are USD. No exchange rate is assumed.

## Payments

Run each mutation separately. The examples change the seeded balances.

```graphql
mutation Fund {
  deposit(accountId: 101, amount: "20.00", idempotencyKey: "example-fund-1") {
    id amount status createdAt
  }
}

mutation Spend {
  withdraw(accountId: 101, amount: "5.00", idempotencyKey: "example-spend-1") {
    id amount status createdAt
  }
}

mutation Send {
  transfer(fromAccountId: 101, toAccountId: 201, amount: "10.00", idempotencyKey: "example-send-1") {
    id accountFromId accountToId amount status createdAt
  }
}
```

Supply a unique key per logical payment (1–128 ASCII letters, digits,
dots, underscores, colons or hyphens). After a timeout retry the same key
and payload. A committed request replays its original transaction. A changed
payload returns `IDEMPOTENCY_CONFLICT`. Failed attempts do not reserve keys.
Other domain errors use `errors[].extensions.code` with `BAD_USER_INPUT`,
`NOT_FOUND`, `INSUFFICIENT_FUNDS` or `CURRENCY_MISMATCH`. Only same-currency
transfers between distinct accounts are supported.

## Development and verification

With Node.js 22.23+ or 24, run `npm ci`, `npm run lint` and `npm test`.
The last command builds the application and runs Jest. To run natively,
set `DATABASE_URL` to an empty PostgreSQL database, run
`npx prisma migrate deploy`, then `npm run start:prod` (port 3917 by default).
Start another process on a different `PORT` to test both directly.

Use **only a disposable seeded database** for `npm run test:e2e`. Tests
write real payments to accounts 401 and 501. The default endpoint is the
Compose gateway. To exercise two processes directly, set
`WALLET_URLS=http://127.0.0.1:3918/graphql,http://127.0.0.1:3919/graphql`.
The suite also reads `WALLET_API_TOKEN` if configured. The
[CI workflow](.github/workflows/wallet.yml) builds both images, checks
replica count and runs the HTTP tests through nginx.

## Captured responses

The following responses came from the query above on the original seed,
before the first write. Accounts are sorted by ID. The table shows
`balance / available` in the account currency.

| User | Account | Currency | Balance | Available |
| --- | ---: | :---: | ---: | ---: |
| Alice | 101 | USD | 5723.68 | 5423.68 |
| Alice | 102 | USD | 501.23 | 301.23 |
| Alice | 103 | EUR | 972.62 | 972.62 |
| Alice | 104 | GBP | 0.00 | 0.00 |
| Bob | 201 | USD | 620.57 | 560.57 |
| Bob | 202 | EUR | 309.40 | 309.40 |
| Bob | 203 | EUR | 150.00 | 116.67 |
| Charlie | 301 | USD | 1047.23 | 1047.23 |
| Charlie | 302 | GBP | 0.00 | 0.00 |

### Alice

<details>
<summary>Full GraphQL response</summary>

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "currency": "USD",
          "balance": "5723.68",
          "available": "5423.68",
          "transactions": [
            {
              "amount": "2500.10",
              "createdAt": "2025-12-15T09:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-01-02T10:00:00.000Z"
            },
            {
              "amount": "0.20",
              "createdAt": "2026-01-02T10:05:00.000Z"
            },
            {
              "amount": "45.67",
              "createdAt": "2026-01-05T18:00:00.000Z"
            },
            {
              "amount": "45.67",
              "createdAt": "2026-01-06T03:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "amount": "199.99",
              "createdAt": "2026-01-20T14:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-01-25T11:00:00.000Z"
            },
            {
              "amount": "20.00",
              "createdAt": "2026-01-31T23:59:59.999Z"
            },
            {
              "amount": "0.30",
              "createdAt": "2026-02-01T00:00:00.000Z"
            },
            {
              "amount": "12.34",
              "createdAt": "2026-02-01T04:30:00.000Z"
            },
            {
              "amount": "49.99",
              "createdAt": "2026-02-03T11:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-02-10T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-02-11T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-02-12T10:00:00.000Z"
            },
            {
              "amount": "150.00",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "75.25",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "1100.00",
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "amount": "100.00",
              "createdAt": "2026-02-28T22:00:00.000Z"
            },
            {
              "amount": "300.00",
              "createdAt": "2026-03-05T10:00:00.000Z"
            },
            {
              "amount": "80.00",
              "createdAt": "2026-03-06T10:00:00.000Z"
            },
            {
              "amount": "64.50",
              "createdAt": "2026-03-07T10:00:00.000Z"
            },
            {
              "amount": "25.00",
              "createdAt": "2026-03-08T10:00:00.000Z"
            },
            {
              "amount": "25.00",
              "createdAt": "2026-03-09T10:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2026-03-12T09:00:00.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-04-01T12:00:00.000Z"
            },
            {
              "amount": "9.97",
              "createdAt": "2026-12-01T08:00:00.000Z"
            }
          ]
        },
        {
          "currency": "USD",
          "balance": "501.23",
          "available": "301.23",
          "transactions": [
            {
              "amount": "1000.00",
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "amount": "1.23",
              "createdAt": "2026-02-01T00:00:01.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-04-01T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "972.62",
          "available": "972.62",
          "transactions": [
            {
              "amount": "1012.00",
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-02-22T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-02-23T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-02-24T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "amount": "0.70",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-04-02T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": []
        }
      ],
      "monthlyStats": [
        {
          "month": "2025-12",
          "income": "2500.10",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-01",
          "income": "2550.40",
          "expense": "265.66",
          "count": 7
        },
        {
          "month": "2026-02",
          "income": "1012.00",
          "expense": "59.97",
          "count": 4
        },
        {
          "month": "2026-02",
          "income": "226.77",
          "expense": "1212.33",
          "count": 10
        },
        {
          "month": "2026-03",
          "income": "20.69",
          "expense": "0.10",
          "count": 3
        },
        {
          "month": "2026-03",
          "income": "2500.10",
          "expense": "64.50",
          "count": 2
        },
        {
          "month": "2026-12",
          "income": "0.00",
          "expense": "9.97",
          "count": 1
        }
      ]
    }
  }
}
```

</details>

### Bob

<details>
<summary>Full GraphQL response</summary>

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "currency": "USD",
          "balance": "620.57",
          "available": "560.57",
          "transactions": [
            {
              "amount": "1800.00",
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "amount": "250.00",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "125.00",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "150.00",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "75.25",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "amount": "88.88",
              "createdAt": "2026-03-01T07:59:59.999Z"
            },
            {
              "amount": "400.00",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-15T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-16T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-17T10:00:00.000Z"
            },
            {
              "amount": "60.00",
              "createdAt": "2026-03-18T10:00:00.000Z"
            },
            {
              "amount": "10.00",
              "createdAt": "2026-03-19T10:00:00.000Z"
            },
            {
              "amount": "400.00",
              "createdAt": "2026-04-05T10:00:00.000Z"
            },
            {
              "amount": "400.00",
              "createdAt": "2026-04-20T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "309.40",
          "available": "309.40",
          "transactions": [
            {
              "amount": "460.00",
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "0.70",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-26T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "150.00",
          "available": "116.67",
          "transactions": [
            {
              "amount": "200.00",
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "33.33",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "100.00",
              "createdAt": "2026-03-04T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "income": "1800.00",
          "expense": "250.00",
          "count": 2
        },
        {
          "month": "2026-02",
          "income": "460.00",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-02",
          "income": "125.00",
          "expense": "575.25",
          "count": 3
        },
        {
          "month": "2026-03",
          "income": "0.10",
          "expense": "0.70",
          "count": 2
        },
        {
          "month": "2026-03",
          "income": "10.00",
          "expense": "489.18",
          "count": 6
        },
        {
          "month": "2026-04",
          "income": "400.00",
          "expense": "400.00",
          "count": 2
        }
      ]
    }
  }
}
```

</details>

### Charlie

<details>
<summary>Full GraphQL response</summary>

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "currency": "USD",
          "balance": "1047.23",
          "available": "1047.23",
          "transactions": [
            {
              "amount": "1000.00",
              "createdAt": "2026-01-01T01:00:00.000Z"
            },
            {
              "amount": "250.00",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "77.77",
              "createdAt": "2026-01-22T10:00:00.000Z"
            },
            {
              "amount": "125.00",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-02-05T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-02-06T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "5000.00",
              "createdAt": "2026-03-03T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": [
            {
              "amount": "300.00",
              "createdAt": "2026-03-04T10:00:00.000Z"
            },
            {
              "amount": "300.00",
              "createdAt": "2026-03-05T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "income": "1250.00",
          "expense": "77.77",
          "count": 3
        },
        {
          "month": "2026-02",
          "income": "0.00",
          "expense": "245.00",
          "count": 2
        },
        {
          "month": "2026-03",
          "income": "120.00",
          "expense": "0.00",
          "count": 1
        }
      ]
    }
  }
}
```

</details>
