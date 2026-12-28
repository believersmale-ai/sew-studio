BEGIN;
-- Grandfather only rows existing when this migration runs. Every new order,
-- including imports/API/direct inserts, must use the certification workflow.
ALTER TABLE public.orders ADD COLUMN quality_certification_required boolean NOT NULL DEFAULT false,
 ADD COLUMN quality_revision uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.orders ALTER COLUMN quality_certification_required SET DEFAULT true;
ALTER TABLE private.order_quality_inspections ADD COLUMN quality_revision uuid;

CREATE TABLE private.studio_quality_officer_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 shop_id uuid NOT NULL REFERENCES public.shops(id),
 officer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 revoked_at timestamptz,
 CHECK (revoked_at IS NOT NULL OR revoked_by IS NULL)
);
CREATE UNIQUE INDEX studio_quality_officer_one_active ON private.studio_quality_officer_grants(shop_id,officer_id) WHERE revoked_at IS NULL;
CREATE TABLE private.order_quality_certifications (
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
 shop_id uuid NOT NULL REFERENCES public.shops(id),
 inspection_id uuid NOT NULL REFERENCES private.order_quality_inspections(id) ON DELETE CASCADE,
 quality_revision uuid NOT NULL,
 approver_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 approver_name text NOT NULL,
 officer_grant_id uuid REFERENCES private.studio_quality_officer_grants(id),
 exception_reason text,
 certified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(order_id,inspection_id,quality_revision)
);
REVOKE ALL ON private.studio_quality_officer_grants,private.order_quality_certifications FROM PUBLIC,anon,authenticated;

-- Lock the order before every new inspection. This is the SAME row lock
-- naturally taken by any UPDATE/DELETE of the order, including direct SQL.
-- Stamp the current revision and server time; preserve previous inspection evidence.
CREATE FUNCTION private.stamp_quality_inspection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=NEW.order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Order unavailable' USING ERRCODE='23514'; END IF;
 IF o.quality_certification_required AND
   (o.status IN ('Ready','Collected/Delivered','Completed') OR o.production_stage IN ('Final Approval','Ready for Collection/Delivery','Collected/Delivered'))
 THEN RAISE EXCEPTION 'Reopen production before reinspecting a certified release' USING ERRCODE='23514'; END IF;
 IF o.quality_certification_required AND o.production_stage IS DISTINCT FROM 'Quality Check' THEN
  RAISE EXCEPTION 'Move the order to Quality Check before recording an inspection' USING ERRCODE='23514';
 END IF;
 NEW.quality_revision:=o.quality_revision;
 NEW.created_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.stamp_quality_inspection() FROM PUBLIC;
CREATE TRIGGER order_quality_inspection_lock BEFORE INSERT ON private.order_quality_inspections FOR EACH ROW EXECUTE FUNCTION private.stamp_quality_inspection();

-- Internal helper: role/membership state is checked at CERTIFICATION and again
-- when release is requested. Officer grant is narrow, not a studio role.
CREATE FUNCTION private.quality_eligible_approver(p_shop uuid,p_actor uuid,p_grant uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,private AS $$
DECLARE role_name text;
BEGIN
 SELECT p.role INTO role_name FROM public.profiles p
 JOIN public.studio_memberships m ON m.user_id=p.id AND m.shop_id=p.shop_id AND m.role=p.role AND m.status='active'
 JOIN public.shops s ON s.id=p.shop_id AND s.suspended_at IS NULL
 JOIN auth.users u ON u.id=p.id
 WHERE p.id=p_actor AND p.shop_id=p_shop AND p.is_active AND NOT u.studio_activation_pending
 AND (u.banned_until IS NULL OR u.banned_until<=now())
 FOR SHARE OF p,m,s,u;
 IF NOT FOUND THEN RETURN false; END IF;
 IF role_name='madam' THEN RETURN p_grant IS NULL; END IF;
 IF role_name NOT IN ('trainer','staff') THEN RETURN false; END IF;
 PERFORM 1 FROM private.studio_quality_officer_grants g WHERE g.id=p_grant AND g.shop_id=p_shop AND g.officer_id=p_actor AND g.revoked_at IS NULL FOR SHARE;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION private.quality_eligible_approver(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION private.guard_order_quality_release() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,private AS $$
DECLARE changed_material boolean:=false; reopening boolean:=false; entering_release boolean:=false;
 old_release boolean:=false; new_release boolean; q private.order_quality_inspections%ROWTYPE; c private.order_quality_certifications%ROWTYPE;
 release_stage text; old_log jsonb:='{}'::jsonb;
BEGIN
 new_release:=NEW.status IN ('Ready','Collected/Delivered','Completed') OR coalesce(NEW.production_stage IN ('Final Approval','Ready for Collection/Delivery','Collected/Delivered'),false);
 IF TG_OP='INSERT' THEN
  NEW.quality_certification_required:=true;NEW.quality_revision:=gen_random_uuid();
  entering_release:=new_release;
 ELSE
  -- Never trust a caller to alter or clear enforcement metadata.
  NEW.quality_certification_required:=OLD.quality_certification_required;
  NEW.quality_revision:=OLD.quality_revision;
  old_release:=OLD.status IN ('Ready','Collected/Delivered','Completed') OR coalesce(OLD.production_stage IN ('Final Approval','Ready for Collection/Delivery','Collected/Delivered'),false);
  old_log:=coalesce(OLD.production_log,'{}'::jsonb);
  changed_material:=ROW(NEW.garment_design,NEW.design_image,NEW.customer_id,NEW.assigned_staff_id,NEW.notes) IS DISTINCT FROM ROW(OLD.garment_design,OLD.design_image,OLD.customer_id,OLD.assigned_staff_id,OLD.notes);
  reopening:=old_release AND NOT new_release;
  IF EXISTS(SELECT 1 FROM private.order_quality_inspections WHERE order_id=OLD.id)
    AND (OLD.production_log - ARRAY['Quality Check','Final Approval','Ready for Collection/Delivery','Collected/Delivered'])
        IS DISTINCT FROM (NEW.production_log - ARRAY['Quality Check','Final Approval','Ready for Collection/Delivery','Collected/Delivered'])
  THEN reopening:=true; END IF;
  -- Earlier production changes after inspection invalidate its material revision.
  IF OLD.production_stage IS DISTINCT FROM NEW.production_stage AND NEW.production_stage IS DISTINCT FROM 'Quality Check'
     AND NOT new_release AND EXISTS(SELECT 1 FROM private.order_quality_inspections WHERE order_id=OLD.id)
  THEN reopening:=true; END IF;
  IF NEW.quality_certification_required AND (changed_material OR reopening) THEN
   IF new_release THEN RAISE EXCEPTION 'Reopen production and reinspect after material changes' USING ERRCODE='23514',CONSTRAINT='order_quality_release_required'; END IF;
   NEW.quality_revision:=gen_random_uuid();
  END IF;
  entering_release:=new_release AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.production_stage IS DISTINCT FROM OLD.production_stage);
 END IF;
 -- Stage checklist skips/ticks are also protected, even if current stage
 -- and coarse status remain unchanged.
 FOREACH release_stage IN ARRAY ARRAY['Final Approval','Ready for Collection/Delivery','Collected/Delivered'] LOOP
  IF coalesce(NEW.production_log->release_stage->>'state','') IN ('done','skipped')
  AND NEW.production_log->release_stage IS DISTINCT FROM old_log->release_stage THEN entering_release:=true; END IF;
 END LOOP;
 IF NOT entering_release THEN RETURN NEW; END IF;
 SELECT * INTO q FROM private.order_quality_inspections WHERE order_id=NEW.id ORDER BY created_at DESC,id DESC LIMIT 1;
 IF q.outcome='rework' THEN RAISE EXCEPTION 'Quality inspection failed. Correct defects and record a passing reinspection.' USING ERRCODE='23514',CONSTRAINT='order_quality_release_required'; END IF;
 IF NOT NEW.quality_certification_required THEN RETURN NEW; END IF;
 IF q.id IS NULL OR q.outcome<>'passed' OR q.quality_revision IS DISTINCT FROM NEW.quality_revision THEN
  RAISE EXCEPTION 'Record a current passing quality inspection before release.' USING ERRCODE='23514',CONSTRAINT='order_quality_release_required';
 END IF;
 SELECT * INTO c FROM private.order_quality_certifications WHERE order_id=NEW.id AND shop_id=NEW.shop_id AND inspection_id=q.id AND quality_revision=NEW.quality_revision LIMIT 1;
 IF c.id IS NULL OR NOT private.quality_eligible_approver(NEW.shop_id,c.approver_id,c.officer_grant_id) THEN
  RAISE EXCEPTION 'Current authorized quality certification is required before release.' USING ERRCODE='23514',CONSTRAINT='order_quality_release_required';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_order_quality_release() FROM PUBLIC;
CREATE TRIGGER enforce_order_quality_release BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION private.guard_order_quality_release();
COMMIT;
