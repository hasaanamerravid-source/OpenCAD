# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.1.2 | Yes |
| 1.1.1 | Yes |
| < 1.1.1 | No |

Security fixes are released on the latest supported version only. Upgrade to 1.1.2 before reporting a vulnerability.

## Reporting a vulnerability

Please **do not open a public issue** for a suspected security vulnerability.

Use one of the following private channels:

- **GitHub private vulnerability reporting:** open the repository's **Security** tab and choose **Report a vulnerability** (recommended).
- **Email:** `security@example.invalid` (replace this placeholder with the maintainer's real security address before publishing; do not send reports to an unverified address).

Include:

- the OpenCAD version and operating system,
- steps to reproduce or a minimal malicious input file,
- the expected and observed impact,
- any suggested mitigation, if known.

## What to expect

- Acknowledgement within **3 business days**.
- An initial assessment and status update within **7 business days**.
- Progress updates at least weekly while the report is being investigated.
- Coordinated disclosure: we will agree on a fix and disclosure timeline with the reporter before publishing details. Credits are given by request.

Please allow us reasonable time to investigate and ship a fix before public disclosure.

## Scope

Reports of particular interest include:

- **File parsing:** malformed or hostile `.ocad.json`, DXF, and SVG inputs (memory exhaustion, panics, path traversal, injection).
- **Path handling:** native open/save/export dialogs, atomic save and backup files, recovery files, and filename sanitization.
- **Webview boundary:** Content Security Policy (CSP), Tauri capabilities/permissions, and command inputs crossing the frontend-to-Rust boundary.
- **Dependency advisories:** high-severity npm or Rust dependency vulnerabilities.

Out of scope: missing code signing on Windows/macOS bundles (documented as a known limitation), and social-engineering or physical-access attacks.
