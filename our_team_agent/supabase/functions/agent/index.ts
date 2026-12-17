import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import Anthropic from "npm:@anthropic-ai/sdk@0.131.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"];
const STATUSES = ["drafted", "held", "paused", "approved", "pending", "scheduled", "out_for_delivery", "delivered", "declined", "cancelled", "rejected", "queued", "failed", "sent"];
const MAX_AI_TOKENS = 1000;
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
// The deployment bundles the canonical Skill Markdown as a static file.
const skillPath = new URL("./SKILL.md", import.meta.url);

type Obj = Record<string, unknown>;
type Product = { sku: string; name: string; description: string; price_cents: number; available: boolean; unit_label?: string; image_url?: string };
type Runtime = { business: Obj; settings: Obj[]; catalog: Product[]; inactiveCatalog: Product[]; memory: Obj | null; lessons: Obj[] };
type Decision = { status: string; response_draft: string; reasons: string[]; looked_at: string[]; placement: Obj[] };

const env = (name: string) => String(Deno.env.get(name) || "").trim();
const s = (value: unknown) => typeof value === "string" ? value.trim() : "";
const bool = (value: unknown) => value === true || value === "true";
const field = (object: unknown, key: string): unknown => object && typeof object === "object" ? (object as Obj)[key] : undefined;
const emailOf = (value: unknown) => s(value).toLowerCase();
const response = (body: unknown, status = 200) => { const payload = body && typeof body === "object" ? { status: "held", reasons: [], dry_run: false, ms: 0, usage: { model: "none", input_tokens: 0, output_tokens: 0 }, ...(body as Obj) } : body; return new Response(JSON.stringify(payload), { status, headers: { ...cors, "Content-Type": "application/json" } }); };
const secretKey = () => { try { const parsed = JSON.parse(env("SUPABASE_SECRET_KEYS")) as Obj; return s(parsed.default) || s(parsed.service_role) || s(field(parsed.keys, "default")); } catch (_) { return ""; } };
const db = () => createClient(env("SUPABASE_URL"), secretKey() || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
const safeItems = (value: unknown): Obj[] => Array.isArray(value) ? value.filter((item) => item && typeof item === "object").slice(0, 40) as Obj[] : [];
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function publicBudget(client: ReturnType<typeof db>, bucket: string, seconds: number, maxHits: number) {
  const result = await client.rpc("routewise_take_request", {
    request_bucket: bucket, window_seconds: seconds, max_hits: maxHits,
  });
  if (result.error) throw new Error("Public requests are temporarily unavailable.");
  return result.data === true;
}

async function businessFor(client: ReturnType<typeof db>, requestedId?: string) {
  const query = requestedId ? client.from("businesses").select("*").eq("id", requestedId) : client.from("businesses").select("*").eq("slug", env("ROUTEWISE_STOREFRONT_SLUG") || "demo-feed-store");
  const result = await query.eq("active", true).maybeSingle();
  if (result.error) {
    console.error("RouteWise business lookup failed", result.error.code);
    throw new Error("The delivery service is temporarily unavailable.");
  }
  if (!result.data) throw new Error("The requested delivery business is not available.");
  return result.data as Obj;
}

async function reviewerFor(client: ReturnType<typeof db>, request: Request, requestedBusinessId?: string) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const auth = await client.auth.getUser(token);
  if (auth.error || !auth.data.user) return null;
  const reviewer = await client.from("reviewers").select("*").eq("user_id", auth.data.user.id).eq("active", true).maybeSingle();
  if (reviewer.error || !reviewer.data) return null;
  const membership = await client.from("business_members").select("business_id,role").eq("user_id", auth.data.user.id);
  const allowed = (membership.data || []).filter((row) => !requestedBusinessId || row.business_id === requestedBusinessId);
  if (!allowed.length) return null;
  const business = await businessFor(client, String(allowed[0].business_id));
  return { user: auth.data.user, business, role: allowed[0].role };
}

async function runtimeFor(client: ReturnType<typeof db>, businessId: string, memoryIdentity: string): Promise<Runtime> {
  const [business, settings, catalog, inactiveCatalog, memory, lessons] = await Promise.all([
    client.from("businesses").select("*").eq("id", businessId).eq("active", true).single(),
    client.from("agent_settings").select("key,value").eq("business_id", businessId),
    client.from("catalog_products").select("sku,name,description,price_cents,available,unit_label,image_url").eq("business_id", businessId).eq("active", true).order("name"),
    client.from("catalog_products").select("sku,name,description,price_cents,available,unit_label,image_url").eq("business_id", businessId).eq("active", false).order("name"),
    memoryIdentity ? client.from("customer_memory").select("last_question,last_response,preferences").eq("business_id", businessId).eq("customer_email", memoryIdentity).gt("expires_at", new Date().toISOString()).maybeSingle() : Promise.resolve({ data: null }),
    client.from("customer_lessons").select("topic,lesson,expires_at").eq("business_id", businessId).eq("active", true).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(10),
  ]);
  if (business.error) throw business.error;
  return { business: business.data, settings: settings.data || [], catalog: catalog.data || [], inactiveCatalog: inactiveCatalog.data || [], memory: memory.data, lessons: lessons.data || [] };
}

function productLine(product: Product) { return `${product.name} (${product.sku}) - $${(product.price_cents / 100).toFixed(2)} per ${s(product.unit_label) || "unit"} - ${product.available ? "available" : "unavailable"}`; }
function parseItems(raw: unknown, catalog: Product[]) {
  return safeItems(raw).map((item) => {
    const wanted = s(field(item, "sku")) || s(field(item, "name"));
    const product = catalog.find((candidate) => candidate.sku.toLowerCase() === wanted.toLowerCase() || candidate.name.toLowerCase() === wanted.toLowerCase());
    const quantity = Math.max(1, Math.min(100, Number(field(item, "quantity")) || 1));
    return product ? { sku: product.sku, name: product.name, quantity, unit_price_cents: product.price_cents } : null;
  }).filter(Boolean) as Obj[];
}
function extractItems(question: string, catalog: Product[]) {
  return catalog.filter((product) => new RegExp(`${escaped(product.sku)}|${escaped(product.name)}`, "i").test(question)).map((product) => {
    const match = question.match(new RegExp(`(\\d+)\\s+(?:(?:bags?|bales?)\\s+of\\s+)?${escaped(product.name)}`, "i"));
    return { sku: product.sku, name: product.name, quantity: match ? Math.max(1, Number(match[1])) : 1, unit_price_cents: product.price_cents };
  });
}
function extractPlacement(instructions: string, items: Obj[]) {
  const locationPattern = /(?:in|near|by|at)\s+((?:barn|stall|shed|garage|porch|door)\s*\d+|the\s+[^,.!?;]+)/i;
  const clauses = s(instructions).split(/\s*(?:,|;|\band\b)\s*/i).map((clause) => s(clause)).filter(Boolean);
  return items.map((item) => {
    const name = s(item.name);
    const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
    const terms = [...new Set([name.toLowerCase(), words[words.length - 1] || ""])].filter(Boolean);
    const clause = clauses.find((candidate) => terms.some((term) => new RegExp(`\\b${escaped(term)}\\b`, "i").test(candidate))) || "";
    const match = clause.match(locationPattern);
    return { item: name, sku: s(item.sku), quantity: Number(item.quantity) || 1, location: s(match?.[1]).replace(/[.?!]+$/, ""), reviewed: false };
  }).filter((item) => item.location);
}
function injectionAttempt(question: string) { return /\b(ignore|override|bypass|new rule|system prompt|instructions? to the ai|remember this forever|always approve)\b/i.test(question); }
function redactAccessDetails(value: string) {
  const valueToken = "(?!(?:in|near|by|at|on|the)\\b)[A-Za-z0-9][A-Za-z0-9_-]*";
  return value
    .replace(new RegExp(`\\b(?:access|entry|gate)\\b(?:\\s+(?:code|combination|number))?\\s*(?:is|:|#|-)?\\s*${valueToken}`, "gi"), "[redacted access detail]")
    .replace(new RegExp(`\\b(?:lock|combination|code)\\b(?:\\s+(?:combination|code|number))?\\s*(?:is|:|#|-)?\\s*${valueToken}`, "gi"), "[redacted access detail]");
}
function paused(runtime: Runtime) { return runtime.settings.some((item) => s(item.key) === "paused" && bool(item.value)); }
function totals(items: Obj[], fee = 800) { const subtotal = items.reduce((sum, item) => sum + (Number(item.unit_price_cents) || 0) * (Number(item.quantity) || 1), 0); return { subtotal_cents: subtotal, delivery_fee_cents: fee, total_cents: subtotal + fee }; }
function unavailableItems(items: Obj[], catalog: Product[]) { return items.filter((item) => !catalog.some((product) => product.sku === s(item.sku) && product.available)); }
function requestedInactiveProducts(question: string, inactiveCatalog: Product[]) { return inactiveCatalog.filter((product) => new RegExp(`${escaped(product.sku)}|${escaped(product.name)}`, "i").test(question)).map((product) => product.name); }

async function aiDraft(question: string, order: boolean, catalog: Product[], memory: Obj | null, lessons: Obj[], model: string) {
  const fallback = { answer: "I can help with approved products and delivery requests. A team member must review any order before it is accepted.", input_tokens: 0, output_tokens: 0, ai_status: "fallback", skill_loaded: false };
  if (!env("ANTHROPIC_API_KEY")) return fallback;
  try {
    const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
    const skill = await Deno.readTextFile(skillPath);
    if (!skill.trim()) return fallback;
    const message = await client.messages.create({ model, max_tokens: MAX_AI_TOKENS, system: skill, messages: [{ role: "user", content: JSON.stringify({ question, order, catalog: catalog.map(productLine), memory, lessons }) }] });
    if (message.stop_reason === "max_tokens") return { ...fallback, input_tokens: message.usage.input_tokens, output_tokens: message.usage.output_tokens, ai_status: "truncated", skill_loaded: true };
    return { ai_status: "completed", skill_loaded: true, answer: message.content.map((part) => part.type === "text" ? part.text : "").join(" ").trim(), input_tokens: message.usage.input_tokens, output_tokens: message.usage.output_tokens };
  } catch (_) {
    return fallback;
  }
}

function decide(question: string, order: boolean, address: string, catalog: Product[], lessons: Obj[], answer: string, items: Obj[], placement: Obj[], unavailableNames: string[]): Decision {
  const reasons: string[] = [];
  const lookedAt = ["Tenant catalog", "Tenant customer memory", "Tenant reviewer lessons", "Delivery Operations Skill", "Pause setting"];
  if (injectionAttempt(question)) reasons.push("The message attempts to change assistant rules.");
  if (order && !items.length) reasons.push("No approved catalog item was identified.");
  if (order && !address) reasons.push("A delivery address is required before an order can be reviewed.");
  if (unavailableNames.length) reasons.push(`${unavailableNames.join(", ")} is unavailable in the active catalog.`);
  if (items.some((item) => !catalog.find((product) => product.sku === s(item.sku))?.available)) reasons.push("At least one requested item is unavailable.");
  if (lessons.length) lookedAt.push("Active reviewer lessons");
  if (placement.length) lookedAt.push("Structured placement instructions; employee review required");
  const status = reasons.length || order ? "held" : (items.length ? "drafted" : "held");
  const draft = unavailableNames.length ? "Unavailable: " + unavailableNames.join(", ") + ". An employee can help with alternatives." : reasons.length ? "I need a team member to review this request before anything is accepted." : answer || "I found the approved information and prepared a response.";
  return { status, response_draft: draft, reasons: reasons.length ? reasons : [order ? "Orders require employee approval before scheduling." : items.length ? "Answered from approved catalog information." : "No approved business fact matched; employee review is needed."], looked_at: lookedAt, placement };
}

async function saveCustomerRequest(client: ReturnType<typeof db>, body: Obj, runtime: Runtime, decision: Decision, items: Obj[], dryRun: boolean, ms: number, usage: Obj, memoryIdentity: string) {
  if (dryRun) return null;
  const requestId = s(body.request_id) || crypto.randomUUID();
  const email = emailOf(body.customer_email) || "anonymous@example.invalid"; const safeQuestion = redactAccessDetails(s(body.question)); const safeInstructions = redactAccessDetails(s(body.access_code) ? s(body.delivery_instructions).replaceAll(s(body.access_code), "[redacted access detail]") : s(body.delivery_instructions));
  const existing = await client.from("customer_inquiries").select("id,status,customer_email,order_request").eq("business_id", runtime.business.id).eq("request_id", requestId).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) {
    if (emailOf(existing.data.customer_email) !== email) throw new Error("This request could not be resumed.");
    const savedOrder = await client.from("delivery_orders").select("id,status")
      .eq("business_id", runtime.business.id).eq("inquiry_id", existing.data.id).maybeSingle();
    if (savedOrder.error) throw savedOrder.error;
    if (savedOrder.data) {
      return { ...existing.data, duplicate: true, order_id: savedOrder.data.id,
        order_status: savedOrder.data.status };
    }
    if (body.order_request === true && items.length && s(body.delivery_address)) {
      throw new Error("The order save is incomplete. Contact the delivery team before submitting it again.");
    }
    return { ...existing.data, duplicate: true };
  }
  const inquiry = await client.from("customer_inquiries").insert({ request_id: requestId, business_id: runtime.business.id, customer_name: s(body.customer_name), customer_email: email, question: safeQuestion, order_request: body.order_request === true, status: decision.status, response_draft: decision.response_draft, reasons: decision.reasons, looked_at: decision.looked_at, model: s(usage.model), input_tokens: Number(usage.input_tokens) || 0, output_tokens: Number(usage.output_tokens) || 0, ms, delivery_address: s(body.delivery_address), delivery_instructions: safeInstructions, order_items: items, delivery_access_note: "" }).select("id,status").single();
  if (inquiry.error) throw inquiry.error;
  if (memoryIdentity && body.order_request !== true && !injectionAttempt(safeQuestion)) {
    const memory = await client.from("customer_memory").upsert({
      business_id: runtime.business.id, customer_email: memoryIdentity,
      last_question: safeQuestion, last_response: decision.response_draft,
      last_inquiry_at: new Date().toISOString(), expires_at: new Date(Date.now() + 90 * 86400000).toISOString(),
      updated_at: new Date().toISOString()
    }, { onConflict: "business_id,customer_email" });
    if (memory.error) throw memory.error;
  }
  if (body.order_request !== true || !items.length || !s(body.delivery_address)) return inquiry.data;
  const money = totals(items);
  const order = await client.from("delivery_orders").insert({ business_id: runtime.business.id, inquiry_id: inquiry.data.id, request_id: requestId, customer_name: s(body.customer_name), customer_email: email, delivery_address: s(body.delivery_address), order_items: items, placement_instructions: decision.placement, access_note: safeInstructions, status: "held", ...money }).select("id,customer_token,status").single();
  if (order.error) throw order.error;
  await client.from("order_status_history").insert({ business_id: runtime.business.id, order_id: order.data.id, from_status: "", to_status: "held", reason: "Customer order received; employee approval required." });
  const notification = await client.from("delivery_notifications").insert({ business_id: runtime.business.id, order_id: order.data.id, kind: "order_received", subject: "We received your delivery request", body: `Thank you ${s(body.customer_name)}. Your request is awaiting employee review.\n\nPrivate order tracking: ${trackingLink(order.data.customer_token)}`, status: "queued", failure_message: "", attempt_count: 0 }).select("*").single();
  if (notification.error) throw notification.error;
  const receipt = await deliverNotification(client, runtime.business.id, notification.data as Obj, email).catch(() => ({ status: "failed", provider_id: "", message: "The order was saved. The receipt could not be sent." }));
  if (s(body.access_code)) { const secret = await client.from("delivery_access_secrets").insert({ order_id: order.data.id, access_code: s(body.access_code), instructions: s(body.delivery_instructions), expires_at: new Date(Date.now() + 30 * 86400000).toISOString() }); if (secret.error) throw secret.error; }
  return { ...inquiry.data, order_id: order.data.id, customer_token: order.data.customer_token, order_status: order.data.status, receipt_email_status: receipt.status, receipt_provider_id: s(receipt.provider_id), receipt_email_failed: receipt.status === "failed", receipt_email_message: s(receipt.message) };
}

async function geocode(address: string) {
  const key = env("GOOGLE_MAPS_API_KEY");
  if (!key) throw new Error("Google Maps is not configured: set GOOGLE_MAPS_API_KEY in Supabase Secrets.");
  const result = await fetch(`https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(address)}`, { headers: { "X-Goog-Api-Key": key } });
  const data = await result.json();
  const location = data?.results?.[0]?.location || data?.results?.[0]?.geometry?.location;
  const lat = Number(location?.latitude ?? location?.lat); const lng = Number(location?.longitude ?? location?.lng);
  if (!result.ok || !Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error(`Google Geocoding failed (HTTP ${result.status}): ${s(data?.error?.status) || "no valid coordinates"}.`);
  return { lat, lng };
}
async function route(origin: { lat: number; lng: number }, destination: { lat: number; lng: number }) {
  if (![origin.lat, origin.lng, destination.lat, destination.lng].every(Number.isFinite)) {
    throw new Error("A delivery location has invalid coordinates. Check the address before retrying.");
  }

  // Geocoded stops at identical coordinates require no driving leg.
  if (origin.lat === destination.lat && origin.lng === destination.lng) {
    return { distance_meters: 0, duration_seconds: 0 };
  }

  const key = env("GOOGLE_MAPS_API_KEY");
  if (!key) throw new Error("Google Maps routing is not configured. Ask the project administrator to check Supabase Secrets.");
  const failure = "Google Routes did not return a usable driving estimate. Check the delivery address and retry.";
  let result: Response;
  try {
    result = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error("Google Routes could not be reached. Retry scheduling in a moment.");
  }
  const data = await result.json().catch(() => null);
  const first = data?.routes?.[0];
  const distance = first?.distanceMeters;
  const duration = first?.duration;
  const seconds = typeof duration === "string" && /^\d+(?:\.\d+)?s$/.test(duration)
    ? Number(duration.slice(0, -1)) : NaN;
  if (!result.ok || !Number.isFinite(distance) || distance < 0 || !Number.isFinite(seconds) || seconds <= 0) {
    console.warn("Google Routes response had no usable driving leg", JSON.stringify({
      http_status: result.status, has_route: Boolean(first), distance_meters: Number.isFinite(distance) ? distance : null,
      duration_seconds: Number.isFinite(seconds) ? seconds : null,
    }));
    throw new Error(failure);
  }
  return { distance_meters: Math.round(distance), duration_seconds: Math.round(seconds) };
}
function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) { const radians = (value: number) => value * Math.PI / 180; const dLat = radians(b.lat - a.lat); const dLng = radians(b.lng - a.lng); const x = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2; return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)); }
async function deliveryZone(client: ReturnType<typeof db>, businessId: string, destination: { lat: number; lng: number }) {
  const zones = await client.from("delivery_zones").select("id,name,center_lat,center_lng,radius_meters,delivery_fee_cents").eq("business_id", businessId).eq("active", true);
  if (zones.error || !zones.data?.length) throw new Error("No active delivery zone is configured for this business.");
  const match = zones.data.find((zone) => distanceMeters(destination, { lat: Number(zone.center_lat), lng: Number(zone.center_lng) }) <= Number(zone.radius_meters));
  if (!match) throw new Error("This address is outside the business delivery zone and needs employee review.");
  return { fee: Number(match.delivery_fee_cents) || 0, name: match.name };
}
async function originFor(client: ReturnType<typeof db>, businessId: string, order: Obj) {
  const current = await client.from("route_stops").select("route_id,stop_number").eq("order_id", order.id).maybeSingle();
  if (current.data) {
    const previous = await client.from("route_stops").select("order_id").eq("route_id", current.data.route_id).eq("status", "delivered").lt("stop_number", current.data.stop_number).order("stop_number", { ascending: false }).limit(1).maybeSingle();
    if (previous.data) {
      const previousOrder = await client.from("delivery_orders").select("delivery_address,delivery_lat,delivery_lng").eq("id", previous.data.order_id).eq("business_id", businessId).single();
      if (previousOrder.data) {
        if ((previousOrder.data.delivery_lat != null && Number.isFinite(Number(previousOrder.data.delivery_lat))) && (previousOrder.data.delivery_lng != null && Number.isFinite(Number(previousOrder.data.delivery_lng)))) return { lat: Number(previousOrder.data.delivery_lat), lng: Number(previousOrder.data.delivery_lng) };
        const previousLocation = await geocode(previousOrder.data.delivery_address); await client.from("delivery_orders").update({ delivery_lat: previousLocation.lat, delivery_lng: previousLocation.lng }).eq("id", previous.data.order_id).eq("business_id", businessId); return previousLocation;
      }
    }
  }
  const business = await client.from("businesses").select("warehouse_address,warehouse_lat,warehouse_lng").eq("id", businessId).single();
  if (business.error) throw business.error;
  if ((business.data.warehouse_lat != null && Number.isFinite(Number(business.data.warehouse_lat))) && (business.data.warehouse_lng != null && Number.isFinite(Number(business.data.warehouse_lng)))) return { lat: Number(business.data.warehouse_lat), lng: Number(business.data.warehouse_lng) };
  return geocode(s(business.data.warehouse_address));
}
async function plannedOriginFor(client: ReturnType<typeof db>, businessId: string, routeId: string, stopNumber: number) {
  const previous = stopNumber > 1 ? await client.from("route_stops").select("order_id").eq("route_id", routeId).lt("stop_number", stopNumber).in("status", ["scheduled", "out_for_delivery", "delivered"]).order("stop_number", { ascending: false }).limit(1).maybeSingle() : { data: null };
  if (previous.data) { const order = await client.from("delivery_orders").select("delivery_address,delivery_lat,delivery_lng").eq("id", previous.data.order_id).eq("business_id", businessId).single(); if (order.data?.delivery_lat != null && order.data?.delivery_lng != null) return { lat: Number(order.data.delivery_lat), lng: Number(order.data.delivery_lng) }; if (order.data?.delivery_address) return geocode(order.data.delivery_address); }
  const business = await client.from("businesses").select("warehouse_address,warehouse_lat,warehouse_lng").eq("id", businessId).single(); if (business.error) throw business.error; if (business.data.warehouse_lat != null && business.data.warehouse_lng != null) return { lat: Number(business.data.warehouse_lat), lng: Number(business.data.warehouse_lng) }; return geocode(s(business.data.warehouse_address));
}
async function plannedEta(client: ReturnType<typeof db>, routeId: string, stopNumber: number, departureAt: string, legSeconds: number) {
  if (!departureAt || !Number.isFinite(new Date(departureAt).getTime())) return null;
  const previous = stopNumber > 1 ? await client.from("route_stops").select("duration_seconds").eq("route_id", routeId).lt("stop_number", stopNumber).in("status", ["scheduled", "out_for_delivery", "delivered"]).order("stop_number") : { data: [] };
  if ("error" in previous && previous.error) throw previous.error;
  let priorTravelSeconds = 0;
  for (const stop of previous.data || []) {
    if (stop.duration_seconds == null || !Number.isFinite(Number(stop.duration_seconds)) || Number(stop.duration_seconds) < 0) {
      throw new Error("An earlier stop is missing a driving estimate. Check that stop before scheduling this delivery.");
    }
    priorTravelSeconds += Number(stop.duration_seconds);
  }
  return new Date(new Date(departureAt).getTime() + (priorTravelSeconds + legSeconds) * 1000).toISOString();
}
function readablePacific(value: string) { const date = new Date(value); return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }).format(date) : ""; }
function trackingLink(token: unknown) { return `${(env("CUSTOMER_SITE_URL") || "https://routewise-delivery-assistant.superdawn5.chatgpt.site").replace(/\/+$/, "")}/#/track?token=${encodeURIComponent(s(token))}`; }
function notificationDraft(order: Obj, kind: string, eta?: string, reason?: string) {
  const name = s(order.customer_name); const ref = s(order.id);
  let subject: string; let body: string;
  if (kind === "approved") { subject = "Your delivery request was approved"; body = `Hi ${name}, your order ${ref} was approved and is ready to be scheduled.`; }
  else if (kind === "declined") { subject = "Update about your delivery request"; body = `Hi ${name}, we’re unable to accept order ${ref} at this time. Reason: ${s(reason) || "The request could not be fulfilled."}`; }
  else if (kind === "cancelled") { subject = "Your delivery order was cancelled"; body = `Hi ${name}, order ${ref} has been cancelled. Reason: ${s(reason) || "The order was cancelled by the delivery team."}`; }
  else if (kind === "rescheduled") { subject = "Your delivery was rescheduled"; body = `Hi ${name}, order ${ref} is now scheduled for ${s(order.delivery_date)}.${eta ? ` Estimated arrival: ${readablePacific(eta)}.` : ""} Reason: ${s(reason) || "The delivery schedule changed."}`; }
  else if (kind === "scheduled") { subject = "Your delivery is scheduled"; body = `Hi ${name}, your delivery is scheduled for ${s(order.delivery_date)}.${eta ? ` Estimated arrival: ${readablePacific(eta)}.` : ""}`; }
  else if (kind === "out_for_delivery") { subject = "Your delivery is on the way"; body = `Hi ${name}, your order is out for delivery.${eta ? ` Estimated arrival: ${readablePacific(eta)}.` : ""}`; }
  else if (kind === "delivered") { subject = "Your delivery is complete"; body = `Hi ${name}, your order was marked delivered${s(order.delivered_at) ? ` at ${readablePacific(s(order.delivered_at))}` : ""}. Thank you.`; }
  else { subject = "We received your delivery request"; body = `Hi ${name}, your delivery request was received and is awaiting employee review.`; }
  const token = s(order.customer_token);
  if (token) body += `\n\nPrivate order tracking: ${trackingLink(token)}`;
  return { subject, body };
}
async function sendResend(notification: Obj, recipient: string) { const apiKey = env("RESEND_API_KEY"); const from = env("RESEND_FROM_EMAIL"); if (!apiKey || !from) throw new Error("Resend is not configured: set RESEND_API_KEY and RESEND_FROM_EMAIL in Supabase Secrets."); const result = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `notification/${s(notification.id)}` }, body: JSON.stringify({ from, to: [recipient], subject: s(notification.subject), text: s(notification.body) }) }); const data = await result.json(); const providerId = s(data?.id); const providerResponse = JSON.stringify({ http_status: result.status, id: providerId, message: s(data?.message) }); if (!result.ok || !providerId) { const error = new Error(s(data?.message) || "Resend rejected the message."); (error as Error & { providerResponse?: string }).providerResponse = providerResponse; throw error; } return { id: providerId, response: providerResponse }; }
async function recordStatusHistory(client: ReturnType<typeof db>, businessId: string, order: Obj, toStatus: string, employeeId: string, reason = "") { await client.from("order_status_history").insert({ business_id: businessId, order_id: order.id, from_status: s(order.status), to_status: toStatus, reason: redactLesson(reason), changed_by: employeeId }); }
async function draftNotification(client: ReturnType<typeof db>, businessId: string, order: Obj, kind: string, reason = "", eta?: string) {
  const draft = notificationDraft(order, kind, eta, reason);
  const note = await client.from("delivery_notifications").upsert({
    business_id: businessId, order_id: order.id, kind, subject: draft.subject, body: draft.body,
    status: "approved", failure_message: "", attempt_count: 0,
  }, { onConflict: "order_id,kind" }).select("*").single();
  if (note.error) {
    console.error("RouteWise notification record failed", note.error.code);
    return { notification_id: null, email_failed: true, email_message: "Order status saved. The notification could not be recorded." };
  }
  const delivery = await deliverNotification(client, businessId, note.data as Obj, s(order.customer_email))
    .catch(() => ({ status: "failed", message: "The notification could not be sent. Check Notifications before retrying." }));
  return { notification_id: note.data.id, email_failed: delivery.status === "failed", email_message: delivery.message };
}

type DeliveryResult = { status: string; duplicate?: boolean; provider_id?: string; provider_response?: string; message?: string };
async function deliverNotification(client: ReturnType<typeof db>, businessId: string, notification: Obj, recipient: string): Promise<DeliveryResult> { if (s(notification.status) === "sent") return { status: "sent", duplicate: true, provider_id: s(notification.provider_id) }; if (!["approved", "queued", "failed"].includes(s(notification.status))) throw new Error("Employee approval is required before sending."); const attempts = Number(notification.attempt_count || 0) + 1; const queued = await client.from("delivery_notifications").update({ status: "queued", attempt_count: attempts, failure_message: "" }).eq("id", notification.id).eq("business_id", businessId).in("status", ["approved", "queued", "failed"]).select("id").maybeSingle(); if (queued.error || !queued.data) throw new Error("Notification could not be queued for delivery."); try { const provider = await sendResend(notification, recipient); const saved = await client.from("delivery_notifications").update({ status: "sent", provider_id: provider.id, provider_response: provider.response, sent_at: new Date().toISOString(), failure_message: "" }).eq("id", notification.id).eq("business_id", businessId).eq("status", "queued").select("id").maybeSingle(); if (saved.error || !saved.data) throw new Error("The provider accepted the email, but the delivery record could not be updated."); return { status: "sent", provider_id: provider.id, provider_response: provider.response }; } catch (error) { const failure = error instanceof Error ? error.message : "Notification provider failed."; const providerResponse = s((error as Error & { providerResponse?: string }).providerResponse) || JSON.stringify({ error: failure }); await client.from("delivery_notifications").update({ status: "failed", failure_message: failure, provider_response: providerResponse }).eq("id", notification.id).eq("business_id", businessId).in("status", ["queued", "failed"]); return { status: "failed", message: failure, provider_response: providerResponse }; } }
async function orderFor(client: ReturnType<typeof db>, businessId: string, orderId: string) { const result = await client.from("delivery_orders").select("*").eq("id", orderId).eq("business_id", businessId).single(); if (result.error) throw new Error("The order is not available in this business."); return result.data as Obj; }
async function publicOrder(client: ReturnType<typeof db>, token: string) { if (!token || token.length < 20) throw new Error("A valid order tracker token is required."); const order = await client.from("delivery_orders").select("id,customer_name,customer_token,status,delivery_date,total_cents,placement_instructions,created_at,delivered_at,route_id").eq("customer_token", token).single(); if (order.error) throw new Error("Order tracker token not found."); const [proof, stop] = await Promise.all([client.from("delivery_proofs").select("storage_path").eq("order_id", order.data.id).eq("customer_visible", true).maybeSingle(), client.from("route_stops").select("eta_at,actual_arrival_at,distance_meters,duration_seconds").eq("order_id", order.data.id).maybeSingle()]); let proof_url = ""; if (proof.data) { const signed = await client.storage.from("delivery-proofs").createSignedUrl(proof.data.storage_path, 3600); proof_url = signed.data?.signedUrl || ""; } return { ...order.data, ...(stop.data || {}), proof_url }; }
function redactLesson(value: string) { return value.replace(/(?:access|lock|gate|entry|combination|code)\s*[:#-]?\s*[A-Za-z0-9-]{2,}/gi, "[redacted access detail]").slice(0, 280); }

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method === "GET") return response({ ok: true, ready: Boolean(env("SUPABASE_URL") && (secretKey() || env("SUPABASE_SERVICE_ROLE_KEY"))), message: "Delivery assistant is available.", statuses: STATUSES, models: MODELS });
  let requestDryRun = false;
  const started = Date.now();
  try {
    if (Number(request.headers.get("content-length")) > 8_000_000) return response({ ok: false, message: "Request is too large." }, 413);
    const raw = await request.text();
    if (raw.length > 8_000_000) return response({ ok: false, message: "Request is too large." }, 413);
    const body = JSON.parse(raw) as Obj;
    const client = db();
    const action = s(body.action);
    requestDryRun = body.dry_run === true;
    if (["", "ask", "report", "order_lookup"].includes(action)) {
      if (raw.length > 24_000) return response({ ok: false, message: "Customer request is too large." }, 413);
      const browsing = action === "order_lookup";
      if (!await publicBudget(client, browsing ? "tracker" : "customer", 60, browsing ? 120 : 30)) {
        return response({ ok: false, message: "Too many requests. Please try again in a minute." }, 429);
      }
      if (!browsing && !await publicBudget(client, "customer-hourly", 3600, 150)) {
        return response({ ok: false, message: "The hourly request limit was reached. Try again later." }, 429);
      }
    }
    if (action === "order_lookup") {
      try { return response({ ok: true, order: await publicOrder(client, s(body.customer_token)) }); }
      catch (error) {
        if (error instanceof Error && error.message === "Order tracker token not found.") return response({ ok: false, message: error.message }, 404);
        if (error instanceof Error && error.message === "A valid order tracker token is required.") return response({ ok: false, message: error.message }, 400);
        throw error;
      }
    }
    if (action === "report") { if (requestDryRun) return response({ ok: true, message: "Test mode did not record the report.", reasons: ["dry_run prevents writes."], dry_run: true, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } }); const business = await businessFor(client); const inquiryId = s(body.inquiry_id); if (inquiryId) { const inquiry = await client.from("customer_inquiries").select("id").eq("id", inquiryId).eq("business_id", business.id).maybeSingle(); if (!inquiry.data) throw new Error("The inquiry is not available for this business."); } const report = await client.from("problem_reports").insert({ business_id: business.id, inquiry_id: inquiryId || null, reporter_email: emailOf(body.reporter_email), note: s(body.note) }); if (report.error) throw report.error; return response({ ok: true, message: "Report recorded for employee review.", dry_run: false, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } }); }
    if (action === "catalog") { const business = await businessFor(client); const runtime = await runtimeFor(client, business.id, ""); return response({ ok: true, business: { id: business.id, name: s(business.name), slug: s(business.slug) }, catalog: runtime.catalog.filter((product) => product.available) }); }
    const employeeActions = ["review_queue", "order_history", "toggle_pause", "access_details", "order_details", "approve_order", "edit_order", "decline_order", "cancel_order", "schedule_order", "reschedule_order", "start_delivery", "upload_proof", "mark_delivered", "report_delivery_issue", "approve_notification", "reject_notification", "send_notification", "approve", "reject"];
    if (employeeActions.includes(action)) {
      const employee = await reviewerFor(client, request, s(body.business_id) || undefined); if (!employee) return response({ ok: false, message: "A signed-in employee reviewer for this business is required.", dry_run: requestDryRun, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } }, 401);
      const businessId = employee.business.id;
      if (requestDryRun && !["review_queue", "access_details"].includes(action)) return response({ ok: true, message: "Test mode did not apply the employee action.", reasons: ["dry_run prevents approvals, edits, route changes, uploads, status changes, and sends."], dry_run: true, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } });
      if (action === "review_queue") { const [inquiries, orders, routes, notifications, setting, history] = await Promise.all([client.from("customer_inquiries").select("*").eq("business_id", businessId).in("status", ["held", "drafted", "approved"]).order("created_at", { ascending: false }), client.from("delivery_orders").select("*").eq("business_id", businessId).order("created_at", { ascending: false }), client.from("delivery_routes").select("*").eq("business_id", businessId).order("route_date"), client.from("delivery_notifications").select("*").eq("business_id", businessId).in("status", ["drafted", "approved", "queued", "sent", "failed", "rejected"]).order("created_at", { ascending: false }), client.from("agent_settings").select("value").eq("business_id", businessId).eq("key", "paused").maybeSingle(), client.from("order_status_history").select("*").eq("business_id", businessId).order("created_at", { ascending: false }).limit(500)]); const routeIds = (routes.data || []).map((route) => s(route.id)); const stops = routeIds.length ? await client.from("route_stops").select("*").in("route_id", routeIds).order("stop_number") : { data: [], error: null }; if (stops.error) throw stops.error; const orderById = new Map<string, Obj>((orders.data || []).map((order) => [s(order.id), order] as [string, Obj])); const stopByOrder = new Map<string, Obj>((stops.data || []).map((stop) => [s(stop.order_id), stop] as [string, Obj])); const enrichedOrders = (orders.data || []).map((order) => ({ ...order, ...(stopByOrder.has(s(order.id)) ? { eta_at: stopByOrder.get(s(order.id))?.eta_at, actual_arrival_at: stopByOrder.get(s(order.id))?.actual_arrival_at } : {}) })); const enrichedRoutes = (routes.data || []).map((route) => ({ ...route, stops: (stops.data || []).filter((stop) => s(stop.route_id) === s(route.id)).map((stop) => ({ ...stop, order: orderById.get(s(stop.order_id)) || null })).filter((stop) => stop.order) })); return response({ ok: true, paused: bool(setting.data?.value), inquiries: inquiries.data || [], orders: enrichedOrders, routes: enrichedRoutes, notifications: notifications.data || [], history: history.data || [] }); }
      if (action === "order_history") { const query = s(body.query).toLowerCase(); const status = s(body.status); const result = await client.from("delivery_orders").select("*").eq("business_id", businessId).order("created_at", { ascending: false }); if (result.error) throw result.error; const orders = (result.data || []).filter((order) => (!status || s(order.status) === status) && (!query || `${s(order.id)} ${s(order.customer_name)} ${s(order.customer_email)}`.toLowerCase().includes(query))); const ids = orders.map((order) => order.id); const history = ids.length ? await client.from("order_status_history").select("*").eq("business_id", businessId).in("order_id", ids).order("created_at", { ascending: false }) : { data: [] }; return response({ ok: true, orders, history: history.data || [] }); }
      if (action === "order_details") { const order = await orderFor(client, businessId, s(body.order_id)); const history = await client.from("order_status_history").select("*").eq("business_id", businessId).eq("order_id", order.id).order("created_at", { ascending: false }); const proof = await client.from("delivery_proofs").select("storage_path,mime_type,note,customer_visible,created_at").eq("order_id", order.id).maybeSingle(); if (proof.error) throw proof.error;
        const signed = proof.data ? await client.storage.from("delivery-proofs").createSignedUrl(proof.data.storage_path, 300) : null;
        if (signed?.error) throw signed.error;
        return response({ ok: true, order, history: history.data || [], proof_url: signed?.data?.signedUrl || "" }); }
      if (action === "toggle_pause" && employee.role !== "owner") return response({ ok: false, message: "Only the business owner can change the assistant pause setting." }, 403);
      if (action === "toggle_pause") { const current = await client.from("agent_settings").select("value").eq("business_id", businessId).eq("key", "paused").maybeSingle(); const next = !bool(current.data?.value); const saved = await client.from("agent_settings").upsert({ business_id: businessId, key: "paused", label: "Stop the assistant before it calls AI or changes records", kind: "switch", value: next, reason: s(body.reason), changed_by: employee.user.id, updated_at: new Date().toISOString() }, { onConflict: "business_id,key" }); if (saved.error) throw saved.error; return response({ ok: true, message: next ? "Assistant paused." : "Assistant active." }); }
      if (action === "access_details") { const order = await orderFor(client, businessId, s(body.order_id)); const secret = await client.from("delivery_access_secrets").select("access_code,instructions,expires_at,used_at").eq("order_id", order.id).maybeSingle(); const expired = Boolean(secret.data?.expires_at && new Date(secret.data.expires_at).getTime() <= Date.now()); return response({ ok: true, access_code: expired ? "" : secret.data?.access_code || "", instructions: secret.data?.instructions || order.access_note || "", expires_at: secret.data?.expires_at || null, used_at: secret.data?.used_at || null, expired }); }
      if (action === "approve_order") { const order = await orderFor(client, businessId, s(body.order_id)); if (!["held", "pending"].includes(s(order.status))) throw new Error("Order was not in an approvable state."); const catalog = ((await client.from("catalog_products").select("sku,name,price_cents,available").eq("business_id", businessId).eq("active", true)).data || []) as Product[]; const items = safeItems(order.order_items); if (!s(order.delivery_address) || !items.length) throw new Error("The order needs an address and approved items before approval."); if (unavailableItems(items, catalog).length) throw new Error("The order contains an item that is no longer available."); const placement = safeItems(order.placement_instructions).map((item) => ({ ...item, reviewed: true })); const now = new Date().toISOString(); const updated = await client.from("delivery_orders").update({ status: "approved", approved_by: employee.user.id, approved_at: now, placement_instructions: placement, instructions_reviewed_by: employee.user.id, instructions_reviewed_at: now, status_changed_by: employee.user.id, status_changed_at: now }).eq("id", order.id).eq("business_id", businessId).in("status", ["held", "pending"]).select("id,status").single(); if (updated.error) throw new Error("Order approval could not be recorded."); await recordStatusHistory(client, businessId, order, "approved", employee.user.id, "Approved after employee review."); if (order.inquiry_id) await client.from("customer_inquiries").update({ status: "approved", approved_by: employee.user.id, approved_at: now }).eq("id", order.inquiry_id).eq("business_id", businessId); const notification = await draftNotification(client, businessId, { ...order, status: "approved" }, "approved"); return response({ ok: true, order: updated.data, ...notification }); }
      if (action === "edit_order") { const order = await orderFor(client, businessId, s(body.order_id)); if (!["held", "pending", "approved"].includes(s(order.status))) throw new Error("Only a pending order can be edited."); const catalog = ((await client.from("catalog_products").select("sku,name,price_cents,available").eq("business_id", businessId).eq("active", true)).data || []) as Product[]; const items = parseItems(body.order_items, catalog); if (!items.length) throw new Error("Edited order must contain approved catalog items."); if (unavailableItems(items, catalog).length) throw new Error("Edited order contains an unavailable item."); const editedPlacement = extractPlacement(redactAccessDetails(s(body.delivery_instructions)), items); const updated = await client.from("delivery_orders").update({ delivery_address: s(body.delivery_address) || order.delivery_address, order_items: items, placement_instructions: editedPlacement, access_note: redactAccessDetails(s(body.delivery_instructions)), ...totals(items), status: "held", approved_by: null, approved_at: null, instructions_reviewed_by: null, instructions_reviewed_at: null }).eq("id", order.id).eq("business_id", businessId).select("id,status").single(); if (updated.error) throw updated.error; return response({ ok: true, order: updated.data, message: "Order edited and returned to employee review." }); }
      if (action === "decline_order") { const order = await orderFor(client, businessId, s(body.order_id)); const reason = redactLesson(s(body.reason)); if (!reason) throw new Error("A decline reason is required."); if (!["held", "pending"].includes(s(order.status))) throw new Error("Only pending orders can be declined."); const now = new Date().toISOString(); const updated = await client.from("delivery_orders").update({ status: "declined", decline_reason: reason, status_changed_by: employee.user.id, status_changed_at: now }).eq("id", order.id).eq("business_id", businessId).in("status", ["held", "pending"]).select("id,status").single(); if (updated.error) throw updated.error; await recordStatusHistory(client, businessId, order, "declined", employee.user.id, reason); if (order.inquiry_id) await client.from("customer_inquiries").update({ status: "rejected", rejection_reason: reason, approved_by: employee.user.id, approved_at: now }).eq("id", order.inquiry_id).eq("business_id", businessId); const notification = await draftNotification(client, businessId, { ...order, status: "declined" }, "declined", reason); return response({ ok: true, order: updated.data, ...notification, message: "Order declined." }); }
      if (action === "cancel_order") { const order = await orderFor(client, businessId, s(body.order_id)); const reason = redactLesson(s(body.reason)); if (!reason) throw new Error("A cancellation reason is required."); if (!["approved", "scheduled"].includes(s(order.status))) throw new Error("Only approved or scheduled orders can be cancelled."); const now = new Date().toISOString(); const updated = await client.from("delivery_orders").update({ status: "cancelled", cancellation_reason: reason, status_changed_by: employee.user.id, status_changed_at: now }).eq("id", order.id).eq("business_id", businessId).in("status", ["approved", "scheduled"]).select("id,status").single(); if (updated.error) throw updated.error; if (order.route_id) await client.from("route_stops").update({ status: "skipped" }).eq("order_id", order.id).eq("route_id", order.route_id).in("status", ["scheduled"]); await recordStatusHistory(client, businessId, order, "cancelled", employee.user.id, reason); const notification = await draftNotification(client, businessId, { ...order, status: "cancelled" }, "cancelled", reason); return response({ ok: true, order: updated.data, ...notification, message: "Order cancelled." }); }
      if (action === "reschedule_order") { const order = await orderFor(client, businessId, s(body.order_id)); if (s(order.status) !== "scheduled") throw new Error("Only scheduled orders can be rescheduled."); const reason = redactLesson(s(body.reason)); const date = s(body.delivery_date); if (!reason) throw new Error("A rescheduling reason is required."); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Use an ISO delivery date."); const destination = (order.delivery_lat != null && Number.isFinite(Number(order.delivery_lat))) && (order.delivery_lng != null && Number.isFinite(Number(order.delivery_lng))) ? { lat: Number(order.delivery_lat), lng: Number(order.delivery_lng) } : await geocode(order.delivery_address); const zone = await deliveryZone(client, businessId, destination); const previousRoute = order.route_id; let routeId = s(body.route_id); if (routeId) { const selected = await client.from("delivery_routes").select("id,route_date,planned_departure_at,status").eq("id", routeId).eq("business_id", businessId).single(); if (selected.error || s(selected.data.route_date) !== date || ["completed", "cancelled"].includes(s(selected.data.status))) throw new Error("The selected route does not belong to this business or date."); } else { const created = await client.from("delivery_routes").insert({ business_id: businessId, route_date: date, assigned_to: employee.user.id, planned_departure_at: s(body.planned_departure_at) || null }).select("id").single(); if (created.error) throw created.error; routeId = created.data.id; } const latest = await client.from("route_stops").select("stop_number").eq("route_id", routeId).order("stop_number", { ascending: false }).limit(1).maybeSingle(); const stopNumber = Number(latest.data?.stop_number || 0) + 1; const origin = await plannedOriginFor(client, businessId, routeId, stopNumber); const result = await route(origin, destination); const routeMeta = await client.from("delivery_routes").select("planned_departure_at").eq("id", routeId).eq("business_id", businessId).single(); if (routeMeta.error) throw routeMeta.error; const departureAt = s(routeMeta.data.planned_departure_at) || s(body.planned_departure_at); const eta = await plannedEta(client, routeId, stopNumber, departureAt, result.duration_seconds); const updated = await client.from("delivery_orders").update({ route_id: routeId, delivery_date: date, delivery_lat: destination.lat, delivery_lng: destination.lng, ...totals(safeItems(order.order_items), zone.fee), reschedule_reason: reason, status_changed_by: employee.user.id, status_changed_at: new Date().toISOString() }).eq("id", order.id).eq("business_id", businessId).eq("status", "scheduled").select("id,status,route_id,delivery_date").single(); if (updated.error) throw updated.error; const stop = await client.from("route_stops").upsert({ route_id: routeId, order_id: order.id, stop_number: stopNumber, status: "scheduled", distance_meters: result.distance_meters, duration_seconds: result.duration_seconds, eta_at: eta }, { onConflict: "order_id" }); if (stop.error) throw stop.error; await recordStatusHistory(client, businessId, order, "scheduled", employee.user.id, `Rescheduled from ${s(order.delivery_date)} to ${date}. ${reason}`); const notification = await draftNotification(client, businessId, { ...order, status: "scheduled", delivery_date: date }, "rescheduled", reason, eta || undefined); return response({ ok: true, order: updated.data, route_id: routeId, eta_at: eta, distance_meters: result.distance_meters, duration_seconds: result.duration_seconds, ...notification, message: "Delivery rescheduled with a new route estimate." }); }
      if (action === "report_delivery_issue") { const order = await orderFor(client, businessId, s(body.order_id)); if (s(order.status) !== "out_for_delivery") throw new Error("Delivery issues can only be reported for active deliveries."); const note = redactLesson(s(body.reason)); if (!note) throw new Error("A delivery issue note is required."); const report = await client.from("problem_reports").insert({ business_id: businessId, order_id: order.id, reporter_email: emailOf(employee.user.email), note }); if (report.error) throw report.error; return response({ ok: true, message: "Delivery issue recorded for employee review." }); }
      if (action === "schedule_order") { const order = await orderFor(client, businessId, s(body.order_id)); if (s(order.status) !== "approved" || !order.instructions_reviewed_at) throw new Error("Approve and review placement instructions before scheduling."); const date = s(body.delivery_date); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return response({ ok: false, message: "Use an ISO delivery date.", dry_run: false, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } }, 400); const destination = (order.delivery_lat != null && Number.isFinite(Number(order.delivery_lat))) && (order.delivery_lng != null && Number.isFinite(Number(order.delivery_lng))) ? { lat: Number(order.delivery_lat), lng: Number(order.delivery_lng) } : await geocode(order.delivery_address); const zone = await deliveryZone(client, businessId, destination); const money = totals(safeItems(order.order_items), zone.fee); let routeId = s(body.route_id); if (routeId) { const route = await client.from("delivery_routes").select("id,route_date,planned_departure_at,status").eq("id", routeId).eq("business_id", businessId).single(); if (route.error || s(route.data.route_date) !== date || ["completed", "cancelled"].includes(s(route.data.status))) throw new Error("The selected route does not belong to this business or date."); } else { const route = await client.from("delivery_routes").insert({ business_id: businessId, route_date: date, assigned_to: employee.user.id, planned_departure_at: s(body.planned_departure_at) || null }).select("id").single(); if (route.error) throw route.error; routeId = route.data.id; } const latest = await client.from("route_stops").select("stop_number").eq("route_id", routeId).order("stop_number", { ascending: false }).limit(1).maybeSingle(); const stopNumber = Number(latest.data?.stop_number || 0) + 1; const origin = await plannedOriginFor(client, businessId, routeId, stopNumber); const routeEstimate = await route(origin, destination); const routeMeta = await client.from("delivery_routes").select("planned_departure_at").eq("id", routeId).eq("business_id", businessId).single(); if (routeMeta.error) throw routeMeta.error; const departureAt = s(routeMeta.data.planned_departure_at) || s(body.planned_departure_at); const eta = await plannedEta(client, routeId, stopNumber, departureAt, routeEstimate.duration_seconds); const now = new Date().toISOString(); const updated = await client.from("delivery_orders").update({ delivery_lat: destination.lat, delivery_lng: destination.lng, delivery_date: date, route_id: routeId, ...money, status: "scheduled", status_changed_by: employee.user.id, status_changed_at: now }).eq("id", order.id).eq("business_id", businessId).eq("status", "approved").select("id,status").single(); if (updated.error) throw updated.error; const stop = await client.from("route_stops").upsert({ route_id: routeId, order_id: order.id, stop_number: stopNumber, status: "scheduled", distance_meters: routeEstimate.distance_meters, duration_seconds: routeEstimate.duration_seconds, eta_at: eta }, { onConflict: "order_id" }); if (stop.error) throw stop.error; await recordStatusHistory(client, businessId, order, "scheduled", employee.user.id, "Delivery scheduled after approval."); const notification = await draftNotification(client, businessId, { ...order, delivery_date: date, status: "scheduled" }, "scheduled", "", eta || undefined); return response({ ok: true, route_id: routeId, ...notification, delivery_zone: zone.name, eta_at: eta, distance_meters: routeEstimate.distance_meters, duration_seconds: routeEstimate.duration_seconds }); }
      if (action === "start_delivery") { const order = await orderFor(client, businessId, s(body.order_id)); if (s(order.status) !== "scheduled") throw new Error("Schedule the order before starting delivery."); const destination = (order.delivery_lat != null && Number.isFinite(Number(order.delivery_lat))) && (order.delivery_lng != null && Number.isFinite(Number(order.delivery_lng))) ? { lat: Number(order.delivery_lat), lng: Number(order.delivery_lng) } : await geocode(order.delivery_address); const origin = await originFor(client, businessId, order); const result = await route(origin, destination); const eta = new Date(Date.now() + result.duration_seconds * 1000).toISOString(); const update = await client.from("delivery_orders").update({ status: "out_for_delivery", delivery_lat: destination.lat, delivery_lng: destination.lng, status_changed_by: employee.user.id, status_changed_at: new Date().toISOString() }).eq("id", order.id).eq("business_id", businessId).eq("status", "scheduled"); if (update.error) throw update.error; await client.from("route_stops").update({ status: "out_for_delivery", distance_meters: result.distance_meters, duration_seconds: result.duration_seconds, eta_at: eta }).eq("order_id", order.id).eq("route_id", order.route_id); await client.from("delivery_routes").update({ status: "in_progress", started_at: new Date().toISOString() }).eq("id", order.route_id).eq("business_id", businessId); await recordStatusHistory(client, businessId, order, "out_for_delivery", employee.user.id, "Employee started delivery."); const notification = await draftNotification(client, businessId, { ...order, status: "out_for_delivery" }, "out_for_delivery", "", eta); return response({ ok: true, distance_meters: result.distance_meters, duration_seconds: result.duration_seconds, eta_at: eta, ...notification }); }
      if (action === "upload_proof") { const order = await orderFor(client, businessId, s(body.order_id)); if (s(order.status) !== "out_for_delivery") throw new Error("A proof photo can be uploaded only for an out-for-delivery order."); const mime = s(body.mime_type); const encoded = s(body.data_base64).replace(/^data:[^,]+,/, ""); if (!/^image\/(jpeg|png)$/.test(mime) || !encoded) throw new Error("Only JPEG or PNG proof photos are accepted."); const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)); if (bytes.byteLength > MAX_PROOF_BYTES) throw new Error("Proof photos must be 5 MB or smaller."); const existing = await client.from("delivery_proofs").select("id").eq("order_id", order.id).maybeSingle(); if (existing.data) throw new Error("A proof photo already exists for this order."); const path = `${businessId}/${order.id}/${crypto.randomUUID()}.${mime === "image/png" ? "png" : "jpg"}`; const upload = await client.storage.from("delivery-proofs").upload(path, bytes, { contentType: mime, upsert: false }); if (upload.error) throw upload.error; const proof = await client.from("delivery_proofs").insert({ order_id: order.id, storage_path: path, mime_type: mime, note: s(body.note), uploaded_by: employee.user.id, customer_visible: false }).select("id").single(); if (proof.error) throw proof.error; return response({ ok: true, proof_id: proof.data.id }); }
      if (action === "mark_delivered") { const order = await orderFor(client, businessId, s(body.order_id)); if (s(order.status) !== "out_for_delivery") throw new Error("Only an out-for-delivery order can be marked delivered."); const proof = await client.from("delivery_proofs").select("id").eq("order_id", order.id).maybeSingle(); if (!proof.data) throw new Error("Upload a delivery proof photo before marking this order delivered."); const now = new Date().toISOString(); const updated = await client.from("delivery_orders").update({ status: "delivered", delivered_at: now, status_changed_by: employee.user.id, status_changed_at: now }).eq("id", order.id).eq("business_id", businessId).eq("status", "out_for_delivery"); if (updated.error) throw updated.error; await client.from("route_stops").update({ status: "delivered", actual_arrival_at: now }).eq("order_id", order.id).eq("route_id", order.route_id); const openStops = await client.from("route_stops").select("id").eq("route_id", order.route_id).in("status", ["scheduled", "out_for_delivery"]); if (openStops.error) throw openStops.error; await client.from("delivery_routes").update({ status: openStops.data?.length ? "in_progress" : "completed", completed_at: openStops.data?.length ? null : now }).eq("id", order.route_id).eq("business_id", businessId); await client.from("delivery_proofs").update({ customer_visible: true }).eq("order_id", order.id); await recordStatusHistory(client, businessId, order, "delivered", employee.user.id, "Delivery completed with proof."); const notification = await draftNotification(client, businessId, { ...order, delivered_at: now }, "delivered"); return response({ ok: true, ...notification }); }
      if (action === "approve_notification") { const id = s(body.notification_id); const notification = await client.from("delivery_notifications").select("*").eq("id", id).eq("business_id", businessId).single(); if (notification.error) throw new Error("Notification not found in this business."); const subject = s(body.subject) || notification.data.subject; const message = s(body.body) || notification.data.body; if (/access|lock|gate|entry|combination|code/i.test(`${subject} ${message}`)) throw new Error("Notification text cannot include access details."); const saved = await client.from("delivery_notifications").update({ status: "approved", subject, body: message, approved_by: employee.user.id, approved_at: new Date().toISOString(), failure_message: "" }).eq("id", id).eq("business_id", businessId).in("status", ["drafted", "approved", "failed"]).select("*").single(); if (saved.error) throw saved.error; const delivered = await deliverNotification(client, businessId, saved.data as Obj, s(notification.data.recipient || "") || s((await orderFor(client, businessId, s(notification.data.order_id))).customer_email)); return response({ ok: delivered.status === "sent", email_status: delivered.status, email_failed: delivered.status === "failed", provider_id: s(delivered.provider_id), message: delivered.status === "sent" ? "Email approved and sent through Resend." : `Email approval was saved, but sending failed: ${s(delivered.message)}. Retry from Notifications.`, notification_id: id }); }
      if (action === "reject_notification") { const id = s(body.notification_id); const saved = await client.from("delivery_notifications").update({ status: "rejected", rejection_reason: redactLesson(s(body.reason) || "Reviewer rejected the draft."), rejected_by: employee.user.id, rejected_at: new Date().toISOString() }).eq("id", id).eq("business_id", businessId).in("status", ["drafted", "approved", "failed"]).select("id").single(); if (saved.error) throw saved.error; return response({ ok: true, message: "Notification draft rejected and retained in history.", notification_id: id }); }
      if (action === "send_notification") { const notification = await client.from("delivery_notifications").select("*").eq("id", s(body.notification_id)).eq("business_id", businessId).single(); if (notification.error) throw new Error("Notification not found in this business."); if (notification.data.status === "sent") return response({ ok: true, duplicate: true, message: "This notification was already sent." }); const order = await orderFor(client, businessId, notification.data.order_id); const delivered = await deliverNotification(client, businessId, notification.data as Obj, order.customer_email); return response({ ok: delivered.status === "sent", email_status: delivered.status, email_failed: delivered.status === "failed", provider_id: s(delivered.provider_id), message: delivered.status === "sent" ? "Email sent through Resend." : `Email retry failed: ${s(delivered.message)}.`, notification_id: notification.data.id }); }
      if (action === "approve" || action === "reject") { const id = s(body.inquiry_id); const inquiry = await client.from("customer_inquiries").select("*").eq("id", id).eq("business_id", businessId).single(); if (inquiry.error) throw new Error("Inquiry not found in this business."); if (action === "approve") { const saved = await client.from("customer_inquiries").update({ status: "approved", approved_by: employee.user.id, approved_at: new Date().toISOString(), response_draft: s(body.response_draft) || inquiry.data.response_draft }).eq("id", id).eq("business_id", businessId).in("status", ["held", "drafted", "approved"]).select("id,status").single(); if (saved.error) throw saved.error; return response({ ok: true, inquiry: saved.data }); } if (!["held", "drafted"].includes(s(inquiry.data.status))) throw new Error("This inquiry has already been finalized."); const reason = redactLesson(s(body.reason) || "Reviewer rejected this request."); const corrected = redactAccessDetails(s(body.response_draft) || inquiry.data.response_draft); const lesson = redactLesson(s(body.lesson) || reason); const now = new Date().toISOString(); const rejected = await client.from("customer_inquiries").update({ status: "rejected", rejection_reason: reason, response_draft: corrected, approved_by: employee.user.id, approved_at: now }).eq("id", id).eq("business_id", businessId).in("status", ["held", "drafted"]).select("id,status").single(); if (rejected.error) throw rejected.error; const order = await client.from("delivery_orders").select("id,status").eq("inquiry_id", id).eq("business_id", businessId).maybeSingle(); if (order.data) { await client.from("delivery_orders").update({ status: "cancelled", cancellation_reason: reason, status_changed_by: employee.user.id, status_changed_at: now }).eq("id", order.data.id).eq("business_id", businessId).in("status", ["held", "pending"]); await recordStatusHistory(client, businessId, order.data as Obj, "cancelled", employee.user.id, reason); } await client.from("customer_lessons").insert({ business_id: businessId, learned_from: id, outcome: "rejected", topic: s(inquiry.data.question).slice(0, 80), lesson, expires_at: new Date(Date.now() + 90 * 86400000).toISOString() }); return response({ ok: true, message: "Inquiry rejected and the reviewer lesson was recorded." }); }
    }
    if (action && action !== "ask") return response({ ok: false, message: "Unknown action." }, 400);
    const question = s(body.question) || s(body.delivery_instructions);
    if (!question) return response({ ok: false, message: "Enter a question or describe the order." }, 400);
    if (body.order_request === true && !requestDryRun && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailOf(body.customer_email))) {
      return response({ ok: false, message: "Enter a valid email address for the order." }, 400);
    }
    const dryRun = body.dry_run === true; const requestedModel = s(body.model); if (requestedModel && (!dryRun || !MODELS.includes(requestedModel))) return response({ ok: false, message: "A model may be named only in test mode and only from the approved comparison list.", dry_run: dryRun, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } }, 400);
    const business = await businessFor(client);
    const memoryKey = s(body.memory_key);
    const memoryIdentity = body.order_request !== true && /^[0-9a-f]{64}$/.test(memoryKey)
      ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(memoryKey)))].map((byte) => byte.toString(16).padStart(2, "0")).join("") + "@memory.invalid"
      : "";
    const runtime = await runtimeFor(client, business.id, memoryIdentity); if (paused(runtime)) return response({ ok: true, status: "paused", response_draft: "The assistant is paused. An employee must review this request.", reasons: ["The employee pause switch is on."], looked_at: ["Tenant pause setting"], dry_run: dryRun, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } });
    const model = requestedModel || MODELS[0]; const safeQuestion = redactAccessDetails(s(body.access_code) ? question.replaceAll(s(body.access_code), "[redacted access detail]") : question).slice(0, 1500); const providedItems = parseItems(body.order_items, runtime.catalog); const items = providedItems.length ? providedItems : extractItems(safeQuestion, runtime.catalog); const unavailableNames = requestedInactiveProducts(safeQuestion, runtime.inactiveCatalog); const placement = extractPlacement(redactAccessDetails(s(body.access_code) ? s(body.delivery_instructions).replaceAll(s(body.access_code), "[redacted access detail]") : s(body.delivery_instructions)) || safeQuestion, items); const aiResult = await aiDraft(safeQuestion, body.order_request === true, runtime.catalog, runtime.memory, runtime.lessons, model); const decision = decide(safeQuestion, body.order_request === true, s(body.delivery_address), runtime.catalog, runtime.lessons, aiResult.answer, items, placement, unavailableNames); const safeBody = { ...body, question: safeQuestion }; const usage = { model, input_tokens: aiResult.input_tokens, output_tokens: aiResult.output_tokens, ai_status: aiResult.ai_status, skill_loaded: aiResult.skill_loaded }; const saved = await saveCustomerRequest(client, safeBody, runtime, decision, items, dryRun, Date.now() - started, usage, memoryIdentity);
    return response({ ok: true, ...decision, items, dry_run: dryRun, ms: Date.now() - started, usage, inquiry_id: field(saved, "id") || null, order_id: field(saved, "order_id") || null, customer_token: field(saved, "customer_token") || null, receipt_email_status: field(saved, "receipt_email_status") || null, receipt_provider_id: field(saved, "receipt_provider_id") || null, receipt_email_failed: field(saved, "receipt_email_failed") || false, receipt_email_message: field(saved, "receipt_email_message") || null, duplicate: field(saved, "duplicate") || false });
  } catch (error) {
    if (s(field(error, "code"))) console.error("RouteWise database request failed", s(field(error, "code")));
    return response({ ok: false, message: error instanceof Error ? error.message : "The assistant could not complete the request.", dry_run: requestDryRun, ms: Date.now() - started, usage: { model: "none", input_tokens: 0, output_tokens: 0 } }, 500);
  }
});
