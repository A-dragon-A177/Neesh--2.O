// Builds the phone app against the server on this computer. Only for the Android test phone here.
const { execSync } = require("child_process");
const env = { ...process.env, APP_TEST_BUILD: "1" };
for (const cmd of ["npx vite build --mode app", "npx cap sync android"]) execSync(cmd, { stdio: "inherit", env });
