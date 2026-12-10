-- תקציב אישי: קליטת התראות תשלום מהטלפון (MacroDroid)
create table if not exists public.notification_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  app text, title text, body text, result text,
  created_at timestamptz not null default now()
);
alter table public.notification_log enable row level security;
create policy "own log read" on public.notification_log for select using (user_id = auth.uid());
create index if not exists notification_log_user_idx on public.notification_log (user_id, created_at desc);

create or replace function public.ingest_notification(p_token text, p_app text, p_title text, p_text text)
returns text language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare
  u uuid; s text; amt numeric; m text[]; merchant text; res text; ext text; cat uuid;
begin
  u := _token_user(p_token);
  if u is null then raise exception 'invalid token'; end if;
  p_app := left(coalesce(p_app,''), 80); p_title := left(coalesce(p_title,''), 300); p_text := left(coalesce(p_text,''), 1000);
  s := regexp_replace(p_title || ' ' || p_text, '[‎‏]', '', 'g');

  if s ~* '(נדח|סורב|לא אושר|declined|failed|זיכוי|החזר|refund|הטבה|מבצע|קוד אימות|OTP)' then
    res := 'skipped';
  else
    m := regexp_match(s, '₪\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)');
    if m is null then m := regexp_match(s, '([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:₪|ש"ח|ש״ח|ILS|NIS)'); end if;
    if m is null then m := regexp_match(s, 'בסך\s*(?:של\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)'); end if;
    if m is not null then amt := replace(m[1], ',', '')::numeric; end if;

    if amt is null or amt <= 0 or amt > 100000 then
      res := 'no amount';
    else
      m := regexp_match(s, 'בבית ה?עסק\s*:?\s*(.+?)(?:\s+(?:אושר|בוצע|בתאריך|בכרטיס)|[.,;]|$)');
      if m is null then m := regexp_match(s, '\sat\s+(.+?)(?:\s+(?:with|using|on)\s|[.,;]|$)', 'i'); end if;
      merchant := trim(coalesce(m[1], ''));
      if merchant = '' and p_title !~ '[0-9₪]' and p_title <> '' and lower(p_title) <> lower(p_app) then merchant := trim(p_title); end if;
      if merchant = '' then merchant := nullif(p_app, ''); end if;
      merchant := left(merchant, 120);

      if exists (select 1 from transactions t where t.user_id = u and t.source = 'notification' and not t.deleted
                 and abs(t.amount - amt) < 0.01 and t.server_updated_at > now() - interval '15 minutes') then
        res := 'duplicate';
      else
        ext := 'notif:' || current_date || ':' || md5(p_app || '|' || s);
        if merchant is not null then
          select t.category_id into cat from transactions t
          where t.user_id = u and not t.deleted and t.status = 'confirmed' and t.category_id is not null and lower(t.merchant) = lower(merchant)
          order by t.date desc limit 1;
        end if;
        insert into transactions(id, user_id, category_id, date, month, amount, note, merchant, source, status, external_id)
        values (gen_random_uuid(), u, cat, (now() at time zone 'Asia/Jerusalem')::date,
                date_trunc('month', (now() at time zone 'Asia/Jerusalem')::date)::date,
                round(amt, 2), left(p_text, 300), merchant, 'notification', 'pending', ext)
        on conflict (user_id, external_id) do nothing;
        res := case when found then 'inserted' else 'duplicate' end;
      end if;
    end if;
  end if;

  update ingest_tokens set last_used_at = now() where user_id = u;
  insert into notification_log(user_id, app, title, body, result) values (u, p_app, p_title, p_text, res);
  return res;
end $$;
revoke all on function public.ingest_notification(text,text,text,text) from public;
grant execute on function public.ingest_notification(text,text,text,text) to anon, authenticated;
