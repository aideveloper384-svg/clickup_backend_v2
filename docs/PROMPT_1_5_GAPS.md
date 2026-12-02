# Prompt 1–5 gap list

Updated after the 19 partial controls were closed on 2026-12-01. Those 19 are verified in the files below. Email, browser push, and Docs stay Not Yet Implemented.

| Item | Where | Assertion |
|---|---|---|
| Default view opens | `app/(dashboard)/[id]/l/[projectId]/page.tsx` `DefaultViewOpener` | `defaultViewId` unit test; `runCloseFlow` checks `data-selected="true"` |
| Protected edit lock | `ViewGapBar.tsx` `locked` | `runCloseFlow` waits until `sort-field-1` is disabled for the second member |
| Custom-field filter | `useCustomValues.ts`, `applyViewQuery` | Unit test matches `customValues.points = "8"` |
| Subtask display on the list | `List.tsx` `subtaskMode` | Renders `subtask-collapsed`, `subtask-row`, and `subtask-separate` from `saved_views.config.subtaskMode` |
| Column hide and resize | `ViewGapBar.tsx`, `TableView.tsx` | Resize handles write `config.columns`; CSV unit test omits a hidden header |
| List print | `app/globals.css` `[data-testid="list-view"]` | Same print rule as board, calendar, table, and gantt |
| CSV visible columns and custom fields | `downloadCsv` | Unit test header is `Task,Status,Due,Assignees,Tags,Points` with Priority absent |
| WIP per status | `ViewGapBar.tsx` inputs for To do, In Progress, and Completed | `BoardView.tsx` reads `config.wip[column.label]` |
| Day hour and drop | `CalendarView.tsx` `rescheduleAtHour` | `runCloseFlow` asserts the stored due time contains `T15:` |
| Start and due edges | `CalendarView.tsx` `resizeEdge` | Start edge writes `startDate`; due edge writes `dueDate` |
| Empty day creates | `CalendarView.tsx` day `onClick` | `runCloseFlow` waits for the created `Task ${dayKey}` chip |
| Agenda window | `agendaOccurrenceDays` | Unit test does not contain `2026-11-30` when today is `2026-12-01` |
| Workload capacity | `ExtraViews.tsx` | `workloadCapacityScope` unit test; query filters `workspace_id` and `user_id` |
| Map markers | `ExtraViews.tsx` `MapView` | OpenStreetMap tile surface and `map-marker`; addresses stay on `map-address` |
| Favorite links | `favoriteHref` in `HomeBoard.tsx` | Unit test href is `/ws-1/l/list-1` and the task href does not end in `/home` |
| Personal priority add | `HomeBoard.tsx` `priority-add` | `runCloseFlow` clicks Add |
| Agenda card dates | `HomeBoard.tsx` | Each row is the task name plus `dueDate` and links to `/t/${id}` |
| Snoozed reminders | `reminderIsHidden` | Unit test hides a future `snoozed_until`; `runCloseFlow` waits until the reminder detaches. The card shows `remindAt` after reschedule |
| Recent searches | `SearchResults.tsx` | Rendered while loading and when there are no hits. `runCloseFlow` clicks `Close recent` from that state |

## Still Not Yet Implemented

| Item | Status | Where |
|---|---|---|
| Docs, including doc mentions | NOT_YET_IMPLEMENTED | Comment and dependency copy stays "Docs are not yet implemented." |
| Email notifications | NOT_YET_IMPLEMENTED | Inbox page note. No mail send was added |
| Browser push | NOT_YET_IMPLEMENTED | Inbox page note. No push subscription was added |
| Whiteboards, Chat, Dashboards, Forms, Automations, Time Tracking, Sprints, Goals, AI | NOT_YET_IMPLEMENTED | Hub routes stay on the honest page |

## Finished in this pass

| Item | Where | Assertion |
|---|---|---|
| View reorder, delete, favorite, private/default/protected/required, icon | `ViewGapBar.tsx`, `saved_views`, `0015_finish_partial_views.sql` | `runFinishFlow` reorders, deletes, and hides a private view from a second member |
| Filter rules, Me mode, saved filters, subtasks, sorts, columns, CSV, print, WIP | `lib/views/viewState.ts`, `ViewGapBar.tsx`, `TableView.tsx`, `BoardView.tsx` | `viewState.test.ts` AND/OR, Me mode, CSV columns; `runFinishFlow` adds a rule and turns Me mode on |
| Calendar day, agenda, overdue, create, drag, resize | `CalendarView.tsx` | `runFinishFlow` opens `calendar-overdue` and clicks `calendar-create` |
| Gantt zoom, critical path, baseline, slack, weekends | `GanttView.tsx`, `tasks.baseline_start`, `tasks.baseline_due` | `criticalPath`, `slackDays`, and `nextWeekday` in `viewState.test.ts` |
| Timeline, workload, everything, map, embed | `ExtraViews.tsx`, `user_workspace_settings.daily_capacity_minutes` | Workload compares estimates with stored capacity. Map reads the location custom field |
| Personal priorities, personal list, assigned comments, agenda, reminder actions | `HomeBoard.tsx`, `lib/supabase/productivity.ts` | `canEditReminder` denies an outsider. `runFinishFlow` clicks `reminder-complete` |
| Inbox mute and focus mode | `inbox/page.tsx`, `inbox_mutes`, `record_inbox_item` | `importantInboxSuppressed` passes. `runFinishFlow` clicks `inbox-mute` |
| Search types, assignee filter, recent searches, keyboard highlight | `SearchModal.tsx`, `searchWorkspaceContent` | `searchHitVisible` passes. `runFinishFlow` presses ArrowDown and Enter |
