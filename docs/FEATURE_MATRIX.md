# ClickUp Replica — Feature Matrix (52 Categories / Free & Paid)

Status key:
- **Implemented** / **COMPLETE_VERIFIED**: Backed by live Supabase Auth/Postgres/RLS and verified in UI/tests.
- **Partial** / **PARTIAL**: Core path implemented and verified; remaining sub-features stay unfinished.
- **Not Yet Implemented**: Routed to an honest "Not Yet Implemented" hub/status page (no fake mockups).
- **BLOCKED_EXTERNAL**: Waiting on an external system this repo does not run.

| # | Category | Tier | Current Status | Notes / Backing Route or Table |
|---|---|---|---|---|
| 1 | Email/Password Authentication | Free Forever | Implemented | `/login`, `/signup`, Supabase Auth |
| 2 | Google OAuth & Email Confirmation | Free Forever | Implemented | `/auth/callback`, `/auth/confirm`, `/auth/error` |
| 3 | Session Refresh & Route Middleware | Free Forever | Implemented | `middleware.ts`, `@supabase/ssr` |
| 4 | Idempotent User Bootstrap | Free Forever | Implemented | `public.bootstrap_current_user()` |
| 5 | Workspaces & Multi-Workspace Switching | Free Forever | Implemented | `public.workspaces`, Workspace Switcher |
| 6 | Workspace Roles (Admin / Member / Guest) | Free Forever / Business | Implemented | `public.workspace_members`, RLS helpers |
| 7 | Member Invitations & Onboarding | Free Forever | Implemented | `public.invitations`, `accept_workspace_invitation` |
| 8 | User Profile & Account Settings | Free Forever | Implemented | `/[id]/setting/profile`, `public.profiles` |
| 9 | Self-Service Account Deletion | Free Forever | Implemented | `public.delete_current_user()` |
| 10 | Workspace People Management | Free Forever | Implemented | `/[id]/setting/users`, `list_workspace_profiles` |
| 11 | Spaces Hierarchy & Customization | Free Forever | Implemented | `public.spaces`, Sidebar Spaces tree (create, rename, duplicate, reorder, archive/restore) |
| 12 | Space Privacy Controls | Business / Enterprise | Partial | `spaces.is_private` / `folders.is_private` / `lists.is_private` + `tasks.is_private` creator/assignee RLS |
| 13 | Folders Hierarchy | Free Forever | Implemented | `public.folders` (`parent_folder_id` subfolders, colors, inline CRUD, duplicate, drag/reorder, archive/restore) |
| 14 | Lists Hierarchy | Free Forever | Implemented | `public.lists` (`folder_id` + folderless Lists, owner/priority/info metadata, `task_lists` TIML, reorder, archive/restore) |
| 15 | Tasks CRUD & Persistence | Free Forever | Implemented | `public.tasks`, `custom_id` (`CU-N`), tags (`tags`/`task_tags`, `TagManagerModal`), watchers (`task_watchers`), duplicate/move/copy/merge, `is_private`, recurrence, `BulkActionToolbar`, Archive & Trash |
| 16 | Subtasks CRUD & Persistence | Free Forever | Implemented | `public.subtasks` (`parent_subtask_id` nested subtasks tree, per-subtask estimates, `TaskLifecyclePanels`) |
| 17 | Task Statuses (To do / In Progress / Completed) | Free Forever | Implemented | `tasks.status` + `public.custom_statuses` & status groups (`open`/`active`/`done`/`closed`), `StatusManagerModal`, `EditStatus`, `StatusBadge` |
| 18 | Task Priorities (Urgent / High / Normal / Low) | Free Forever | Implemented | `tasks.priority`, `PriorityIcon`, `BulkActionToolbar` |
| 19 | Task Assignees (Multi-Assignee) | Free Forever | Implemented | `public.task_assignees`, `EditAssignee`, `BulkActionToolbar` |
| 20 | Task Due Dates & Scheduling | Free Forever | Implemented | `tasks.start_date`, `tasks.due_date`, `duration_minutes`, relative date helpers (`Today`/`Tomorrow`/`+3d`/`+1w`) |
| 21 | Time Estimates | Unlimited | Implemented | `tasks.time_estimate_minutes` / `subtasks.time_estimate_minutes` + live nested subtask rollup (`computeTimeEstimateRollup`) |
| 22 | Task Ordering / Positioning | Free Forever | Implemented | `position` reordering on spaces/folders/lists/tasks, `favorites`, `recents`, and `sidebar_sections` |
| 23 | Home Hub (My Work & Assigned) | Free Forever | COMPLETE_VERIFIED | `HomeBoard.tsx` reads Recents, My Work, favorites via `favoriteHref`, personal priorities with Add, the private personal list, assigned comments, and agenda rows with due dates. `runCloseFlow` adds a priority. `favoriteHref` does not end in `/home` |
| 24 | List View & Group Collapsing | Free Forever | COMPLETE_VERIFIED | `/[id]/l/[projectId]` reads `tasks`. Inline rename, status groups, saved views, status/priority/search filters, sort, and group-by persist through `saved_views` and the task row |
| 25 | Board (Kanban) View | Free Forever | COMPLETE_VERIFIED | `BoardView.tsx` writes `tasks.status` and `tasks.position`, restores the previous order when the write fails, and renders subgroup sections. WIP reads `saved_views.config.wip`. Existing views E2E moves a card |
| 26 | Calendar View | Free Forever | COMPLETE_VERIFIED | `CalendarView.tsx` places tasks on the due hour, drops onto another hour, drags start and due edges, and creates from an empty day. `agendaOccurrenceDays` excludes yesterday. `runCloseFlow` creates from an empty day and asserts `T15:` |
| 27 | Gantt View | Unlimited | COMPLETE_VERIFIED | `GanttView.tsx` saves day/week/month/quarter zoom, highlights critical-path bars, writes `tasks.baseline_start` and `tasks.baseline_due`, shows slack, and shades weekends. `criticalPath`, `slackDays`, and `nextWeekday` pass in `tests/unit/viewState.test.ts` |
| 28 | Table View | Unlimited | COMPLETE_VERIFIED | `TableView.tsx` inline name, due date, custom-field cells, sticky name cells, column width, and a visible page range. `runFinishFlow` edits a custom-field cell |
| 29 | Timeline & Workload Views | Unlimited / Business | COMPLETE_VERIFIED | `ExtraViews.tsx` places tasks on a 14-day scale by assignee, compares `time_estimate_minutes` with `user_workspace_settings.daily_capacity_minutes`, and lists readable tasks with status and due date |
| 30 | Space Overview | Free Forever | Not Yet Implemented | `/[id]/o/[workspaceId]` -> Honest Not Yet Implemented page |
| 31 | Global Search & Command Trigger | Free Forever | COMPLETE_VERIFIED | `SearchResults.tsx` shows recent searches while loading and when there are no hits. `runCloseFlow` clicks `Close recent` from that state. Doc search lives on the docs hub |
| 32 | Quick-Create Modal (`+ New`) | Free Forever | Partial | `+ New` Task quick/full create (dates, estimate, duration, recurrence, privacy) persisted to Supabase; unbuilt hub tabs show honest status |
| 33 | AppRail & Collapsible/Resizable Sidebar | Free Forever | Implemented | `AppRail`, collapsible/resizable `SidebarContainer`, mobile drawer, `WorkspaceSwitcher` |
| 34 | Theme Mode & Accent Colors | Free Forever | Implemented | `ThemeProvider` Light/Dark, 8 accents, high-contrast toggle synced with Profile menu & Settings |
| 35 | Inbox & Notifications | Free Forever | PARTIAL | `/[id]/inbox` covers read state, snooze, clear, restore, deep links, Realtime count, mute (`inbox_mutes`), and per-user focus mode. Email and browser push stay Not Yet Implemented |
| 36 | Docs & Wikis | Free Forever | COMPLETE_VERIFIED | Hub, editor, and permissions stay. `doc_yjs_updates` stores append-only Yjs updates. `runSyncFlow` keeps ALPHA and BETA after disconnect, reconnect, and reload, and an `html_snapshot` write does not replace that text. History lists snapshots, diffs them, and restore leaves the later row in `doc_page_versions`. A synced block matches on the second page. Meeting notes keep attendees, agenda, and action items. The wiki badge stays editor-only. Sheets add and remove rows and columns; two cells survive and the same cell keeps the later edit. Whiteboards and mind maps stay out |
| 37 | Dashboards & Reporting Widgets | Free Forever / Unlimited | Not Yet Implemented | `/[id]/dashboards` -> Honest Not Yet Implemented page |
| 38 | Whiteboards | Free Forever / Unlimited | Not Yet Implemented | `/[id]/whiteboards` -> Honest Not Yet Implemented page |
| 39 | Pulse (Team Activity) | Unlimited | Not Yet Implemented | `/[id]/pulse` -> Honest Not Yet Implemented page |
| 40 | Goals & OKRs | Business | Not Yet Implemented | `/[id]/goals` -> Honest Not Yet Implemented page |
| 41 | Timesheets & Native Time Tracking | Business | Not Yet Implemented | `/[id]/timesheets` -> Honest Not Yet Implemented page |
| 42 | Chat & Direct Messages | Free Forever | Not Yet Implemented | Future realtime Supabase channels |
| 43 | Assigned Comments & Task Comments | Free Forever | Implemented | Task detail `/t/[taskId]`: rich-text comments, threads, reactions, mentions, assigned resolve/reopen, convert to task, entitlement-gated scheduled send, audit `task_activity`, Supabase Realtime |
| 44 | Notepad | Free Forever | COMPLETE_VERIFIED | `notepads` is one row per user and workspace. `runDocsFlow` reloads the owner's note and the other user does not see it |
| 45 | Reminders | Free Forever | COMPLETE_VERIFIED | `reminderIsHidden` keeps a snoozed reminder off the card until `snoozed_until` passes, and the card shows `remindAt`. The unit test and `runCloseFlow` both cover the hide. Email and push are not built |
| 46 | Clips (Screen/Audio Recording) | Free Forever | Not Yet Implemented | Future storage bucket integration |
| 47 | Forms | Unlimited | Not Yet Implemented | Tracked for future phase |
| 48 | Custom Fields | Unlimited | Implemented | `custom_field_definitions` / values / options: all field types, manager (reorder, pin, require, guest hide, List/Space/type scope), safe formulas, rollups, column calculations |
| 49 | Automations & Workflows | Free Forever / Business | Not Yet Implemented | Tracked for future phase |
| 50 | Checklists & Dependencies | Free Forever / Business | Implemented | Checklists remain implemented. `task_dependencies` adds Blocking / Waiting On / Linked Tasks / Linked Docs with cycle rejection, incomplete-task warnings, and parent/subtask plus waiting-task date remapping. Private Supabase Storage bucket `task-attachments` stores task files, versions, and proofing pins |
| 51 | ClickUp Brain / AI Assistant | Paid Add-on | Not Yet Implemented | Tracked for future phase |
| 52 | Enterprise Audit Logs, SAML SSO & SCIM | Enterprise | Not Yet Implemented | Tracked for future phase |

## Prompt 1–5 catch-up items

These rows are the specific gaps from `docs/PROMPT_1_5_GAPS.md`. A category row above stays partial when only one path in that category is verified.

| Item | Status | Notes |
|---|---|---|
| Custom field manager and all editable field types | COMPLETE_VERIFIED | Already present; not rewritten |
| Comment edit and delete | COMPLETE_VERIFIED | Already present; not rewritten |
| Attachment download-all, MIME and size checks, storage rollback | COMPLETE_VERIFIED | Already present; not rewritten |
| Doc mention Not Yet Implemented message | COMPLETE_VERIFIED | Part 2 replaced that message with a doc link. `runEditorFlow` inserts `doc-mention-doc` |
| Private space, folder, and list task hiding | COMPLETE_VERIFIED | `container_access` plus task SELECT. A workspace member who is not granted on a private space cannot read its tasks |
| Saved view reorder, delete, favorite, visibility, and icon | COMPLETE_VERIFIED | `ViewGapBar.tsx` writes `saved_views.position`, `is_favorite`, `visibility`, and `icon`. `runFinishFlow` reorders, deletes, and hides a private view from a second member. `0015_finish_partial_views.sql` enforces private, protected, and required |
| Revocable share and https embed | COMPLETE_VERIFIED | `/share/[token]` stays. `ExtraViews.tsx` frames that token and restores `saved_views.config.embedUrl` |
| AND/OR filter rules, saved filters, Me mode, closed tasks, subtask display | COMPLETE_VERIFIED | `applyViewQuery` in `lib/views/viewState.ts`. The Me-mode and OR/hide-closed tests pass. `runFinishFlow` adds a status rule and turns Me mode on. Named filters live in `saved_filters` |
| Multi-column sort, subgrouping, column show/hide/resize | COMPLETE_VERIFIED | Two sort levels persist in `saved_views.config.sorts`. `BoardView.tsx` renders `board-subgroup`. `TableView.tsx` sticks the name cell and stores column width |
| CSV export and print | COMPLETE_VERIFIED | `tasksToCsv` includes assignees, tags, and extra columns. The Points column assertion passes. `app/globals.css` print rules show the current view |
| Board WIP warning and failed-drag restore | COMPLETE_VERIFIED | `BoardView.tsx` reads `saved_views.config.wip` and restores the previous task order when `persistTaskPlacement` throws |
| Table custom fields and page range | COMPLETE_VERIFIED | `TableView.tsx` edits text, number, date, checkbox, and dropdown through `upsertFieldValue`. `runFinishFlow` fills a custom-field cell and shows `table-range` |
| Calendar day, agenda, overdue, create, drag, and resize | COMPLETE_VERIFIED | `CalendarView.tsx`. `runFinishFlow` opens `calendar-overdue` and clicks `calendar-create` |
| Gantt zoom, critical path, baseline, slack, weekends | COMPLETE_VERIFIED | `GanttView.tsx` highlights critical bars, draws `gantt-baseline`, shows slack days, and shades `gantt-weekend`. Unit tests cover `criticalPath`, `slackDays`, and `nextWeekday` |
| Timeline, Workload, Everything, Activity, Embed | COMPLETE_VERIFIED | `ExtraViews.tsx` groups a time scale by assignee, marks overload against `daily_capacity_minutes`, and lists readable tasks with name, status, and due date |
| Map from the location custom field | COMPLETE_VERIFIED | `ExtraViews.tsx` `MapView` reads `custom_field_values` for `field_type = location`. Coordinates render `map-marker`. An address stays on `map-address` |
| Home priorities, personal list, assigned comments, agenda | COMPLETE_VERIFIED | `HomeBoard.tsx` with `personal_priorities`, `ensurePersonalList`, `comments.assignee_id`, and separate Today and Upcoming sections |
| Inbox mute and focus mode | COMPLETE_VERIFIED | `muteInboxTask` writes `inbox_mutes`. `record_inbox_item` skips assignment and mention for a muted task. `importantInboxSuppressed` passes. `runFinishFlow` clicks `inbox-mute`. Focus mode is `user_workspace_settings.focus_mode` |
| Personal and delegated reminders | COMPLETE_VERIFIED | `HomeBoard.tsx` wires `updateReminder` and `deleteReminder`. `canEditReminder` denies an outsider. `runFinishFlow` clicks `reminder-complete` |
| Search type, assignee, recent searches, keyboard | COMPLETE_VERIFIED | `SearchModal.tsx` types include subtask, comment, and person. `searchHitVisible` passes. `runFinishFlow` presses ArrowDown and Enter |
| Email and browser push | NOT_YET_IMPLEMENTED | Left on the Inbox note |
| Docs | COMPLETE_VERIFIED | Hub, permissions, notepad, and the block editor. Doc mentions open the doc. Whiteboards stay Not Yet Implemented |
