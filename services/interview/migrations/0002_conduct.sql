-- A more natural interview with rules: small talk and sound checks are kept apart from answers, the interviewer
-- warns about conduct, off-topic answers and leaving the interview, and closes one that breaks the rules or
-- goes quiet.

-- [{category: conduct | off_topic | integrity, number, detail, message, at}], in order.
alter table sessions add column warnings jsonb not null default '[]';

alter table sessions drop constraint sessions_submitted_by_check;
alter table sessions add constraint sessions_submitted_by_check
  check (submitted_by in ('candidate', 'timeout', 'interviewer'));
-- ended_reason now also takes conduct, off_topic, integrity (a third warning) and inactivity.

-- reply: the interviewer answers small talk, a sound check or a request to repeat, and holds the question.
-- warning: a conduct or off-topic warning, with the question to carry on with. notice: a spoken notice with no
-- question (the candidate left the interview window, or has gone quiet). aside: candidate words that aren't an
-- answer. Asides, replies and notices are never scored.
alter table turns drop constraint turns_kind_check;
alter table turns add constraint turns_kind_check
  check (kind in ('opening', 'question', 'follow_up', 'closing', 'answer', 'reply', 'warning', 'notice', 'aside'));
