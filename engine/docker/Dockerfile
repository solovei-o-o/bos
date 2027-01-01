# Build from the unpacked distribution, with the root as build context.
FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
WORKDIR /opt/bos
ENV NODE_ENV=production BOS_DATA_DIR=/srv/bos/company BOS_MASTER_FILE=/run/secrets/bos_master BOS_BIND=0.0.0.0 BOS_PORT=8443
COPY . ./
# Private source checkouts and umask 077 archives copy as root-only.
# Normalize just the image payload, before secrets and data are mounted.
RUN chmod -R a=rX /opt/bos
USER node
# Verification here must work with the same unprivileged user as startup.
ARG BOS_RELEASE_PIN
RUN test -n "$BOS_RELEASE_PIN" && node verify.mjs --pin "$BOS_RELEASE_PIN" && node -e "require('better-sqlite3-multiple-ciphers')(':memory:').close()"
EXPOSE 8443
ENTRYPOINT ["node","docker/run.mjs"]
CMD ["start"]
