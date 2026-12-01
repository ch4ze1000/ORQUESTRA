-- Row-Level Security multi-tenant. Defesa em profundidade. Requer sessão app.tenant_id setada por request/transação.
-- Aplicação no app deve `SET LOCAL app.tenant_id = '<tenant>'`. NUNCA confiar só na aplicação.
-- HONESTIDADE: não aplicado contra PostgreSQL vivo neste ambiente. Testar com role de app sem BYPASSRLS.

-- helper
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS text AS $$
  SELECT current_setting('app.tenant_id', true);
$$ LANGUAGE sql STABLE;

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'tenants','stores','warehouses','users','skus','suppliers','supplier_skus','batches','movements','stock_balances',
    'reservations','purchase_orders','purchase_order_items','nfes','inventory_counts','approvals','audit_events',
    'webhook_subscriptions','api_keys'
  ]) LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Política por tenant (exceto tabela tenants, isolada por id)
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'stores','warehouses','users','skus','suppliers','supplier_skus','batches','movements','stock_balances',
    'reservations','purchase_orders','nfes','inventory_counts','approvals','audit_events','webhook_subscriptions','api_keys'
  ]) LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING ("tenantId" = app_current_tenant()) WITH CHECK ("tenantId" = app_current_tenant())', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS tenant_isolation ON tenants;
CREATE POLICY tenant_isolation ON tenants USING (id = app_current_tenant()) WITH CHECK (id = app_current_tenant());

-- purchase_order_items não tem tenantId direto; isolar via pedido
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON purchase_order_items;
CREATE POLICY tenant_isolation ON purchase_order_items
  USING (EXISTS (SELECT 1 FROM purchase_orders po WHERE po.id = purchase_order_items."poId" AND po."tenantId" = app_current_tenant()))
  WITH CHECK (EXISTS (SELECT 1 FROM purchase_orders po WHERE po.id = purchase_order_items."poId" AND po."tenantId" = app_current_tenant()));
