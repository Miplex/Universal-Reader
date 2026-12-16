# Universal Reader
- Do not send imported content to third-party servers. Use the same source and production bundle for every shell.
- Keep format parsers and their tests separate from persistence and presentation.
- Treat imported markup, archives, backups, metadata, and themes as untrusted data. Maintain bounded parsing, safe attributes, archive limits, and cleanup.
- Run type checking, unit tests, a production build, and Chromium integration checks before changing release status.
- Document failures and what was not tested in DEVELOPMENT_STATUS.md. Do not describe platform preparation as a verified release.
