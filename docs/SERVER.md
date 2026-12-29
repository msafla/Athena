# Athena on a PC, with its server

`athena.html` needs nothing, but a browser has no safe place for a secret: progress is readable in its storage, and the Mistral key must be pasted again in each tab.
The server version keeps both encrypted, and signs in at Mistral as the phone does.

## Start

With Docker (Docker Desktop on Windows and macOS):

```sh
curl -fsSLO https://github.com/msafla/Athena/releases/latest/download/compose.yaml
docker compose up -d
```

Open <http://127.0.0.1:4341> and choose a passphrase. **Nobody can recover it.** Then Settings, "Sign in with Vibe".

Coming from `athena.html`: there, Settings, "Save my progress"; here, "Open a progress file". Nothing is lost or counted twice.

| To | Run, beside `compose.yaml` |
| --- | --- |
| update | the two lines above again |
| stop, start | `docker compose stop`, `docker compose start` |
| see who opened it, and wrong passphrases | `docker compose logs` |
| save the encrypted data | `docker compose cp athena:/data ./athena-backup` |
| erase everything, for good | `docker compose down -v` |

Without Docker, from this repository, with Node 24: `npm ci && npm run build && npm run serve`. The data goes to `data/`.

## What protects what

| Against | How |
| --- | --- |
| a copied disk, volume or backup | Each item is encrypted with AES-256-GCM. Its key is random, and is itself encrypted by your passphrase through scrypt (128 MB for each try). |
| something that reads the browser's storage | Nothing is kept there but the number of the open session, which dies with the tab, the lock or a restart. The Mistral key never enters the page. |
| guessing | After five wrong passphrases, each new try waits longer, up to 15 minutes. The next opening tells how many failed. |
| another site using your browser | The name of the host and the origin of each request are checked, and no cookie is used. |
| a fault in the page | It may only speak to its own server, and the server only to Mistral and GitHub, at addresses written in its code. |
| a fault in the server | No dependency, no shell, no root, a read-only disk, no Linux privilege, limited memory. |
| a false image | It is built in public, signed, and named by its digest in `compose.yaml`. |
| an open session left behind | It locks after 8 hours without use, or "Lock now". |

It does not protect from a program that already controls your computer while Athena is unlocked, nor a forgotten passphrase. The names, sizes and dates of the encrypted files stay visible. A progress file that you save is not encrypted.

Check the image, with cosign 3 and the version you want:

```sh
cosign verify ghcr.io/msafla/athena:<version> \
  --certificate-identity https://github.com/msafla/Athena/.github/workflows/ci.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
gh attestation verify oci://ghcr.io/msafla/athena:<version> --repo msafla/Athena
```

## From another device

The port is open to this computer only. Do not open it to a network as it is: the passphrase would travel in clear. Put a reverse proxy with HTTPS in front of it, on the same machine, and give Athena its address:

```sh
ATHENA_ORIGIN=https://athena.example.com docker compose up -d
caddy reverse-proxy --from athena.example.com --to 127.0.0.1:4341
```

It serves one person. The passphrase is chosen by whoever opens it first: do it before you open it to others.

## How it is made

`src/server`: `vault.ts` (encryption and files), `app.ts` (the addresses and their rules), `signin.ts` (Mistral), `main.ts` (settings). In the page, `src/web/shelf.ts` takes the place of the browser's storage and `Gate.tsx` is the lock.
`npm run image` builds the image and checks a real container; `tests/server.test.ts` holds the attacks that must fail.
