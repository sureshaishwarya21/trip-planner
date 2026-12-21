-- The agent channel is iMessage (PM, 2026-12-21). Kept in its own migration
-- because a new enum value can't be used in the transaction that adds it.
alter type public.channel_kind add value if not exists 'imessage';
