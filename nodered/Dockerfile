FROM nodered/node-red:5.0.10-24

USER root
RUN mkdir -p /opt/gestor-deps && chown node-red:node-red /opt/gestor-deps
USER node-red
WORKDIR /opt/gestor-deps
COPY --chown=node-red:node-red data/package.json ./package.json
COPY --chown=node-red:node-red data/package-lock.json ./package-lock.json
RUN npm ci --omit=dev
COPY --chown=node-red:node-red --chmod=755 start.sh /opt/gestor-deps/start.sh
COPY --chown=node-red:node-red --chmod=644 scripts/migrate.cjs /opt/gestor-deps/migrate.cjs
COPY --chown=node-red:node-red --chmod=644 scripts/hash-password.cjs /opt/gestor-deps/hash-password.cjs
COPY --chown=node-red:node-red --chmod=644 modules/order-service.cjs /opt/gestor-deps/modules/order-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/catalog-service.cjs /opt/gestor-deps/modules/catalog-service.cjs
WORKDIR /usr/src/node-red
ENTRYPOINT ["/opt/gestor-deps/start.sh"]
