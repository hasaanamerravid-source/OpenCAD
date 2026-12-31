# Contributing to OpenCAD

OpenCAD welcomes contributions from CAD users, geometry developers, accessibility specialists, designers, and technical writers.

## Development setup

Requires Node.js 22+ and Rust 1.97+ (the exact toolchain, 1.100.0, is pinned in `rust-toolchain.toml`), plus the Tauri 2 system dependencies for your OS.

```bash
npm install
npm run tauri:dev
```

For frontend-only work:

```bash
npm run dev
```

Before opening a pull request, run:

```bash
npm run build
npm test
npm audit --audit-level=high
cargo fmt --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml
```

CI runs the frontend build, Vitest tests, npm audit, Rust tests/check, cargo audit, and a version consistency check.

## Version bumps

The version must match in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`. Update all three together (along with `CHANGELOG.md`); CI fails on any mismatch. Do not bump versions in unrelated pull requests.

## Architecture rules

- Keep the document schema in `src/types/cad.ts` and `src-tauri/src/model.rs` aligned.
- Put reusable geometry logic in `src/lib/geometry.ts` or `src-tauri/src/geometry.rs`.
- Keep component state local unless it affects the document, selection, viewport, or command pipeline.
- Prefer pure document operations followed by a single history commit.
- Do not add cloud accounts, telemetry, or network dependencies to the core application without an explicit opt-in design.
- Preserve keyboard operability and accessible labels for every new control.

## Adding a drawing command

A typical command needs:

1. A geometry/document operation.
2. A tool ID and canvas pointer workflow if interactive.
3. A command alias in `src/stores/cadStore.ts`.
4. A ribbon/menu entry when discoverability matters.
5. A help entry in `src/components/HelpDialog.tsx`.
6. Tests or a small reproducible example where practical.

## File format changes

The `.ocad.json` format is versioned. Breaking schema changes must:

- increment the format version,
- provide a migration path,
- update both TypeScript and Rust types,
- update the README format section.

## Code style

- TypeScript is strict; avoid `any` except at explicit serialization/UI boundaries.
- Rust code is formatted with `cargo fmt`.
- Keep UI copy concise and action-oriented.
- Prefer standard CAD terminology over invented names.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
