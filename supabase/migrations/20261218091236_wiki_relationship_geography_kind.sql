-- NULL preserves automatic interpretation of existing links. No editorial labels or ACLs change.
alter table public.wiki_relationships
  add column relation_kind text
  constraint wiki_relationships_relation_kind_check check (relation_kind in (
    'location', 'contains', 'residence', 'workplace', 'staff', 'membership',
    'origin', 'temporary', 'historical', 'reference'
  ));
comment on column public.wiki_relationships.relation_kind is
  'Directed geographic role. NULL uses conservative label inference. Explicit references do not establish location.';
