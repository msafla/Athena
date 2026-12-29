# syntax=docker/dockerfile:1
# The PC version with its server. Nothing is installed or run here: the page comes from `npm run build`, the server is TypeScript that Node 24 reads
# as it is, and neither has a dependency. No shell, no package manager, no root in the result.
FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe
LABEL org.opencontainers.image.source="https://github.com/msafla/Athena" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.title="Athena" \
      org.opencontainers.image.description="CISSP revision by questions: the PC version, with its encrypted server."
WORKDIR /app
ENV NODE_ENV=production ATHENA_HOST=0.0.0.0 ATHENA_DATA=/data ATHENA_PAGE=/app/page.html
# Owned by root: the server cannot rewrite itself. (755, because a folder needs its x and a Windows disk gives 777.)
COPY --chmod=755 package.json LICENSE THIRD_PARTY.md ./
COPY --chmod=755 licences ./licences
COPY --chmod=755 src/engine/mistral.ts src/engine/update.ts ./src/engine/
COPY --chmod=755 src/server ./src/server
COPY --chmod=755 dist/index.html ./page.html
COPY --chown=65532:65532 --chmod=700 deploy/data /data
USER 65532:65532
EXPOSE 4341
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["/nodejs/bin/node", "/app/src/server/health.ts"]
ENTRYPOINT ["/nodejs/bin/node"]
CMD ["/app/src/server/main.ts"]
