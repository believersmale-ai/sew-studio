-- Private metadata-only rights workflow and retention governance foundation.
-- No data exports, deletion, contact information, evidence uploads or free text.
CREATE TABLE private.data_protection_reviewer_grants (
 admin_id uuid PRIMARY KEY REFERENCES public.system_admins(id) ON DELETE CASCADE,
 review_requests boolean NOT NULL DEFAULT false, review_retention boolean NOT NULL DEFAULT false,
 granted_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
-- No grants installed: designate and approve named reviewers first.
CREATE TABLE private.privacy_rights_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), revision uuid NOT NULL DEFAULT gen_random_uuid(),
 requester_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 shop_id uuid REFERENCES public.shops(id) ON DELETE SET NULL,
 requester_role text NOT NULL CHECK(requester_role IN ('madam','staff','trainer','trainee')),
 subject text NOT NULL CHECK(subject IN ('self','studio_customer_guidance')),
 type text NOT NULL CHECK(type IN ('access','correction','export','withdraw_processing','close_account','delete_data')),
 category text NOT NULL CHECK(category IN ('account_profile','studio_records_about_me','consent_preferences','account_activity','other_personal_data','studio_customer_records')),
 status text NOT NULL DEFAULT 'received' CHECK(status IN ('received','awaiting_identity','under_review','manual_followup','review_closed','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((subject='self' AND category<>'studio_customer_records') OR (subject='studio_customer_guidance' AND requester_role='madam' AND category='studio_customer_records' AND type<>'close_account'))
);
CREATE UNIQUE INDEX privacy_rights_one_open_type ON private.privacy_rights_requests(requester_id,shop_id,subject,type,category) WHERE status NOT IN ('review_closed','withdrawn');
CREATE INDEX privacy_rights_requester ON private.privacy_rights_requests(requester_id,shop_id,created_at DESC);
CREATE INDEX privacy_rights_queue ON private.privacy_rights_requests(status,created_at);
CREATE TABLE private.privacy_rights_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request_id uuid NOT NULL REFERENCES private.privacy_rights_requests(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 actor_kind text NOT NULL CHECK(actor_kind IN ('requester','reviewer')),
 action text NOT NULL CHECK(action IN ('submit','withdraw','start_identity_review','confirm_identity','manual_followup','close_review')),
 status text NOT NULL CHECK(status IN ('received','awaiting_identity','under_review','manual_followup','review_closed','withdrawn')),
 basis text CHECK(basis IN ('secure_self_identity','verified_customer_authority','duplicate','unable_to_verify','outside_scope','separate_handling_recorded')),
 recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX privacy_rights_events_request ON private.privacy_rights_events(request_id,recorded_at);
CREATE TABLE private.privacy_retention_proposals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),category text NOT NULL,days_after_expiry integer NOT NULL CHECK(days_after_expiry BETWEEN 1 AND 3650),
 proposed_by uuid REFERENCES public.system_admins(id) ON DELETE SET NULL,proposed_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'proposed_only' CHECK(state='proposed_only')
);
CREATE TABLE private.privacy_retention_holds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),revision uuid NOT NULL DEFAULT gen_random_uuid(),category text NOT NULL,
 reason text NOT NULL CHECK(reason IN ('legal_dispute','statutory_retention','investigation','subject_request','other_review')),
 created_by uuid REFERENCES public.system_admins(id) ON DELETE SET NULL,created_at timestamptz NOT NULL DEFAULT now(),
 released_by uuid REFERENCES public.system_admins(id) ON DELETE SET NULL,released_at timestamptz
);
CREATE INDEX privacy_retention_active_holds ON private.privacy_retention_holds(category) WHERE released_at IS NULL;
CREATE TABLE private.privacy_governance_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),admin_id uuid REFERENCES public.system_admins(id) ON DELETE SET NULL,
 action text NOT NULL CHECK(action IN ('queue_read','retention_inventory_read','retention_dry_run','retention_propose','hold_create','hold_release')),
 category text,object_id uuid,recorded_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['data_protection_reviewer_grants','privacy_rights_requests','privacy_rights_events','privacy_retention_proposals','privacy_retention_holds','privacy_governance_audit'] LOOP
  EXECUTE format('ALTER TABLE private.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON private.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
END $$;
