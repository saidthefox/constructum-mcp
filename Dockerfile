# Update this digest deliberately, together with a complete adapter rehearsal.
FROM node:24-slim@sha256:2fe369e969550cde8e867afc3fe370b260140cab4a23d467074295b42163d553
ARG SYSTEMA_VCS_REF
RUN printf '%s\n' "$SYSTEMA_VCS_REF" | grep -Eq '^[0-9a-f]{40}$'
LABEL org.opencontainers.image.revision="$SYSTEMA_VCS_REF"
LABEL org.systema.first-party-license.expression="MIT"
LABEL org.systema.first-party-license.scope="/app/LICENSE"
WORKDIR /app
COPY package.json package-lock.json server.js protocol.js rate-limit.js LICENSE ./
EXPOSE 3021
USER node
CMD ["node", "server.js"]
