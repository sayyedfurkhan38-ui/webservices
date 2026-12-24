-- Remove demo resources and synthetic wallet credits so all accounts start at zero.
DELETE FROM resources
WHERE name IN (
  'web-prod-01',
  'api-prod-01',
  'llm-inference-01',
  'assets-bucket',
  'static-pullzone'
);

DELETE FROM transactions
WHERE description = 'Opening deposit — welcome credit';

UPDATE wallet
SET balance = 0,
    low_balance_threshold = 100,
    auto_paused = true,
    updated_at = now()
WHERE id = 1;
