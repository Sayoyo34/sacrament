-- ログイン中の本人が自分のアカウントを削除する。
-- クライアント（anon キー）からは auth.users を消せないので、security definer の関数で本人の行だけ消す。
-- app_state は auth.users への外部キーが on delete cascade なので一緒に消える。
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
