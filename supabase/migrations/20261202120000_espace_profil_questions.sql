-- Espace Voyageur : profil enrichi (lot L3 de la maquette v2).
--
-- PUREMENT ADDITIVE, à appliquer à la main (pas encore en prod).
--
--   - `reponses` : réponses aux questions propres au voyage, saisies voyage par
--     voyage dans le Studio (`voyage.questionsVoyageurs`). Clé de la question →
--     réponse (texte, choix ou nombre). Les réponses à une question retirée du
--     voyage sont gardées. Validées par l'application (espaceProfil.js).
--   - `telephone` : téléphone du voyageur lui-même (le contact d'urgence a le sien).
--
-- La table reste fermée (RLS sans policy) : tout passe par Nitro.

ALTER TABLE public.traveler_profiles
  ADD COLUMN IF NOT EXISTS reponses  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS telephone text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'traveler_profiles_reponses_objet') THEN
    ALTER TABLE public.traveler_profiles
      ADD CONSTRAINT traveler_profiles_reponses_objet CHECK (jsonb_typeof(reponses) = 'object');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'traveler_profiles_telephone_longueur') THEN
    ALTER TABLE public.traveler_profiles
      ADD CONSTRAINT traveler_profiles_telephone_longueur CHECK (telephone IS NULL OR char_length(telephone) <= 40);
  END IF;
END $$;

COMMENT ON COLUMN public.traveler_profiles.reponses IS 'Réponses aux questions du voyage (Sanity voyage.questionsVoyageurs) : clé de la question → réponse.';
COMMENT ON COLUMN public.traveler_profiles.telephone IS 'Téléphone du voyageur (Espace Voyageur).';
