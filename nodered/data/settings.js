const required = [
    "NODE_RED_CREDENTIAL_SECRET",
    "NODE_RED_ADMIN_USER",
    "NODE_RED_ADMIN_PASSWORD_HASH"
];
for (const name of required) {
    if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}
const { Pool } = require('pg');
const { createOrderService } = require('/opt/gestor-deps/modules/order-service.cjs');
const { createCatalogService } = require('/opt/gestor-deps/modules/catalog-service.cjs');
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
        catalogService: createCatalogService(businessPool)
    },
    logging: { console: { level: "info", metrics: false, audit: false } }
};
