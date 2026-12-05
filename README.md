# 🚀 ProjectHub — Developer Workspace & Project Management Platform

ProjectHub is a modern, production-grade workspace and project management web application tailored for software developers, technical teams, and solo builders. It unifies project tracking, task boards, deep work session timers, private cloud storage, AI assistance, calendar notifications, Google Drive linking, and local desktop synchronization into a single, cohesive dashboard.

---

## ✨ Features & Modules

### 1. 📂 Projects & Workspace Management
- **Centralized Project Catalog**: Manage multiple projects with custom statuses (`planning`, `in_progress`, `completed`, `on_hold`, `archived`), priorities (`low`, `medium`, `high`, `urgent`), categories, and tech stack tags.
- **Detailed Project View**: 6 dedicated tabs per project:
  - **Overview**: Description, metadata, tech stack badges, deadline metrics, and quick action bar.
  - **Tasks**: Filtered project task lists and progress indicators.
  - **Milestones**: Roadmap timeline tracking target dates and completion status.
  - **Files**: Dedicated project asset repository with instant preview and download.
  - **Notes**: Markdown-ready documentation and project-specific scratchpads.
  - **History**: Audit trail tracking status updates, member activity, and commits.
- **Project ZIP Export**: Bundle and download all project files, metadata, and task exports in a single ZIP file powered by client-side streaming.

### 2. 📋 Interactive Kanban & Task Tracking
- **5-Column Workflow**: Move tasks seamlessly between `Backlog`, `Todo`, `In Progress`, `In Review`, and `Done`.
- **Dynamic Task Metadata**: Due dates, priorities, subtask checklist counters, tags, and project associations.
- **Automated Progress Sync**: Project overall completion percentages recalculate automatically as tasks reach completion.
- **View Toggle**: Switch effortlessly between the visual Kanban board and a compact tabular list view.

### 3. ⏱️ Deep Work Sessions & Session Journal
- **Persistent Live Stopwatch**: Global work timer that continues running across page navigations and browser refreshes with delta timestamp tracking.
- **Floating Active Session Bar**: Pause, resume, minimize, and stop sessions from anywhere in the application.
- **Reflective Journaling**: Prompting prompt on session completion:
  - Summary of work accomplished.
  - Blockers and challenges encountered.
  - Clear next steps for the next session.
- **"Continue Where You Stopped"**: One-click resume widget on the dashboard that surfaces your last unfinished task and previous session notes.

### 4. 📁 File Manager & Supabase Storage
- **Drag-and-Drop Uploader**: Direct upload pipeline supporting code, images, archives, documents, and videos.
- **Strict Tenant Isolation**: Files are stored in a private Supabase Storage bucket (`project-files`) organized by user and file IDs with strict Row Level Security (RLS).
- **Time-Limited Signed URLs**: Secure authenticated access to download and preview files without public bucket exposure.
- **Search & Filters**: Filter by project, file category (images, documents, code, archives), and search by name.

### 5. 🤖 Gemini 3.8 Flash AI Assistant
- **Context-Aware Workspace Assistant**: Chat with Google's Gemini 3.8 Flash model (`gemini-3.8-flash` or `models/gemini-3.8-flash`) directly within the dashboard.
- **Automatic Workspace Context**: The assistant automatically inspects your active projects, pending high-priority tasks, and recent session notes to give actionable advice.
- **Daily Executive Briefing**: Generate on-demand daily summaries highlighting your most critical deadlines, blocker mitigations, and prioritized to-do list.
- **Resilient Fallback Mode**: Gracefully operates even when offline or before an API key is configured with built-in heuristic analysis.

### 6. 📅 Calendar, Reminders & Email Notifications
- **Unified Event Calendar**: Month and week grid views displaying task due dates, milestone targets, and custom reminders.
- **Multi-Channel Reminders**: Configure alerts via in-app notification center or high-priority email delivery via Resend.
- **Automated Cron Processor**: Deduplicated background processing with idempotency keys ready for Vercel Cron or scheduled webhooks.
- **Notification Inbox**: Mark as read, filter unread alerts, and jump directly to relevant project items.

### 7. ☁️ Google Drive Integration
- **OAuth 2.0 Flow**: Connect Google Drive securely with token refresh rotation.
- **Document Picker**: Link Google Docs, Sheets, Slides, and Drive folders directly to projects.
- **Live Search & Fallback**: Search Drive files with metadata, web links, and file icon categorization, plus a demo mode for testing without credentials.

### 8. 💻 Desktop Synchronization & CLI
- **Two-Way Sync Architecture**: Synchronize local project folders on developer workstations with ProjectHub cloud storage.
- **Device Management**: Register and inspect connected desktop machines, configure conflict resolution strategies (`server_wins`, `client_wins`, `manual`), and customize `.projecthubignore` rules.
- **Standalone Node.js CLI**: Run `scripts/projecthub-sync-cli.js` on your computer to watch directories, upload local changes, and fetch remote updates via pre-signed S3/Supabase upload URLs.

### 9. 🔍 Global Search & Command Palette
- **Keyboard Shortcut (`Ctrl+K` / `Cmd+K`)**: Rapidly search across projects, tasks, past work sessions, and uploaded files.
- **Quick Navigation**: Keyboard-accessible results with status badges and instant deep-links.

---

## 🛠️ Tech Stack

- **Framework**: [Next.js](https://nextjs.org/) (v16.2 with App Router and Turbopack)
- **UI Library**: [React 19](https://react.dev/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) & [Lucide React](https://lucide.dev/) Icons
- **Database & Auth**: [Supabase](https://supabase.com/) (PostgreSQL with RLS, SSR Auth, Edge Storage)
- **AI Engine**: Google Gemini API via official `@google/genai` SDK (`gemini-3.8-flash`)
- **Email Service**: [Resend](https://resend.com/) API
- **File Utilities**: [JSZip](https://stuk.github.io/jszip/) for client-side archive generation
- **TypeScript**: Strict type-checking across all schemas, server actions, and API routes

