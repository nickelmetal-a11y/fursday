-- Host ID: Fursday keeps only the document type (PAN, driving licence, voter ID)
-- and its last four characters. The full number is never sent or stored.
alter table public.sitter_pii add column if not exists id_type text;
alter table public.sitter_pii add column if not exists id_last4 text;

alter table public.sitter_pii drop constraint if exists sitter_pii_id_type_check;
alter table public.sitter_pii add constraint sitter_pii_id_type_check
  check (id_type is null or id_type in ('pan', 'driving_licence', 'voter_id', 'aadhaar'));

alter table public.sitter_pii drop constraint if exists sitter_pii_id_last4_check;
alter table public.sitter_pii add constraint sitter_pii_id_last4_check
  check (id_last4 is null or id_last4 ~ '^[A-Z0-9]{4}$');

-- Hosts who already gave an Aadhaar number keep their approval: keep only its
-- last four digits, then erase the full number.
update public.sitter_pii
   set id_type = 'aadhaar',
       id_last4 = right(regexp_replace(aadhaar_number, '\D', '', 'g'), 4)
 where aadhaar_number is not null
   and id_last4 is null
   and length(regexp_replace(aadhaar_number, '\D', '', 'g')) >= 4;

update public.sitter_pii set aadhaar_number = null where aadhaar_number is not null;

comment on column public.sitter_pii.aadhaar_number is 'Retired. Always null; the app no longer collects Aadhaar numbers. Drop this column once no old app build writes it.';
