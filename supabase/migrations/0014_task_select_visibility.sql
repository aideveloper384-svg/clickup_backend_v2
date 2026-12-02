-- 0014_task_select_visibility.sql
-- Task SELECT must use the row being returned. Re-reading the task inside
-- can_view_task hides a row during INSERT ... RETURNING.

drop policy if exists tasks_select_member on public.tasks;
create policy tasks_select_member on public.tasks
  for select to authenticated
  using (
    exists (
      select 1
      from public.lists l
      join public.spaces s on s.id = l.space_id
      left join public.folders f on f.id = l.folder_id
      where l.id = tasks.list_id
        and s.workspace_id in (select public.current_workspace_ids())
        and (
          s.is_private = false
          or public.can_see_private_container(s.workspace_id, s.id, null, null)
        )
        and (
          f.id is null
          or f.is_private = false
          or public.can_see_private_container(s.workspace_id, null, f.id, null)
        )
        and (
          l.is_private = false
          or public.can_see_private_container(s.workspace_id, null, null, l.id)
        )
    )
    and (
      is_private = false
      or public.can_view_private_task(id, list_id, creator_id)
    )
  );
