const required = [
    "NODE_RED_CREDENTIAL_SECRET",
    "NODE_RED_ADMIN_USER",
    "NODE_RED_ADMIN_PASSWORD_HASH"
];
for (const name of required) {
    if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}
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
        crypto: require("crypto")
    },
    logging: { console: { level: "info", metrics: false, audit: false } }
};
