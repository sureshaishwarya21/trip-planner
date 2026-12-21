-- Provider message IDs already handled, so a redelivered webhook is ignored.
-- Holds only the provider's opaque ID and when it was seen: never the
-- message text or the sender. Server-only: no client role can touch it.
create table public.channel_messages_seen (
  channel public.channel_kind not null,
  message_id text not null check (char_length(message_id) between 1 and 128),
  seen_at timestamptz not null default now(),
  primary key (channel, message_id)
);
create index channel_messages_seen_at_idx on public.channel_messages_seen (seen_at);

alter table public.channel_messages_seen enable row level security;
revoke all on public.channel_messages_seen from anon, authenticated;
