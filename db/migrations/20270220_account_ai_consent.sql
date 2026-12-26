-- Personal acknowledgement and optional AI grant receipts only; no prompts,
-- transcripts, audio, birthdates, IP addresses, names or business data.
CREATE TABLE private.account_ai_consent (
 user_id uuid NOT NULL, shop_id uuid NOT NULL, revision uuid NOT NULL DEFAULT gen_random_uuid(),
 terms_version text NOT NULL, privacy_version text NOT NULL, ai_version text NOT NULL,
 adult_confirmed boolean NOT NULL DEFAULT false, ai_text boolean NOT NULL DEFAULT false,
 ai_design boolean NOT NULL DEFAULT false, cloud_audio boolean NOT NULL DEFAULT false,
 automatic_turns boolean NOT NULL DEFAULT false, private_memory boolean NOT NULL DEFAULT false,
 recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,shop_id),
 FOREIGN KEY(user_id,shop_id) REFERENCES public.studio_memberships(user_id,shop_id) ON DELETE CASCADE,
 CHECK(adult_confirmed OR NOT(ai_text OR ai_design OR cloud_audio OR automatic_turns OR private_memory))
);
ALTER TABLE private.account_ai_consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_ai_consent FROM PUBLIC,anon,authenticated;
CREATE TABLE private.account_ai_consent_receipts (
 user_id uuid NOT NULL, shop_id uuid NOT NULL, revision uuid NOT NULL, terms_version text NOT NULL,
 privacy_version text NOT NULL, ai_version text NOT NULL, adult_confirmed boolean NOT NULL,
 ai_text boolean NOT NULL, ai_design boolean NOT NULL, cloud_audio boolean NOT NULL,
 automatic_turns boolean NOT NULL, private_memory boolean NOT NULL,
 source text NOT NULL CHECK(source IN ('registration','settings','withdrawal','membership-change')),
 recorded_at timestamptz NOT NULL, PRIMARY KEY(user_id,shop_id,revision),
 FOREIGN KEY(user_id,shop_id) REFERENCES public.studio_memberships(user_id,shop_id) ON DELETE CASCADE
);
ALTER TABLE private.account_ai_consent_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_ai_consent_receipts FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.revoke_membership_ai_consent() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private AS $$
BEGIN
 WITH changed AS (UPDATE private.account_ai_consent SET revision=gen_random_uuid(),adult_confirmed=false,ai_text=false,ai_design=false,cloud_audio=false,automatic_turns=false,private_memory=false,recorded_at=now()
 WHERE user_id=NEW.user_id AND shop_id=NEW.shop_id RETURNING *)
 INSERT INTO private.account_ai_consent_receipts(user_id,shop_id,revision,terms_version,privacy_version,ai_version,adult_confirmed,ai_text,ai_design,cloud_audio,automatic_turns,private_memory,recorded_at,source)
 SELECT user_id,shop_id,revision,terms_version,privacy_version,ai_version,adult_confirmed,ai_text,ai_design,cloud_audio,automatic_turns,private_memory,recorded_at,'membership-change' FROM changed;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.revoke_membership_ai_consent() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER revoke_membership_ai_consent AFTER UPDATE OF status,role ON public.studio_memberships FOR EACH ROW WHEN ((OLD.status='active' AND NEW.status<>'active') OR OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION private.revoke_membership_ai_consent();
