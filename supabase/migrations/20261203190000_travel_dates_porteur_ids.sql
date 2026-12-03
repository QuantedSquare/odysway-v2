-- Portage, Lot 7a (E1) : porteurs d'une date de départ.
--
-- `travel_dates.porteur_ids` : ids Sanity des documents `porteur` du voyage
-- (`voyage.porteurs[]._ref`), posés avec `travel_type_prefix` à la création et
-- à la modification d'une date (add-date, [dateId].put.js) et recalculés sur les
-- dates futures quand le voyage change dans Sanity (webhook revalidate).
-- Tableau et pas colonne unique : un voyage peut avoir plusieurs porteurs.
-- Vide pour un voyage qui n'est pas en portage (règle shared/portage.js).
--
-- Additive et rejouable. Le défaut constant n'oblige pas à réécrire la table.

alter table public.travel_dates
  add column if not exists porteur_ids text[] not null default '{}';

comment on column public.travel_dates.porteur_ids is
  'Ids Sanity des documents porteur du voyage (portage seulement, vide sinon). Écrit par odysway-v2, shared/portage.js (champsTypeDate).';

-- Filtre par porteur dans Ulysse : porteur_ids @> array['<id>'].
create index if not exists travel_dates_porteur_ids_gin
  on public.travel_dates using gin (porteur_ids);
