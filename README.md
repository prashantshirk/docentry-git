# DocEntry — Isolated Clinic Operating System & Patient CRM

**DocEntry** is a multi-tenant Clinic Operating System built with **strict physical database isolation per clinic**. Every onboarded medical practice receives its own dedicated SQLite WAL database file, custom CORS origin policy, branded clinical workspace, and white-label patient portal.

> **Notice:** This repository is publicly visible for architectural inspection and showcase purposes. See [LICENSE](./LICENSE) — **All Rights Reserved**.

---

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          Vercel (3 React 19 SPAs)                       │
│  • landing-web  — SEO Marketing Site                                    │
│  • admin-web    — Super Admin Fleet Orchestrator                        │
│  • clinic-web   — Clinic Workspace (/) + Patient Portal (/book, /portal)│
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ HTTPS + Per-Clinic CORS Origin Lock
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Private Linux VM (systemd + Go 1.23)                 │
│  • Single static Go binary (backend/cmd/server)                         │
│  • Deployed automatically via GitHub Actions over Tailscale SSH         │
│  • Role-Based JWT Auth: owner | doctor | staff | receptionist | patient │
│  • Transactional Emails via Brevo API                                   │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Physical Per-Clinic SQLite WAL Storage               │
│  • Control DB: tenant registry, CORS origins, feature flags, audit log  │
│  • Tenant DBs: /tenants/<clinic-slug>.db (WAL mode + VACUUM INTO)       │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Core Capabilities

- **True Per-Clinic Database Isolation**: Zero shared patient tables. Each clinic operates on an independent SQLite WAL database file managed by the Super Admin Fleet Orchestrator.
- **Clinical Workspace (`clinic-web`)**:
  - OPD Appointment Scheduling & Approval Queue
  - Live Walk-in Queue Token Tracking
  - Patient Registry with structured Clinic IDs (e.g., `PFH-101`)
  - Consultation & Digital Rx Pad with medicine autocomplete and printable prescriptions
  - Patient-ID Billing & Instant Receipts
  - Multi-Doctor OPD Availability Schedules & Holiday Leaves
- **Strict Role-Based Access Control**:
  - **Doctors / Owners**: Full clinical access, prescriptions, and private Doctor ↔ Patient chats.
  - **Staff / Receptionists (Restricted Role)**: Manage appointments, billing, and Patient ↔ Staff managerial chats — blocked at both UI and API layers from prescriptions and Doctor ↔ Patient clinical threads.
- **White-Label Patient Portal (`/book`, `/portal`)**:
  - Self-service online booking by doctor and available time slot
  - Automated portal credentials sent via Brevo upon appointment approval
  - Left-sidebar health hub for appointments, prescriptions, invoices, DPDP JSON export, and full-screen role-isolated messaging (with image sharing)

---

## Repository Structure

| Directory | Stack | Purpose |
| :--- | :--- | :--- |
| `backend/` | Go 1.23, SQLite (WAL), JWT, Brevo | Multi-tenant API server, per-clinic DB manager, migrations, and email worker |
| `clinic-web/` | React 19, TypeScript, Vite, Tailwind v4, TanStack Query | Clinic dashboard (doctors/staff) and patient portal (`/book`, `/portal`) |
| `admin-web/` | React 19, TypeScript, Vite, Tailwind v4 | Super Admin control plane for provisioning clinics, CORS, and feature flags |
| `landing-web/` | React 19, TypeScript, Vite, Tailwind v4 | Standalone SEO-optimized marketing landing page |

---

## Local Inspection & Development

### Prerequisites
- **Go** `1.23+`
- **Node.js** `20+` & **pnpm**

### 1. Run the Backend
```bash
cd backend
go test -count=1 ./...
go run ./cmd/server
```

### 2. Run Any Frontend
Copy `.env.example` to `.env` (for `clinic-web`) and configure `VITE_API_URL` if pointing to a local server:
```bash
pnpm --dir clinic-web install
pnpm --dir clinic-web run dev
```

---

## License

**Proprietary — All Rights Reserved.**  
Copyright © 2026 Prashant Shirke. See [LICENSE](./LICENSE) for full terms.
