// Kept as a desktop-local entrypoint for existing build scripts; the root script is the
// single implementation that updates every manifest, lockfile and Cargo metadata.
await import("../../scripts/set-version.mjs");
