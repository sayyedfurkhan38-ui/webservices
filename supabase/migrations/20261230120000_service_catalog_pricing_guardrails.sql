-- Migration snapshot matching production apply_migration create_service_catalog_pricing_guardrails_20261230.
CREATE TABLE IF NOT EXISTS public.service_catalog (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sku text NOT NULL UNIQUE,
 category_id text NOT NULL,
 category_name text NOT NULL,
 name text NOT NULL,
 description text NOT NULL DEFAULT '',
 provider text NOT NULL DEFAULT 'Unassigned',
 readiness text NOT NULL DEFAULT 'NOT_AVAILABLE' CHECK (readiness IN ('BLOCKED','PARTIALLY_LIVE','NOT_AVAILABLE')),
 pricing_unit text NOT NULL,
 catalog_price_inr numeric(14,6) NOT NULL CHECK (catalog_price_inr >= 0),
 wholesale_cost_inr numeric(14,6),
 min_markup_multiplier numeric(8,4) NOT NULL DEFAULT 2.0 CHECK (min_markup_multiplier >= 1.8),
 sell_price_inr numeric(14,6) NOT NULL,
 gst_rate numeric(5,4) NOT NULL DEFAULT 0.18 CHECK (gst_rate = 0.18),
 is_metered boolean NOT NULL DEFAULT true,
 is_base_platform boolean NOT NULL DEFAULT false,
 variant_of text,
 pricing_multiplier numeric(8,4) NOT NULL DEFAULT 1.0 CHECK (pricing_multiplier > 0),
 sla_tier text,
 resource_caps jsonb NOT NULL DEFAULT '{}'::jsonb,
 max_tokens integer,
 max_provider_cost_usd_per_1m numeric(14,6),
 provider_config jsonb NOT NULL DEFAULT '{}'::jsonb,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT service_catalog_sell_price_guard CHECK (wholesale_cost_inr IS NULL OR sell_price_inr >= wholesale_cost_inr * 1.8),
 CONSTRAINT service_catalog_sell_price_formula CHECK (sell_price_inr >= GREATEST(catalog_price_inr, COALESCE(wholesale_cost_inr * min_markup_multiplier, 0)))
);
CREATE INDEX IF NOT EXISTS service_catalog_category_active_idx ON public.service_catalog(category_id, active);
CREATE INDEX IF NOT EXISTS service_catalog_provider_idx ON public.service_catalog(provider);
ALTER TABLE public.service_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_catalog FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_catalog TO service_role;

CREATE TABLE IF NOT EXISTS public.service_user_quotas (
 user_id text NOT NULL,
 sku text NOT NULL REFERENCES public.service_catalog(sku) ON DELETE CASCADE,
 max_units numeric(18,6) NOT NULL CHECK (max_units >= 0),
 period text NOT NULL DEFAULT 'month' CHECK (period IN ('hour','day','month')),
 hard_limit boolean NOT NULL DEFAULT true,
 used_units numeric(18,6) NOT NULL DEFAULT 0 CHECK (used_units >= 0),
 period_started_at timestamptz NOT NULL DEFAULT date_trunc('month', now()),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, sku, period)
);
ALTER TABLE public.service_user_quotas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_user_quotas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_user_quotas TO service_role;

ALTER TABLE public.resources
 ADD COLUMN IF NOT EXISTS service_sku text,
 ADD COLUMN IF NOT EXISTS cpu_cu numeric(10,4),
 ADD COLUMN IF NOT EXISTS memory_gb numeric(10,4),
 ADD COLUMN IF NOT EXISTS storage_gb numeric(12,4),
 ADD COLUMN IF NOT EXISTS max_cpu_cu numeric(10,4),
 ADD COLUMN IF NOT EXISTS max_memory_gb numeric(10,4),
 ADD COLUMN IF NOT EXISTS max_storage_gb numeric(12,4),
 ADD COLUMN IF NOT EXISTS overage_rate_inr_per_gb_hour numeric(14,6),
 ADD COLUMN IF NOT EXISTS hard_quota_enabled boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS resources_user_service_sku_idx ON public.resources(user_id, service_sku);

CREATE OR REPLACE FUNCTION public.enforce_service_catalog_pricing()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.wholesale_cost_inr IS NOT NULL AND NEW.wholesale_cost_inr < 0 THEN RAISE EXCEPTION 'wholesale_cost_inr cannot be negative'; END IF;
 IF NEW.min_markup_multiplier < 1.8 THEN RAISE EXCEPTION 'min_markup_multiplier must be at least 1.8x'; END IF;
 NEW.sell_price_inr := GREATEST(NEW.catalog_price_inr, COALESCE(NEW.wholesale_cost_inr * NEW.min_markup_multiplier, 0));
 IF NEW.wholesale_cost_inr IS NOT NULL AND NEW.sell_price_inr < NEW.wholesale_cost_inr * 1.8 THEN RAISE EXCEPTION 'SKU blocked: sell price is below 1.8x wholesale cost'; END IF;
 NEW.updated_at := now();
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_service_catalog_pricing ON public.service_catalog;
CREATE TRIGGER trg_service_catalog_pricing BEFORE INSERT OR UPDATE OF catalog_price_inr, wholesale_cost_inr, min_markup_multiplier, sell_price_inr ON public.service_catalog FOR EACH ROW EXECUTE FUNCTION public.enforce_service_catalog_pricing();

CREATE OR REPLACE FUNCTION public.service_price_with_gst(p_sku text)
RETURNS TABLE (sku text, subtotal_inr numeric, gst_inr numeric, total_inr numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT c.sku,c.sell_price_inr,round(c.sell_price_inr*c.gst_rate,2),round(c.sell_price_inr*(1+c.gst_rate),2)
 FROM public.service_catalog c WHERE c.sku=p_sku AND c.active=true;
$$;
REVOKE ALL ON FUNCTION public.service_price_with_gst(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_price_with_gst(text) TO service_role;

INSERT INTO public.service_catalog
 (sku,category_id,category_name,name,description,provider,readiness,pricing_unit,catalog_price_inr,wholesale_cost_inr,min_markup_multiplier,sell_price_inr,is_metered,is_base_platform,resource_caps,provider_config)
VALUES
 ('compute-nvidia-a100-80gb','compute','Compute','NVIDIA A100 80GB','Training and large-batch inference','E2E Networks','BLOCKED','GPU-hour',349,NULL,2.0,349,true,false,'{}','{}'),
 ('compute-nvidia-l40s','compute','Compute','NVIDIA L40S','Inference and rendering workhorse','E2E Networks','BLOCKED','GPU-hour',179,NULL,2.0,179,true,false,'{}','{}'),
 ('compute-nvidia-h100-80gb-spot','compute','Compute','NVIDIA H100 80GB Spot','Interruptible hourly capacity','E2E Networks','BLOCKED','GPU-hour',179,NULL,2.0,179,true,false,'{}','{}'),
 ('compute-nvidia-h100-80gb-ondemand','compute','Compute','NVIDIA H100 80GB On-Demand','On-demand hourly capacity','E2E Networks','BLOCKED','GPU-hour',599,NULL,2.0,599,true,false,'{}','{}'),
 ('compute-nvidia-l4-24gb','compute','Compute','NVIDIA L4 24GB','Inference and graphics workloads','E2E Networks','BLOCKED','GPU-hour',89,NULL,2.0,89,true,false,'{}','{}'),
 ('compute-crunch-cseries-vm','compute','Compute','Crunch cSeries VM','Compute-optimized virtual machines','E2E Networks','BLOCKED','VM-hour',6.5,NULL,2.0,6.5,true,false,'{}','{}'),
 ('compute-crunch-mseries-vm','compute','Compute','Crunch mSeries VM','Memory-optimized virtual machines','E2E Networks','BLOCKED','VM-hour',7.5,NULL,2.0,7.5,true,false,'{}','{}'),
 ('storage-volume-blocks','storage','Storage','Volume Blocks','NVMe block volume capacity','Unassigned','NOT_AVAILABLE','GB-month',9.9,NULL,2.0,9.9,true,false,'{}','{}'),
 ('storage-backup-snapshots','disaster-recovery','Disaster Recovery','Backup Snapshots','Point-in-time VM snapshots','Unassigned','NOT_AVAILABLE','GB-month',6,NULL,2.0,6,true,false,'{}','{}'),
 ('networking-private-network','networking','Networking','Private Network','Private network and peering capacity','Unassigned','NOT_AVAILABLE','network-hour',5.5,NULL,2.0,5.5,true,false,'{}','{}'),
 ('database-db-backups-pitr','database','Database','DB Backups PITR','Point-in-time database recovery storage','Neon (branching only)','NOT_AVAILABLE','GB-month',20,NULL,2.0,20,true,false,'{}','{}'),
 ('messaging-event-triggers','messaging','Messaging','Event Triggers','Cloudflare Queues/Workers event trigger delivery','Cloudflare Queues/Workers','NOT_AVAILABLE','million-events',45,NULL,2.0,45,true,false,'{}','{"provider_route":"cloudflare-queues-workers"}'),
 ('messaging-message-queue','messaging','Messaging','Message Queue','Managed queue operations','Cloudflare Queues','NOT_AVAILABLE','million-requests',45,NULL,2.0,45,true,false,'{}','{"provider_route":"cloudflare-queues"}'),
 ('messaging-webhook-gateway','messaging','Messaging','Webhook Gateway','Signed webhook delivery via Cloudflare Workers/Queues','Cloudflare Workers/Queues','NOT_AVAILABLE','million-requests',45,NULL,2.0,45,true,false,'{}','{"provider_route":"cloudflare-workers-queues"}'),
 ('messaging-transactional-email','messaging','Messaging','Transactional Email','Transactional email delivery','Resend','BLOCKED','thousand-emails',2.5,NULL,2.0,2.5,true,false,'{}','{}'),
 ('api-management-api-gateway','api-management','API Management','API Gateway','Managed API routing requests','Unassigned','NOT_AVAILABLE','million-requests',35,NULL,2.0,35,true,false,'{}','{}'),
 ('devops-container-registry','devops','DevOps','Container Registry','Private OCI image storage','Unassigned','NOT_AVAILABLE','GB-month',2.5,NULL,2.0,2.5,true,false,'{}','{}'),
 ('governance-audit-logs','governance','Governance','Audit Logs','Retained audit log storage','Supabase (internal)','PARTIALLY_LIVE','GB-month',2,NULL,2.0,2,true,false,'{}','{}'),
 ('database-crunch-postgres-base','database','Database','Crunch Postgres Base','Base tier resource limits','Neon','BLOCKED','hour',4.9,NULL,2.0,4.9,true,false,'{"cpu_cu":0.5,"memory_gb":1,"storage_gb":10,"overage_billing":"per_gb_hour"}','{}'),
 ('database-crunch-mysql-base','database','Database','Crunch MySQL Base','Base tier resource limits','Unassigned','NOT_AVAILABLE','hour',4.9,NULL,2.0,4.9,true,false,'{"cpu_cu":0.5,"memory_gb":1,"storage_gb":10,"overage_billing":"per_gb_hour"}','{}'),
 ('database-crunch-redis-base','database','Database','Crunch Redis Base','Base tier resource limits','Upstash Redis','BLOCKED','hour',4.9,NULL,2.0,4.9,true,false,'{"cpu_cu":0.5,"memory_gb":1,"storage_gb":10,"overage_billing":"per_gb_hour"}','{}'),
 ('database-vector-search-base','database','Database','Vector Search Base','Base tier resource limits','Neon (pgvector)','BLOCKED','hour',4.9,NULL,2.0,4.9,true,false,'{"cpu_cu":0.5,"memory_gb":1,"storage_gb":10,"overage_billing":"per_gb_hour"}','{}'),
 ('database-document-database-base','database','Database','Document Database Base','Base tier resource limits','Unassigned','NOT_AVAILABLE','hour',4.9,NULL,2.0,4.9,true,false,'{"cpu_cu":0.5,"memory_gb":1,"storage_gb":10,"overage_billing":"per_gb_hour"}','{}')
ON CONFLICT (sku) DO UPDATE SET
 catalog_price_inr=EXCLUDED.catalog_price_inr,
 sell_price_inr=EXCLUDED.sell_price_inr,
 min_markup_multiplier=EXCLUDED.min_markup_multiplier,
 resource_caps=EXCLUDED.resource_caps,
 provider_config=EXCLUDED.provider_config,
 updated_at=now();
