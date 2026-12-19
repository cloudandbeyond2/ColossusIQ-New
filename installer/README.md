# ColossusIQ on-premise installer

Builds `ColossusIQ-Setup.exe`, the Windows setup wizard for installing ColossusIQ on a college's own server.

## What the customer sees

1. **College details**: college name, code, type, address, principal, contact; the first Super Admin (name, email, password).
2. **Server & database**: install folder, port, public address; PostgreSQL on this server **or** a cloud / remote PostgreSQL (host, port, database, user, password, SSL mode) with a *Test connection* button.
3. **Licence**: the server's request code (copy or save to a file) and the activation key box. The key is verified offline.
4. **Install**: progress for each step, then the administrator's authenticator QR code.

Setup (all offline except the database connection): copies the app and a bundled Node runtime, writes `app.env` with freshly generated secrets, creates the database if allowed, applies every migration (recorded exactly like `prisma migrate deploy`), creates the university, college, modules, website and the Super Admin (argon2 password + authenticator secret), stores the licence, registers a Windows scheduled task that starts the server at boot (SYSTEM), opens the firewall port, starts the app and waits for it to answer.

## Build (developer machine)

```powershell
cd installer
npm install
node build.mjs                  # rebuilds the app, then packages  → dist/ColossusIQ-Setup/
node build.mjs --skip-app-build # reuse frontend/.next-build
```

`dist/ColossusIQ-Setup/` contains `ColossusIQ-Setup.exe`, `payload/` (app, runtime, migrations) and `README.txt`. Give the customer the whole folder.

Before building a release: run `npm run license -- init` once (frontend) so the app embeds **your** public key, and keep the private key offline.

## Layout

| Path | Purpose |
|---|---|
| `src/main.ts` | Wizard web server (127.0.0.1, per-run token, host check) and elevation |
| `src/install.ts` | Install orchestration, one function per step |
| `src/db.ts` | Connection test, database creation, migrations |
| `src/bootstrap.ts` | First college, Super Admin and authenticator |
| `src/validate.ts` | Field rules (mirror the database CHECK constraints) |
| `ui/index.html` | The wizard screens |
| `payload-src/` | `launcher.cjs` (service entry) and `hash-password.cjs` |
| `build.mjs` | Build, stage payload, bundle wizard, make the single-file exe |

## Notes

* The exe asks Windows for Administrator rights (UAC) when started normally.
* `--dev` and `CIQ_SETUP_NO_SERVICE=1` exist for testing only: they skip the admin check, the Windows service and the folder lock.
* The exe is Node's own binary with the wizard injected, so its Microsoft signature is invalid: code-sign the final exe (and `node.exe` in the payload) with your certificate before shipping, or Windows SmartScreen will warn.
* Uninstall: run `uninstall-service.cmd` in the install folder (removes the task and firewall rule; keeps data and the database).

## Recovery: administrator lost their authenticator

On the server, from an **Administrator** command prompt:

```bat
"C:\Program Files\ColossusIQ\reset-admin-mfa.cmd" admin@yourcollege.edu
```

(or `ColossusIQ-Setup.exe --reset-admin-mfa admin@yourcollege.edu`, optionally `--env <path to app.env>` and `--yes`.)

It reads the installed settings, asks you to type `YES`, issues a **new** authenticator key for that Super Admin (the old one stops working; the password is unchanged), prints a QR code and the key, saves a copy to `config\admin-authenticator-setup.txt`, and records the action in `logs\admin-actions.log`. Only Super Admin accounts can be reset this way.
