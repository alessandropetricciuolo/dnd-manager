-- One private identity per campaign, with a separate session/party ledger.
create table public.regia_extras (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  image_url text not null check (image_url ~ '^/api/tg-image/[a-zA-Z0-9_-]+$'),
  portrait_hash text not null check (portrait_hash ~ '^[0-9a-f]{64}$'),
  city_id uuid not null references public.maps deferrable initially deferred,
  venue_id uuid references public.wiki_entities on delete set null,
  notes text not null default '' check (length(notes) <= 10000),
  promoted_id uuid unique references public.wiki_entities on delete set null,
  revision integer not null default 1,
  unique(campaign_id,portrait_hash),
  unique(campaign_id,id)
);
create unique index regia_extra_names on public.regia_extras(campaign_id, lower(btrim(name)));
create index regia_extra_city on public.regia_extras(city_id);
create index regia_extra_venue on public.regia_extras(venue_id);

create table public.regia_appearances (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  extra_id uuid not null,
  session_id uuid references public.sessions on delete set null,
  party_id uuid,
  party_name text,
  session_title text,
  shown_at timestamptz not null default now(),
  met boolean not null default false,
  foreign key(campaign_id,extra_id) references public.regia_extras(campaign_id,id) on delete cascade,
  unique(extra_id,session_id)
);
create index regia_appearance_sessions on public.regia_appearances(session_id);
create index regia_appearance_campaign on public.regia_appearances(campaign_id,extra_id);

alter table public.regia_extras enable row level security;
alter table public.regia_appearances enable row level security;
revoke all on public.regia_extras,public.regia_appearances from public,anon,authenticated;
grant select,insert(campaign_id,name,image_url,portrait_hash,city_id,venue_id),update(notes,venue_id,city_id,promoted_id)
  on public.regia_extras to authenticated;
grant select,insert(campaign_id,extra_id,session_id),update(met) on public.regia_appearances to authenticated;

create policy regia_extra_access on public.regia_extras for all to authenticated
using (
  (select public.is_gm_or_admin()) and exists(select from public.campaigns c where c.id=regia_extras.campaign_id)
  and exists(select from public.maps m where m.id=city_id and m.campaign_id=regia_extras.campaign_id and m.map_type='city')
  and (venue_id is null or exists(select from public.wiki_entities w where w.id=venue_id and w.campaign_id=regia_extras.campaign_id))
  and (promoted_id is null or exists(select from public.wiki_entities w where w.id=promoted_id and w.campaign_id=regia_extras.campaign_id))
);
create policy regia_appearance_access on public.regia_appearances for all to authenticated
using (exists(select from public.regia_extras e where e.id=extra_id and e.campaign_id=regia_appearances.campaign_id));

create function public.check_regia_extra() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='UPDATE' then
    new.revision:=old.revision+1;
    if old.promoted_id is not null and (
      new.city_id<>old.city_id or (new.venue_id is distinct from old.venue_id and new.venue_id is not null)
      or (new.promoted_id is null and exists(select from public.wiki_entities w where w.id=old.promoted_id))
    ) then
      raise exception 'already promoted';
    end if;
  end if;
  if new.venue_id is not null and not exists(select from public.wiki_entities w where w.id=new.venue_id and w.campaign_id=new.campaign_id and w.type='location' and not w.is_campaign_document and w.archived_at is null) then
    raise exception 'invalid venue';
  end if;
  if new.promoted_id is not null and new.promoted_id<>new.id then raise exception 'invalid identity'; end if;
  if tg_op='INSERT' and exists(select from public.wiki_entities w where w.campaign_id=new.campaign_id and w.type='npc' and lower(btrim(w.name))=lower(btrim(new.name))) then
    raise exception 'name already in wiki' using errcode='23505';
  end if;
  return new;
end $$;
create trigger regia_extra_check before insert or update on public.regia_extras for each row execute function public.check_regia_extra();

create function public.snapshot_regia_appearance() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  select s.party_id,p.name,s.title into new.party_id,new.party_name,new.session_title
    from public.sessions s left join public.campaign_parties p on p.id=s.party_id and p.campaign_id=s.campaign_id
    where s.id=new.session_id and s.campaign_id=new.campaign_id;
  if not found then raise exception 'invalid session'; end if;
  return new;
end $$;
create trigger regia_appearance_check before insert on public.regia_appearances for each row execute function public.snapshot_regia_appearance();

-- Lock the identity before inserting the NPC and both geographic edges.
create function public.promote_regia_extra(p_campaign uuid,p_extra uuid,p_revision integer)
returns uuid language plpgsql security invoker set search_path='' as $$
declare e public.regia_extras%rowtype; protected boolean;
begin
  select * into strict e from public.regia_extras where id=p_extra and campaign_id=p_campaign for update;
  if e.promoted_id is not null then return e.promoted_id; end if;
  if e.revision is distinct from p_revision then raise exception 'stale extra'; end if;
  if exists(select from public.wiki_entities w where w.campaign_id=p_campaign and w.type='npc' and lower(btrim(w.name))=lower(btrim(e.name))) then raise exception 'name already in wiki' using errcode='23505'; end if;
  select exists(select from public.maps m where m.id=e.city_id and m.admin_only)
    or exists(select from public.wiki_entities w where w.id=e.venue_id and w.admin_only) into protected;
  insert into public.wiki_entities(id,campaign_id,name,type,image_url,content,attributes,is_secret,visibility,admin_only,global_status,is_core)
    values(e.id,p_campaign,e.name,'npc',e.image_url,'{"body":""}','{}',true,'secret',protected,'alive',false);
  insert into public.wiki_relationships(campaign_id,source_id,target_map_id,label,relation_kind)
    values(p_campaign,e.id,e.city_id,'Si trova a','location');
  if e.venue_id is not null then
    insert into public.wiki_relationships(campaign_id,source_id,target_id,label,relation_kind)
      values(p_campaign,e.id,e.venue_id,'Frequentatore abituale','reference');
  end if;
  update public.regia_extras set promoted_id=e.id where id=e.id;
  return e.id;
end $$;
revoke execute on function public.promote_regia_extra(uuid,uuid,integer),public.check_regia_extra(),public.snapshot_regia_appearance() from public,anon,authenticated;
grant execute on function public.promote_regia_extra(uuid,uuid,integer) to authenticated;
