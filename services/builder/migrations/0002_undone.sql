-- An applied change can be undone from its card in the chat.
alter table proposals drop constraint proposals_status_check;
alter table proposals add constraint proposals_status_check
  check (status in ('pending', 'approved', 'applied', 'rejected', 'superseded', 'failed', 'undone'));
