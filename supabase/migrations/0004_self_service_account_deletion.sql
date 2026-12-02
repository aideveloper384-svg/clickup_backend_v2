-- 0004_self_service_account_deletion.sql
-- Self-service account deletion for the settings "Danger zone".
-- Identity is taken only from auth.uid(); no caller-supplied user id is used.
-- SECURITY DEFINER is required because only the auth schema owner may remove
-- an auth.users record. search_path is empty and all objects are qualified.

create or replace function public.delete_current_user()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Public rows cascade via foreign keys; remove the profile explicitly so the
  -- action does not depend on cascade order.
  delete from public.profiles where id = v_user_id;
  delete from auth.users where id = v_user_id;

  return true;
end;
$$;

revoke all on function public.delete_current_user() from public, anon, authenticated;
grant execute on function public.delete_current_user() to authenticated;

comment on function public.delete_current_user() is
  'Deletes the authenticated user and their application profile. Callable only by authenticated users for their own id.';
