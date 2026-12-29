export {};
const answer = await fetch(`http://127.0.0.1:${process.env.ATHENA_PORT ?? 4341}/healthz`, { signal: AbortSignal.timeout(4000) }).catch(() => undefined);
process.exit(answer?.ok ? 0 : 1);
