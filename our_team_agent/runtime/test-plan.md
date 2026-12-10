# Test plan

Entry point: `agent` (Supabase Edge Function). Recurring Skill: `agent/skills/customer-inquiry/SKILL.md` (`Delivery Operations Skill`).

Approved models to compare in test mode: `claude-haiku-5-5` and `claude-sonnet-5-5`. Run N1, E1, and E2 from `HANDOFF.md` with each model and record pass/fail, elapsed milliseconds, input tokens, and output tokens.

Every customer response includes `status`, `reasons`, `dry_run`, `ms`, and `usage`. With `dry_run:true`, the function may read approved catalog/memory/lessons but must save nothing, send nothing, upload nothing, approve nothing, and change no status. The employee workflow is authenticated separately and is tested with fictional users and addresses.

The complete acceptance suite is exactly N1–N5 and E1–E3 in `HANDOFF.md`: catalog questions and placement extraction, approval/editing/scheduling, delivery-zone and Google ETA behavior including previous-stop origin, private access details/proof and tracker, memory/tenant isolation, missing address, injection/access-code privacy, proof-before-delivered, and duplicate/provider/cross-tenant errors.
