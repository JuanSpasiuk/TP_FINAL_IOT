FROM nodered/node-red:5.0.10-24

USER root
RUN mkdir -p /opt/gestor-deps/modules \
    && chown node-red:node-red /opt/gestor-deps /opt/gestor-deps/modules \
    && chmod 755 /opt/gestor-deps /opt/gestor-deps/modules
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
COPY --chown=node-red:node-red --chmod=644 modules/admin-auth-service.cjs /opt/gestor-deps/modules/admin-auth-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/catalog-admin-service.cjs /opt/gestor-deps/modules/catalog-admin-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/order-admin-service.cjs /opt/gestor-deps/modules/order-admin-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/evolution-webhook-service.cjs /opt/gestor-deps/modules/evolution-webhook-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/evolution-instance-admin-service.cjs /opt/gestor-deps/modules/evolution-instance-admin-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/conversation-service.cjs /opt/gestor-deps/modules/conversation-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/evolution-outbox-service.cjs /opt/gestor-deps/modules/evolution-outbox-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/payment-admin-service.cjs /opt/gestor-deps/modules/payment-admin-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/customer-admin-service.cjs /opt/gestor-deps/modules/customer-admin-service.cjs
COPY --chown=node-red:node-red --chmod=644 modules/metrics-admin-service.cjs /opt/gestor-deps/modules/metrics-admin-service.cjs
COPY --chown=node-red:node-red --chmod=644 scripts/provision-admin.cjs /opt/gestor-deps/provision-admin.cjs
COPY --chown=node-red:node-red --chmod=644 scripts/configure-evolution-webhook.cjs /opt/gestor-deps/configure-evolution-webhook.cjs
WORKDIR /usr/src/node-red
ENTRYPOINT ["/opt/gestor-deps/start.sh"]
