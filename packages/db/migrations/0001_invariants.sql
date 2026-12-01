-- Reforço no banco (defesa em profundidade). Invariantes preservados também no app (@orquestra/core).

-- ===== Ledger append-only: proibir UPDATE/DELETE em movements =====
CREATE OR REPLACE FUNCTION movements_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'movements is append-only (ledger): % não permitido', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_movements_no_update ON movements;
CREATE TRIGGER trg_movements_no_update BEFORE UPDATE ON movements
  FOR EACH ROW EXECUTE FUNCTION movements_append_only();

DROP TRIGGER IF EXISTS trg_movements_no_delete ON movements;
CREATE TRIGGER trg_movements_no_delete BEFORE DELETE ON movements
  FOR EACH ROW EXECUTE FUNCTION movements_append_only();

-- ===== audit_events append-only =====
DROP TRIGGER IF EXISTS trg_audit_no_update ON audit_events;
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION movements_append_only();
DROP TRIGGER IF EXISTS trg_audit_no_delete ON audit_events;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION movements_append_only();

-- ===== Row-Level Security multi-tenant (RECOMENDADO; habilitar com sessão app.tenant_id) =====
-- TODO(segurança): aplicar RLS por tabela:
--   ALTER TABLE skus ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY tenant_isolation ON skus USING (tenant_id = current_setting('app.tenant_id', true));
-- (replicar para movements, batches, purchase_orders, ...). Pendência documentada; ver README.

-- ===== Saldo materializado pode ser reconstruído da soma do ledger =====
-- View de verificação (saldo = soma do ledger append-only):
CREATE OR REPLACE VIEW v_stock_ledger_sum AS
SELECT tenant_id, sku_id, store_id, warehouse_id, lot_id,
       SUM(CASE WHEN direction = 'in' THEN base_qty ELSE -base_qty END) AS atual_ledger
FROM movements
GROUP BY tenant_id, sku_id, store_id, warehouse_id, lot_id;
