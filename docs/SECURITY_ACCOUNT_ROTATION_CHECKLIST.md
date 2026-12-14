# Privileged and Demo Account Rotation Checklist

Use this checklist only by an authorized account owner or incident responder. Do not paste, print, or store password values, hashes, tokens, or environment-variable values in tickets or investigation notes. This checklist does not authorize a production reset by itself.

## Establish whether an account may have been affected

- [ ] Record the relevant deployment environments, database identities, and time windows. Do not connect to a database until its owner authorizes the investigation.
- [ ] Review deployment/job history, operator change records, CI logs, terminal transcripts, and approved database audit records for execution of the admin reset or seed scripts. Keep the evidence source and time range; redact all credential-bearing output.
- [ ] Check Git history and release artifacts to establish which versions of the scripts and seed documentation were available during each time window. Do not reproduce any committed credential in notes or commands.
- [ ] Identify whether a script ran, which environment/database it targeted, and which account records it created or changed using authorized audit evidence. If evidence is incomplete, mark impact as **unknown**; do not assume affected or unaffected.
- [ ] Have the account owner inventory privileged, demo, and seeded accounts that could have been touched. Record account identifiers and evidence references only; do not record passwords or hashes.

## Contain and rotate, if evidence warrants it

- [ ] Obtain the application/security owner's approval for the affected account list, maintenance window, and recovery method.
- [ ] Disable or quarantine demo accounts that are not required. For required accounts, assign a unique, high-entropy credential per account through the approved identity or secret-management process. Never reuse a shared demo credential.
- [ ] For privileged accounts, use the approved recovery flow. Persistent database access from the reset and seed scripts is disabled until an independently provisioned development trust mechanism exists; the standalone reset CLI always refuses operation. Do not use these scripts for production or emergency recovery.
- [ ] Before any future persistent password reset is enabled, use the existing `sessionService.revokeAllSessions(user, { reason: 'password' })` mechanism after the password update. It revokes the user's unrevoked `RefreshToken` rows and increments `User.tokenVersion`, invalidating existing access tokens as well as refresh sessions. Do not delete refresh-token rows directly or assume changing the password alone ends active sessions.
- [ ] Keep a disabled account disabled during credential rotation. Reactivation is a separate, explicitly approved account-status decision.
- [ ] Confirm the revocation in authorized audit records.
- [ ] If a credential may have been reused elsewhere, have its owner rotate it in each affected system using that system's approved procedure.

## Verify and close

- [ ] Confirm the old credential can no longer authenticate without entering or logging it during verification. Confirm the authorized user can sign in with the new unique credential.
- [ ] Confirm MFA and account role/status remain correct; an organization `SUPER_ADMIN` must not be treated as `PLATFORM_ADMIN`.
- [ ] Confirm session revocation and account changes through approved audit evidence.
- [ ] Remove temporary runtime credential material from the operator environment and secret manager according to its retention policy. Do not put credentials in shell history, command arguments, source files, or tickets.
- [ ] Seed/reset runtime credentials are captured from the parent process environment before dotenv loads, or entered through hidden terminal input. Values in `.env` are not consumed by these scripts. Prefer an approved secret manager or hidden prompt; do not use inline command assignments or command-line arguments.
- [ ] Record outcome as **affected**, **not affected with evidence**, or **unknown**. Include approver, evidence references, action timestamps, and unresolved uncertainty; never include credential values.
