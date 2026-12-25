-- Invites are identity's now: they open an account and its organisation, and the listings come with
-- `workspace.created`. No invite link was ever made in production, so the table goes. Grants already made with
-- source 'invite_link' stay as they are.
drop table invite_links;
