-- Phase 7: one event can tell many people (outcome.released goes to every candidate of a listing), so a
-- notification is unique per event, audience and recipient rather than per event and audience.
alter table notifications drop constraint notifications_source_event_id_audience_key;
alter table notifications add constraint notifications_once unique nulls not distinct (source_event_id, audience, user_id);
