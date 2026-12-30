# Optional encrypted upload relay

Leave HFI_UPLOAD_ORIGIN unset for standard multipart uploads. For PostgreSQL deployments, apply schema.sql as the application database owner. Run receiver.mjs with pg available on the database host, using a dedicated Unix user and peer authentication. Grant the receiver only database connection, schema usage, SELECT (ticket_hash, size, expires, payload) and UPDATE (payload) on the inbox. Keep the database private.

Forward the loopback receiver through an authenticated tunnel. Serve only PUT /v1/blob and its OPTIONS preflight through a dedicated HTTPS origin. Allow only the application origin and X-Upload-Ticket and Content-Type headers. Strip cookies and Authorization, disable request buffering and sensitive logs, rate limit requests, and allow up to 52428828 bytes. Set HFI_UPLOAD_ORIGIN on the application API to that HTTPS origin without a trailing slash.

For files from 1 to 50 MiB, the browser sends ciphertext to the relay. Only the main API receives the file key and note metadata. Tickets expire after ten minutes. Issuing a ticket removes expired rows. Unclaimed uploads can be lost on a database crash. A failed transfer falls back to multipart before publication. Check publication status before retrying a lost finish response.

To disable the relay, unset HFI_UPLOAD_ORIGIN and restart the API. Retain the HFR1 reader and the main encryption key to keep previously uploaded files readable.
