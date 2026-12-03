// Pre-fetches the mongod binary at BUILD time (not at end-user runtime) and
// copies it into electron/resources/mongodb-binaries/, which electron-builder
// bundles as extraResources. The installed app points MONGOMS_SYSTEM_BINARY
// at the bundled copy, so mongodb-memory-server never tries to download
// anything on the end user's machine.
const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "..", "resources", "mongodb-binaries");

async function main() {
  // Resolve mongodb-memory-server-core from the server workspace, where it's
  // already installed as a dependency of mongodb-memory-server.
  const corePath = require.resolve("mongodb-memory-server-core", {
    paths: [path.join(__dirname, "..", "..", "server", "node_modules")],
  });
  const { MongoBinary } = require(path.join(path.dirname(corePath), "util", "MongoBinary"));

  console.log("Resolving/downloading mongod binary (this only runs at build time)...");
  const binaryPath = await MongoBinary.getPath({});
  console.log(`Resolved binary: ${binaryPath}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const destPath = path.join(OUT_DIR, path.basename(binaryPath));
  fs.copyFileSync(binaryPath, destPath);
  console.log(`Copied to: ${destPath}`);
}

main().catch((err) => {
  console.error("Failed to prepare mongo binary:", err);
  process.exit(1);
});
