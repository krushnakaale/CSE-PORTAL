# CSE Portal upgrade report

This checkout contained the React/FastAPI portal, local MongoDB configuration and existing academic workflows. Earlier audit artifacts and Git metadata were absent. DEVELOPMENT.txt retained previous measurements.

| Priority | Area | Status |
| --- | --- | --- |
| P0 | Disposable test databases and SVG restrictions | VERIFIED_WORKING |
| P1 | Unified authentication and privileged MFA | PARTIAL |
| P1 | Result protection, scoped assignment access and name correction | PARTIAL |
| P2 | System appearance and institutional navigation | VERIFIED_WORKING |
| P2 | LAN launcher | IMPLEMENTED_UNVERIFIED |
| P2 | Official draft import | VERIFIED_WORKING for the three-source catalogue |
| P2 | Durable media, backups and restore | PARTIAL |
| P3 | Official institutional content and verified grading | PARTIAL |
| P4 | Private study materials, ATKT and admit cards | NOT_FOUND as complete workflows |

Frontend changes cover appearance, navigation, authentication, profile and directory review, results, CMS and the department contact display. Backend changes cover authorization, result and submission queries, media, CMS draft metadata, academic indexes and demo isolation. Legacy theme records remain stored. Analytics and backup routes moved to the administration module when theme endpoints were retired.

API changes include retirement of public signup and theme endpoints, appearance-only preferences, official source preview and import, faculty-ID migration preview and protected name correction review. MongoDB adds a sparse official-source uniqueness index and name-correction lookup indexes. Faculty migration remains preview-only.

The production build passed. The full isolated regression run passed 38 tests, including Chromium checks for all requested viewports and mobile sign-in for each role. After the final attendance-scope change, all 25 selected API tests passed. Starlette emitted one dependency deprecation warning. Hosted deployment, email delivery and persistent storage remain unverified. The release-readiness checklist remains open.

[Security](SECURITY_AUDIT.md) · [Responsive audit](RESPONSIVE_AUDIT.md) · [Official sources](OFFICIAL_DATA_IMPORT_REPORT.md) · [Demo dataset](DEMO_DATA_REPORT.md) · [Deployment](DEPLOYMENT.md)
