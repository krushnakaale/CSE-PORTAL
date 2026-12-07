# Security audit

| Area | Status | Evidence |
| --- | --- | --- |
| Test isolation | VERIFIED_WORKING | Dedicated loopback-only test database names, temporary upload storage and fixture ownership checks. |
| SVG | VERIFIED_WORKING | Uploads and serving previously uploaded SVGs are blocked. Bundled application assets remain available. |
| Public signup | VERIFIED_WORKING | The retired signup route rejects account creation. Department-issued activation and legacy pending verification remain available. |
| Privileged MFA | PARTIAL | Enrollment gates Admin and HOD API access. HTTPS forces the policy. Privileged accounts cannot disable MFA while enforcement is enabled. |
| Academic access | PARTIAL | Student assignment and timetable queries apply cohort constraints. Scoped faculty submission filters retain ownership. Faculty cannot publish or modify published results. Other department isolation requires wider review. |
| Name correction | VERIFIED_WORKING for new requests | Regression coverage verifies the reauthentication gate, approval, profile update and rejected replay. Existing requests without the linked account ID require manual review. |
| Backups and rate limiting | PARTIAL | JSON export covers a subset. Full restoration and shared multi-instance rate limiting remain open. |

The demo generator targets a named isolated database and applies tag-scoped upserts and cleanup. The seed creates no email deliveries, trusted-device tokens or MFA codes.
