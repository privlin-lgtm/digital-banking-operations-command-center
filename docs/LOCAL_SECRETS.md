<!-- yanshuf-secrets -->

# Local secrets

These files are gitignored and exist in no clone. Restore them before running this project:

- `.env`
- `apps\api\.env`

They are kept in an encrypted archive. Where it is stored is left out of this public repo.

Extract the most recent archive over the repo root, preserving paths. `_RESTORE-README.txt` inside it
lists every file it holds with SHA256s, so you can confirm what you restored.

Without the archive, create both files from the `.env.example` next to each and generate new secrets (see the README's Quickstart).
