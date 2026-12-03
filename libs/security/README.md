# @my-portal/security

One interface for secrets and encryption, implemented per platform:
- desktop: Electron `safeStorage` (Windows DPAPI / macOS Keychain)
- mobile & TV: expo-secure-store (Keychain / Android Keystore)
- Raspberry Pi: a key file readable only by the service user
- cloud: environment secrets + per-user data separation

Rules: secrets never in files or the repo; data at rest encrypted for finance and wellbeing; devices pair with short-lived tokens.
