CREATE UNLOGGED TABLE IF NOT EXISTS public.hfi_upload_inbox (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  ticket_hash bytea UNIQUE NOT NULL,
  size integer NOT NULL CHECK (size BETWEEN 1 AND 52428800),
  expires timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  payload bytea CHECK (octet_length(payload) = size + 28)
);
CREATE INDEX IF NOT EXISTS hfi_upload_expiry ON public.hfi_upload_inbox (expires);
