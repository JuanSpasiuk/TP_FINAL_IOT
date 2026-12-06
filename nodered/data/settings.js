const required = [
    "NODE_RED_CREDENTIAL_SECRET",
    "NODE_RED_ADMIN_USER",
    "NODE_RED_ADMIN_PASSWORD_HASH",
    "EVOLUTION_WEBHOOK_TOKEN"
];
for (const name of required) {
    if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}
const { Pool } = require('pg');
const { createOrderService } = require('/opt/gestor-deps/modules/order-service.cjs');
const { createCatalogService } = require('/opt/gestor-deps/modules/catalog-service.cjs');
const { createAdminAuthService, createAdminAuthHelpers } = require('/opt/gestor-deps/modules/admin-auth-service.cjs');
const { createCatalogAdminService } = require('/opt/gestor-deps/modules/catalog-admin-service.cjs');
const { createOrderAdminService } = require('/opt/gestor-deps/modules/order-admin-service.cjs');
const { createEvolutionWebhookService } = require('/opt/gestor-deps/modules/evolution-webhook-service.cjs');
const { createEvolutionInstanceAdminService } = require('/opt/gestor-deps/modules/evolution-instance-admin-service.cjs');
const { createConversationService } = require('/opt/gestor-deps/modules/conversation-service.cjs');
const { createEvolutionOutboxService } = require('/opt/gestor-deps/modules/evolution-outbox-service.cjs');
const { createPaymentAdminService } = require('/opt/gestor-deps/modules/payment-admin-service.cjs');
const { createCustomerAdminService } = require('/opt/gestor-deps/modules/customer-admin-service.cjs');
const { createMetricsAdminService } = require('/opt/gestor-deps/modules/metrics-admin-service.cjs');
const businessPool = new Pool({
    host: process.env.BUSINESS_DB_HOST,
    port: Number(process.env.BUSINESS_DB_PORT || 5432),
    database: process.env.BUSINESS_DB_NAME,
    user: process.env.BUSINESS_DB_USER,
    password: process.env.BUSINESS_DB_PASSWORD,
    application_name: 'gestor-pedidos-nodered',
    max: 5,
    connectionTimeoutMillis: 10000,
    statement_timeout: 30000
});
const adminAuthService = createAdminAuthService(businessPool, { bcrypt: require('bcryptjs') });
const adminAuthHelpers = createAdminAuthHelpers({
    secureCookie: process.env.SESSION_COOKIE_SECURE === 'true',
    authService: adminAuthService
});
const catalogAdminService = createCatalogAdminService(businessPool);
const orderAdminService = createOrderAdminService(businessPool);
const evolutionWebhookService = createEvolutionWebhookService(businessPool, {
    expectedToken: process.env.EVOLUTION_WEBHOOK_TOKEN,
    expectedInstance: process.env.EVOLUTION_INSTANCE_NAME || 'gestor-pedidos'
});
const evolutionInstanceAdminService = createEvolutionInstanceAdminService({
    apiUrl: process.env.EVOLUTION_API_URL,
    apiKey: process.env.EVOLUTION_API_KEY,
    instance: process.env.EVOLUTION_INSTANCE_NAME || 'gestor-pedidos'
});
const conversationService = createConversationService(businessPool);
const evolutionOutboxService = createEvolutionOutboxService(businessPool, {
    apiUrl: process.env.EVOLUTION_API_URL,
    apiKey: process.env.EVOLUTION_API_KEY,
    instance: process.env.EVOLUTION_INSTANCE_NAME || 'gestor-pedidos',
    enabled: process.env.EVOLUTION_SEND_ENABLED === 'true'
});
const paymentAdminService = createPaymentAdminService(businessPool);
const customerAdminService = createCustomerAdminService(businessPool);
const metricsAdminService = createMetricsAdminService(businessPool);
module.exports = {
    flowFile: "flows.json",
    flowFilePretty: true,
    uiPort: 1880,
    credentialSecret: process.env.NODE_RED_CREDENTIAL_SECRET,
    adminAuth: {
        type: "credentials",
        users: [{
            username: process.env.NODE_RED_ADMIN_USER,
            password: process.env.NODE_RED_ADMIN_PASSWORD_HASH,
            permissions: "*"
        }]
    },
    functionExternalModules: false,
    functionGlobalContext: {
        bcrypt: require("bcryptjs"),
        crypto: require("crypto"),
        orderService: createOrderService(businessPool),
        catalogService: createCatalogService(businessPool),
        catalogAdminService,
        orderAdminService,
        evolutionWebhookService,
        evolutionInstanceAdminService,
        conversationService,
        evolutionOutboxService,
        paymentAdminService,
        customerAdminService,
        metricsAdminService,
        adminAuthService,
        adminAuthHelpers
    },
    logging: { console: { level: "info", metrics: false, audit: false } }
};
