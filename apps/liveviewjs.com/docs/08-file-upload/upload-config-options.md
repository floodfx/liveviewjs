---
sidebar_position: 4
---

# Upload Config Options

Options accepted by `socket.allowUpload(name, options)` (both Phoenix `snake_case` and `camelCase` aliases are supported):

- `accept`: array of file extensions (e.g. `[".png", ".txt"]`), exact MIME types (`"application/json"`), wildcard MIME types (`"image/*"`, `"*/*"`), or `"any"` / `[]` to allow all file types. Defaults to `[]`.
- `max_entries` / `maxEntries`: maximum number of files allowed at once. Exceeding this emits `"too_many_files"`. Defaults to `1`.
- `max_file_size` / `maxFileSize`: maximum size in bytes per file (enforced during selection and on binary `lvu:*` chunk arrival). Defaults to `10 * 1024 * 1024` (10 MiB).
- `auto_upload` / `autoUpload`: when `true`, valid files start preflighting and uploading immediately upon selection instead of waiting for form submit. Defaults to `false`.
- `chunk_size` / `chunkSize`: size of each binary WebSocket upload chunk in bytes. Defaults to `64000`.
- `chunk_timeout` / `chunkTimeout`: per-chunk timeout in milliseconds advertised to the client. Defaults to `10000`.
- `progress`: optional `(name, entry, socket) => void | Promise<void>` callback invoked on client progress updates.
- `external`: optional `(entry, socket) => { uploader: string; [key: string]: unknown } | Promise<...>` callback for direct-to-cloud presigned uploads.
