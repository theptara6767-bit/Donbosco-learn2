# DON BOSCO LEARN

**DON BOSCO LEARN** is a full-stack Learning Management & AI-Powered Examination Platform supporting **Admin**, **Teacher**, and **Student** portals with Thai (default) and English localization, Light and Dark themes, persistent server-side file storage, document extraction, AI-grounded exam generation, timed online testing, automatic grading, and analytics.

## Core Features

- **Role-Based Portals**:
  - **Admin**: User & role management (create, edit, deactivate, delete, password reset), subject & class management, material & exam oversight, platform & AI provider settings, activity audit logs, and school-wide KPIs.
  - **Teacher**: Drag-and-drop multi-file upload (PDF, DOC, DOCX, PPT, PPTX, TXT, JPG, JPEG, PNG), real text/slide/table extraction, AI Document Reader with structured summaries, 10-step AI Examination Generator grounded strictly in uploaded materials, manual question builder, exam scheduling & duplication, manual essay grading with AI grading assistance, analytics, and CSV/Print-PDF export.
  - **Student**: Course & learning material library with preview and download, exam discovery with search & filters, timed online examination engine (countdown timer, question navigator, review flags, debounced autosave, auto-submit on timeout), automatic objective grading, score analytics, and profile settings.
- **Security & Persistence**:
  - Passwords hashed with Node `crypto.scryptSync` + per-user random salt and verified with `crypto.timingSafeEqual`.
  - Signed HMAC-SHA256 Bearer session tokens kept in memory (no tokens persisted to `localStorage`/`sessionStorage`), plus Firebase Google Sign-In verified server-side via `firebase-admin`.
  - Server-side upload validation (extension whitelist, MIME whitelist, 25 MB limit) and confined upload paths under `storage/uploads/`.
  - Atomic JSON persistence under `storage/database.json` and deployed Firebase `firestore.rules`.

## Local Development & Running

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure server-side environment variables (do not expose keys to the frontend):
   - `GEMINI_API_KEY`: Required for Gemini AI Document Reader, Vision OCR, and AI Exam Generator.
   - `OPENAI_API_KEY` (optional): Enables OpenAI as an alternative AI provider.
   - `OPENAI_COMPATIBLE_API_KEY` and `OPENAI_COMPATIBLE_BASE_URL` (optional): Enables OpenAI-compatible endpoints.
   - `ADMIN_INITIAL_PASSWORD` (optional): Sets the initial Admin password on first boot; if omitted, the Admin login screen presents a one-time First-Run Admin Setup form.

3. Start the full-stack server on port 3000:
   ```bash
   npm run dev
   ```

4. Run tests and type checks:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

## Deployment

Build the production frontend bundle and start the server:
```bash
npm run build
npm start
```
