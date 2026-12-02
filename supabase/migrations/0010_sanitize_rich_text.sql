-- 0010_sanitize_rich_text.sql
-- PostgreSQL regex uses \m and \M for word edges. The first sanitizer used \b,
-- which is a backspace, so script blocks were stored. Replace it with a
-- positional stripper. Activity logging must not abort workspace cascades.

create or replace function public.sanitize_rich_text(p_html text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := coalesce(p_html, '');
  lowered text;
  tag text;
  tags text[] := array['script', 'style', 'iframe', 'object', 'embed', 'svg', 'link', 'meta', 'form', 'math'];
  open_at integer;
  close_at integer;
  close_end integer;
  guard integer;
begin
  foreach tag in array tags loop
    guard := 0;
    loop
      guard := guard + 1;
      exit when guard > 20;
      lowered := lower(v);
      open_at := position('<' || tag in lowered);
      exit when open_at = 0;
      close_at := position('</' || tag in substring(lowered from open_at));
      if close_at = 0 then
        v := substring(v from 1 for open_at - 1)
          || pg_catalog.regexp_replace(substring(v from open_at), '^<[^>]*>', '');
      else
        close_at := open_at + close_at - 1;
        close_end := close_at + position('>' in substring(v from close_at)) - 1;
        if close_end < close_at then
          close_end := char_length(v);
        end if;
        v := substring(v from 1 for open_at - 1) || substring(v from close_end + 1);
      end if;
    end loop;
  end loop;

  v := pg_catalog.regexp_replace(
    v,
    '<\s*(script|style|iframe|object|embed|svg|link|meta|form|math)[^>]*>',
    '',
    'gi'
  );
  v := pg_catalog.regexp_replace(
    v,
    '\son[a-zA-Z0-9]+\s*=\s*("[^"]*"|''[^'']*''|[^\s>]+)',
    '',
    'gi'
  );
  v := pg_catalog.regexp_replace(
    v,
    '\s(href|src)\s*=\s*(''[^'']*(javascript|data)\s*:[^'']*''|"[^"]*(javascript|data)\s*:[^"]*")',
    '',
    'gi'
  );
  return v;
end;
$$;

create or replace function public.log_collaboration_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task uuid;
  v_ws uuid;
  v_row jsonb;
begin
  if tg_table_name = 'comments' then
    v_task := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
    v_ws := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  elsif tg_table_name = 'task_dependencies' then
    v_task := case when tg_op = 'DELETE' then old.source_task_id else new.source_task_id end;
    v_ws := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  elsif tg_table_name = 'custom_field_values' then
    v_task := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
    v_ws := public.task_workspace_id(v_task);
  elsif tg_table_name = 'attachments' then
    v_task := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
    v_ws := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  else
    return null;
  end if;

  if v_task is null or v_ws is null then
    return null;
  end if;
  if not exists (select 1 from public.tasks t where t.id = v_task) then
    return null;
  end if;
  if not exists (select 1 from public.workspaces w where w.id = v_ws) then
    return null;
  end if;

  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  begin
    insert into public.task_activity (workspace_id, task_id, actor_id, action, payload)
    values (
      v_ws,
      v_task,
      auth.uid(),
      tg_table_name || '.' || lower(tg_op),
      jsonb_build_object(
        'id', v_row -> 'id',
        'summary', coalesce(v_row -> 'body_text', v_row -> 'file_name', v_row -> 'relation_type')
      )
    );
  exception
    when foreign_key_violation then
      return null;
  end;
  return null;
end;
$$;

revoke all on function public.sanitize_rich_text(text) from public, anon, authenticated;
revoke all on function public.log_collaboration_activity() from public, anon, authenticated;
