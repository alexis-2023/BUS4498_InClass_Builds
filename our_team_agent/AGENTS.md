# Routewise delivery build notes

Read `runtime/hosting-plan.md`, `runtime/hosting-rules.md`, `runtime/memory-plan.md`, `runtime/memory-rules.md`, `runtime/permissions-plan.md`, and `runtime/permission-rules.md` before changing the online app.

The supplied plans are project specifications, while the user's delivery-assistant brief and safety rules are the controlling requirements. Keep the app in `our_team_agent/`; preserve `event_radar/`. Never commit Supabase secret keys, AI keys, Resend API keys, Google keys, database passwords, or real customer data. Build one feature group at a time and test with made-up data. The public website is only a client; every privileged operation belongs in the protected Edge Function.
