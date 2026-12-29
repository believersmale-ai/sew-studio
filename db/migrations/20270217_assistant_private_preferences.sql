-- Individual opt-in preferences, never recordings, transcripts or customer data.
CREATE TABLE private.assistant_preferences (
 user_id uuid NOT NULL, shop_id uuid NOT NULL, revision uuid NOT NULL DEFAULT gen_random_uuid(),
 language text NOT NULL CHECK(language IN ('en-GH','en-GB','en-US','neutral')),
 tone text NOT NULL CHECK(tone IN ('friendly','professional','concise','detailed')),
 garment_audience text NOT NULL CHECK(garment_audience IN ('unspecified','menswear','womenswear','unisex')),
 design_style text NOT NULL CHECK(design_style IN ('unspecified','classic','minimal','bold','traditional','contemporary')),
 work_habit text NOT NULL CHECK(work_habit IN ('unspecified','step-by-step','quick-options','explain-choices')),
 PRIMARY KEY(user_id,shop_id), FOREIGN KEY(user_id,shop_id) REFERENCES public.studio_memberships(user_id,shop_id) ON DELETE CASCADE
);
ALTER TABLE private.assistant_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.assistant_preferences FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.clear_removed_assistant_preferences() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private AS $$
BEGIN DELETE FROM private.assistant_preferences WHERE user_id=NEW.user_id AND shop_id=NEW.shop_id; RETURN NEW; END;
$$;
REVOKE ALL ON FUNCTION private.clear_removed_assistant_preferences() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER clear_removed_assistant_preferences AFTER UPDATE OF status ON public.studio_memberships FOR EACH ROW WHEN (OLD.status='active' AND NEW.status<>'active') EXECUTE FUNCTION private.clear_removed_assistant_preferences();
