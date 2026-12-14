BEGIN;

-- The fixture supplies explicit ids, which bypass nextval().
SELECT setval(pg_get_serial_sequence('users', 'id'), max(id)) FROM users;
SELECT setval(pg_get_serial_sequence('accounts', 'id'), max(id)) FROM accounts;
SELECT setval(pg_get_serial_sequence('transactions', 'id'), max(id)) FROM transactions;

CREATE UNIQUE INDEX users_name_key ON users(name);
CREATE INDEX accounts_user_id_idx ON accounts(user_id);
ALTER TABLE transactions
  ALTER COLUMN amount TYPE numeric(18,2) USING amount::numeric(18,2),
  ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN idempotency_key varchar(128),
  ADD CONSTRAINT amount_positive CHECK (amount > 0 AND amount <> 'NaN'::numeric),
  ADD CONSTRAINT distinct_endpoints CHECK (account_from IS DISTINCT FROM account_to),
  DROP CONSTRAINT transactions_account_from_fkey,
  DROP CONSTRAINT transactions_account_to_fkey,
  DROP CONSTRAINT transactions_parent_id_fkey;
ALTER TABLE transactions
  ADD FOREIGN KEY (account_from) REFERENCES accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD FOREIGN KEY (account_to) REFERENCES accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD FOREIGN KEY (parent_id) REFERENCES transactions(id) ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX transactions_idempotency_key_key ON transactions(idempotency_key);
CREATE INDEX transactions_account_from_created_at_id_idx ON transactions(account_from, created_at, id);
CREATE INDEX transactions_account_to_created_at_id_idx ON transactions(account_to, created_at, id);
CREATE INDEX transactions_parent_id_idx ON transactions(parent_id);

-- Each movement contributes a leg to each affected account. Only an
-- unresolved outgoing hold reduces spending power beyond the posted total.
CREATE VIEW wallet_entries AS
SELECT account_from AS account_id, account_to AS peer_id, created_at,
       CASE WHEN status = 'COMPLETED' THEN -amount ELSE 0 END AS delta,
       CASE WHEN status = 'HELD' AND NOT EXISTS (
         SELECT 1 FROM transactions child
         WHERE child.parent_id = t.id AND child.status IN ('COMPLETED','FAILED')
       ) THEN amount ELSE 0 END AS reserved
FROM transactions t WHERE account_from IS NOT NULL AND status <> 'FAILED'
UNION ALL
SELECT account_to, account_from, created_at, amount, 0
FROM transactions WHERE account_to IS NOT NULL AND status = 'COMPLETED';

CREATE VIEW wallet_balances AS
SELECT a.id, a.user_id, a.currency,
       COALESCE(sum(e.delta), 0.00) AS balance,
       COALESCE(sum(e.delta - e.reserved), 0.00) AS available
FROM accounts a LEFT JOIN wallet_entries e ON e.account_id = a.id
GROUP BY a.id;

COMMIT;
