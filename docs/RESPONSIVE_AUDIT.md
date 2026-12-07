# Responsive and performance audit

The Chromium suite exercises 15 public pages plus Sign In at the 19 requested viewports from 320×568 to 3840×2160. Additional checks cover the four mobile dashboards, the compact directory, appearance persistence, OS appearance changes and the 1024px institutional header boundary.

All 304 public route/viewport combinations passed the heading and page-width checks. The suite also checked for uncaught page and console errors.

Current artifacts are [mobile home](audit/current/mobile-home.png), [mobile sign-in](audit/current/mobile-sign-in.png), [desktop home](audit/current/desktop-home.png), and [measurement data](audit/current/measurements.json). The local captures include page heights, footer heights, width overflow and observed LCP candidates. The earlier screenshots were absent from this checkout, so historical heights lack matched visual baselines. Local Chromium timings describe laboratory samples. Lighthouse scores, CLS, INP, Firefox, WebKit and a physical-device LAN run still need verification.
