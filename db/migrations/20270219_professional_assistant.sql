CREATE TABLE private.professional_assistant_platform_daily (
 day date PRIMARY KEY, used integer NOT NULL CHECK(used BETWEEN 0 AND 12)
);
CREATE TABLE private.professional_assistant_shop_daily (
 shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
 day date NOT NULL, used integer NOT NULL CHECK(used BETWEEN 0 AND 3),
 last_started_at timestamptz NOT NULL, lease_id uuid, lease_until timestamptz,
 PRIMARY KEY(shop_id,day),CHECK((lease_id IS NULL)=(lease_until IS NULL))
);

ALTER TABLE private.professional_assistant_platform_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.professional_assistant_shop_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.professional_assistant_platform_daily,private.professional_assistant_shop_daily FROM anon,authenticated;
