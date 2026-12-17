(function () {
  const config = window.CUSTOMER_AGENT_CONFIG || {};
  const base = String(config.supabaseUrl || "").replace(/\/+$/, "");
  const publishableKey = String(config.publishableKey || "");
  const fnUrl = base + "/functions/v1/agent";
  const client = window.supabase && base && !publishableKey.startsWith("REPLACE_")
    ? window.supabase.createClient(base, publishableKey)
    : null;
  const fallbackCatalog = [
    { sku: "ALF-20", name: "Alfalfa Hay Bale", description: "Compressed alfalfa hay for livestock.", price_cents: 2000, unit_label: "bale", available: true, image_url: "assets/products/alfalfa-hay.webp" },
    { sku: "FEED-50", name: "All-Purpose Feed", description: "Everyday feed for dependable barn supply.", price_cents: 2400, unit_label: "50 lb bag", available: true, image_url: "assets/products/all-purpose-feed.webp" },
    { sku: "BED-20", name: "Pine Bedding", description: "Clean, absorbent bedding for stalls.", price_cents: 1800, unit_label: "bag", available: true, image_url: "assets/products/pine-bedding.webp" }
  ];
  let catalog = fallbackCatalog.slice();
  let cart = readCart();
  let confirmationState = null;
  let employeeSection = "overview";
  let employeeData = null;
  let employeeLoading = false;
  let modalState = null;

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character];
    });
  }
  function money(cents) { return "$" + (Number(cents || 0) / 100).toFixed(2); }
  function pacificDateTime(value) { if (!value) return ""; const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }).format(date); }
  function defaultPacificDeparture() { const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()); let hour = Number(parts.find(function (part) { return part.type === "hour"; }).value); let minute = Number(parts.find(function (part) { return part.type === "minute"; }).value); minute = minute < 30 ? 30 : 0; if (minute === 0) hour += 1; return String(Math.max(6, Math.min(20, hour))).padStart(2, "0") + ":" + String(minute).padStart(2, "0"); }
  function pacificInputIso(date, time) { if (!date || !time) return ""; const parts = date.split("-").map(Number); const [hour, minute] = time.split(":").map(Number); const utcGuess = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], hour, minute)); const offsetLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "longOffset" }).formatToParts(utcGuess).find(function (part) { return part.type === "timeZoneName"; }).value; const match = offsetLabel.match(/GMT([+-])(\d{2}):(\d{2})/); const offsetMinutes = match ? (match[1] === "+" ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3])) : -480; return new Date(utcGuess.getTime() - offsetMinutes * 60000).toISOString(); }
  function routeName() { return (location.hash || "#/shop").split("?")[0].replace(/^#\//, "") || "shop"; }
  function routeQuery() {
    const raw = (location.hash || "").split("?")[1] || "";
    return new URLSearchParams(raw);
  }
  function go(route) { location.hash = "#/" + route; }
  function readCart() {
    try {
      const raw = JSON.parse(localStorage.getItem("routewise_cart_v1") || "{}");
      return Object.fromEntries(Object.entries(raw).filter(function (entry) {
        return catalogSku(entry[0]) && Number.isInteger(Number(entry[1])) && Number(entry[1]) > 0;
      }).map(function (entry) { return [entry[0], Math.min(100, Number(entry[1]))]; }));
    } catch (_) { return {}; }
  }
  function saveCart() {
    const clean = {};
    Object.keys(cart).forEach(function (sku) { if (cart[sku] > 0) clean[sku] = cart[sku]; });
    cart = clean;
    localStorage.setItem("routewise_cart_v1", JSON.stringify(cart));
  }
  function catalogSku(sku) { return catalog.find(function (product) { return product.sku === sku; }); }
  function cartItems() {
    return Object.keys(cart).map(function (sku) {
      const product = catalogSku(sku);
      return product ? { product: product, quantity: cart[sku] } : null;
    }).filter(Boolean);
  }
  function cartCount() { return cartItems().reduce(function (total, item) { return total + item.quantity; }, 0); }
  function subtotal() { return cartItems().reduce(function (total, item) { return total + item.quantity * Number(item.product.price_cents || 0); }, 0); }
  function imageFor(product) {
    const legacy = { 'alfalfa-hay-bale.svg': 'alfalfa-hay.webp', 'all-purpose-feed.svg': 'all-purpose-feed.webp', 'pine-bedding.svg': 'pine-bedding.webp' };
    const file = String(product.image_url || '').split('/').pop();
    return legacy[file] ? 'assets/products/' + legacy[file] : String(product.image_url || '').replace(/^\/assets\//, 'assets/');
  }
  function statusClass(status) { return "status status-" + String(status || "pending").replace(/\s+/g, "_"); }
  function statusLabel(status) {
    return String(status || "pending").replace(/_/g, " ").replace(/^./, function (character) { return character.toUpperCase(); });
  }
  function authHeaders(token) {
    const headers = { "Content-Type": "application/json" };
    if (publishableKey && !publishableKey.startsWith("REPLACE_")) headers.apikey = publishableKey;
    if (token) headers.Authorization = "Bearer " + token;
    return headers;
  }
  async function callAgent(payload, token) {
    const response = await fetch(fnUrl, { method: "POST", headers: authHeaders(token), body: JSON.stringify(payload) });
    let data = {};
    try { data = await response.json(); } catch (_) { data = { message: "The assistant returned an unreadable response." }; }
    if (!response.ok) throw new Error(data.message || "The assistant could not complete the request.");
    return data;
  }

  function header(active) {
    return '<header class="site-header"><div class="header-inner">' +
      '<a class="brand" href="#/shop" aria-label="Mustang Feed and Supply home"><span class="brand-mark">M</span><span class="brand-copy"><strong>Mustang Feed &amp; Supply</strong><span>Powered by RouteWise</span></span></a>' +
      '<nav class="main-nav" aria-label="Main navigation">' +
      '<a class="nav-link ' + (active === "shop" ? "active" : "") + '" href="#/shop">Shop Products</a>' +
      '<a class="nav-link ' + (active === "question" ? "active" : "") + '" href="#/question">Ask a Question</a>' +
      '<a class="nav-link ' + (active === "track" ? "active" : "") + '" href="#/track">Track Order</a>' +
      '</nav><div class="header-actions">' +
      '<a class="cart-button" href="#/cart" aria-label="View shopping cart"><span>Cart</span><span class="cart-count" id="headerCartCount">' + cartCount() + '</span></a>' +
      '<button class="button button-primary" id="employeeSignIn" type="button">Employee Sign In</button>' +
      '</div></div></header>';
  }
  function footer() {
    return '<footer class="footer"><span>Mustang Feed &amp; Supply · Local delivery coordinated by RouteWise</span><span> · </span><a href="HANDOFF.md">About RouteWise</a></footer>';
  }
  function customerPage(active, content) {
    return '<div class="site-shell">' + header(active) + '<main class="page" id="view">' + content + '</main>' + footer() + '</div>';
  }
  function productCard(product) {
    const quantity = cart[product.sku] || 0;
    return '<article class="product-card"><div class="product-card-body"><h3>' + esc(product.name) + '</h3></div>' +
      '<img class="product-image" src="' + esc(imageFor(product)) + '" alt="' + esc(product.name) + '">' +
      '<div class="product-meta"><span class="' + statusClass(product.available === false ? "rejected" : "available") + '">' + (product.available === false ? "Unavailable" : "Available") + '</span></div>' +
      '<div class="price-line"><span class="price">' + money(product.price_cents) + '</span><span class="unit">per ' + esc(product.unit_label || "unit") + '</span></div>' +
      '<div class="product-card-actions">' + (quantity ? '<div class="quantity-control" aria-label="Quantity for ' + esc(product.name) + '"><button type="button" data-cart-sku="' + esc(product.sku) + '" data-cart-delta="-1" aria-label="Remove one">−</button><output>' + quantity + '</output><button type="button" data-cart-sku="' + esc(product.sku) + '" data-cart-delta="1" aria-label="Add one">+</button></div>' : '<button class="button button-primary" type="button" data-cart-sku="' + esc(product.sku) + '" data-cart-delta="1">Add to Order</button>') + '</div></article>';
  }
  function shopView() {
    return '<section class="hero"><div><p class="eyebrow">Local feed and supply delivery</p><h1>Quality feed. Delivered locally.</h1><p class="hero-copy">Shop trusted barn essentials from Mustang Feed &amp; Supply. Choose what you need, review your order, and let our local team coordinate the delivery.</p><div class="action-row"><a class="button button-primary" href="#/cart">View Order <span class="cart-count">' + cartCount() + '</span></a><a class="button button-secondary" href="#/question">Ask about a product</a></div></div><aside class="hero-note"><strong>Human-reviewed delivery</strong><span>Every order is checked by a team member before scheduling. Your cart stays simple; RouteWise handles the coordination behind the scenes.</span></aside></section>' +
      '<div class="section-heading"><div><p class="eyebrow">Mustang Feed &amp; Supply</p><h2>Shop the active catalog</h2></div><p>Select products without entering personal information. We will ask for delivery details only at checkout.</p></div>' +
      '<section class="product-grid" aria-label="Product catalog">' + catalog.filter(function (product) { return product.available !== false; }).map(productCard).join("") + '</section>';
  }
  function summaryHtml(showControls) {
    const items = cartItems();
    if (!items.length) return '<div class="empty-state"><p>Your order is empty.</p><a class="button button-primary" href="#/shop">Browse Products</a></div>';
    return '<div class="summary-list">' + items.map(function (item) {
      return '<div class="summary-item"><img src="' + esc(imageFor(item.product)) + '" alt=""><div><strong>' + esc(item.product.name) + '</strong><small>' + item.quantity + ' × ' + money(item.product.price_cents) + ' per ' + esc(item.product.unit_label || "unit") + '</small></div><strong>' + money(item.quantity * item.product.price_cents) + '</strong></div>' +
        (showControls ? '<div class="quantity-control"><button type="button" data-cart-sku="' + esc(item.product.sku) + '" data-cart-delta="-1" aria-label="Decrease quantity">−</button><output>' + item.quantity + '</output><button type="button" data-cart-sku="' + esc(item.product.sku) + '" data-cart-delta="1" aria-label="Increase quantity">+</button><button class="button button-danger" type="button" data-remove-sku="' + esc(item.product.sku) + '">Remove</button></div>' : "");
    }).join("") + '</div>';
  }
  function totalsHtml() {
    return '<div class="summary-totals"><div class="total-row"><span>Product subtotal</span><strong>' + money(subtotal()) + '</strong></div><div class="total-row"><span>Delivery fee</span><span class="muted">Confirmed after review</span></div><div class="total-row grand"><span>Estimated total</span><span>' + money(subtotal()) + ' + delivery</span></div></div>';
  }
  function progressIndicator(active) {
    const steps = [["shop", "Shop Products"], ["cart", "Shopping Cart"], ["checkout", "Review Order"], ["submit", "Submit Order"], ["confirmation", "Confirmation"]];
    return '<nav class="progress-steps" aria-label="Order progress">' + steps.map(function (step, index) { const current = step[0] === active; const complete = steps.findIndex(function (item) { return item[0] === active; }) > index; return '<span class="progress-step ' + (current ? "current" : "") + (complete ? "complete" : "") + '"><span class="progress-number">' + (complete ? "✓" : index + 1) + '</span>' + step[1] + '</span>'; }).join('<span class="progress-line" aria-hidden="true"></span>') + '</nav>';
  }
  function cartView() {
    const empty = !cartItems().length;
    return progressIndicator("cart") + '<div class="section-heading"><div><p class="eyebrow">Your selection</p><h1>Shopping cart</h1></div><p>Adjust quantities before you provide delivery details. The final delivery fee is confirmed by the employee team.</p></div><div class="split-layout"><section class="panel">' + (empty ? '<div class="empty-state"><h2>Your cart is empty</h2><p>Choose products from the active Mustang Feed &amp; Supply catalog.</p><a class="button button-primary" href="#/shop">Continue Shopping</a></div>' : summaryHtml(true) + '<div class="action-row"><a class="button button-secondary" href="#/shop">Continue Shopping</a><a class="button button-primary" href="#/checkout">Review Order</a></div>') + '</section><aside class="panel"><p class="eyebrow">Order estimate</p><h2>Ready when you are.</h2>' + (empty ? '<p class="muted">Add at least one active product to continue.</p>' : totalsHtml() + '<div class="notice">Delivery charges and route timing are reviewed before the order is scheduled.</div>') + '</aside></div>';
  }
  function checkoutView() {
    if (!cartItems().length) return '<div class="empty-state"><h1>Your cart is empty</h1><p>Add products before starting checkout.</p><a class="button button-primary" href="#/shop">Browse Products</a></div>';
    return progressIndicator("checkout") + '<div class="section-heading"><div><p class="eyebrow">Review before submitting</p><h1>Review Your Order</h1></div><p>Confirm your products, contact information, and delivery details. You can return to your cart and make changes before submitting.</p></div><div class="split-layout"><section class="panel"><h2>Customer and delivery information</h2><form id="checkoutForm"><div class="form-grid"><div class="field"><label for="checkoutName">First and last name <span class="required">*</span></label><input id="checkoutName" name="name" required autocomplete="name"></div><div class="field"><label for="checkoutEmail">Email address <span class="required">*</span></label><input id="checkoutEmail" name="email" type="email" required autocomplete="email"></div><div class="field"><label for="checkoutPhone">Phone number <span class="muted">(optional)</span></label><input id="checkoutPhone" name="phone" type="tel" autocomplete="tel"></div><div class="field"><label for="checkoutStreet">Street address <span class="required">*</span></label><input id="checkoutStreet" required autocomplete="street-address"></div><div class="field"><label for="checkoutCity">City <span class="required">*</span></label><input id="checkoutCity" required autocomplete="address-level2"></div><div class="field"><label for="checkoutState">State <span class="required">*</span></label><input id="checkoutState" required autocomplete="address-level1" maxlength="40"></div><div class="field"><label for="checkoutZip">ZIP code <span class="required">*</span></label><input id="checkoutZip" required autocomplete="postal-code"></div><div class="field field-full"><label for="checkoutInstructions">Delivery and unloading instructions <span class="muted">(optional)</span></label><textarea id="checkoutInstructions" autocomplete="off" placeholder="Optional: tell the team where to place each product."></textarea></div><div class="field"><label for="checkoutAccess">Gate or access code <span class="muted">(optional)</span></label><input id="checkoutAccess" name="delivery-access-code" type="text" inputmode="text" autocomplete="new-password" autocapitalize="none" spellcheck="false" data-lpignore="true"></div><div class="field"><label for="checkoutNotes">Additional delivery notes <span class="muted">(optional)</span></label><input id="checkoutNotes" maxlength="300" autocomplete="off"></div></div><div class="notice">Your order will remain pending until an employee reviews products, delivery instructions, delivery zone, fee, and timing. Delivery fees and scheduling are not final until confirmed by the team.</div><div class="action-row"><a class="button button-secondary" href="#/cart">Back to Cart</a><button class="button button-primary" id="submitOrder" type="submit">Submit Order</button></div><p id="checkoutError" class="auth-error hidden" role="alert"></p></form></section><aside class="panel summary-card"><p class="eyebrow">Order summary</p><h2>Your selected products</h2>' + summaryHtml(false) + totalsHtml() + '</aside></div>';
  }
  function confirmationView() {
    if (!confirmationState) return '<div class="empty-state"><h1>Confirmation unavailable</h1><p>Submit an order first from Guest Checkout.</p><a class="button button-primary" href="#/shop">Return to Shop</a></div>';
    const state = confirmationState;
    return progressIndicator("confirmation") + '<section class="panel success-card"><div class="success-icon" aria-hidden="true">✓</div><p class="eyebrow">Order received</p><h1>Order Received!</h1><p class="lead">Thank you for your order! Our team will review your request shortly. You will receive email updates when your order is approved, scheduled for delivery, and on its way.</p><div class="reference">Order ' + esc(state.order_id || "pending") + '</div><p><strong>' + esc(state.name) + '</strong><br>' + esc(state.email) + '</p><div class="summary-list">' + state.items.map(function (item) { return '<div class="summary-item"><img src="' + esc(imageFor(item.product)) + '" alt=""><span>' + item.quantity + ' × ' + esc(item.product.name) + '</span><strong>' + money(item.quantity * item.product.price_cents) + '</strong></div>'; }).join("") + '</div><div class="notice"><strong>Pending Approval</strong><br>A team member must approve the order before a route and delivery time are confirmed.</div><div class="action-row" style="justify-content:center"><a class="button button-primary" href="#/track?token=' + encodeURIComponent(state.customer_token || "") + '">Track My Order</a><a class="button button-secondary" href="#/shop">Continue Shopping</a></div></section>';
  }
  function questionView() {
    return '<div class="section-heading"><div><p class="eyebrow">Customer support</p><h1>Ask a Question</h1></div><p>Ask about product availability, pricing, delivery service, or policies. Questions stay separate from your shopping cart.</p></div><div class="split-layout"><section class="panel"><h2>How can we help?</h2><form id="questionForm"><div class="field"><label for="questionName">Name <span class="muted">(optional)</span></label><input id="questionName" autocomplete="name"></div><div class="field"><label for="questionEmail">Email address <span class="muted">(optional)</span></label><input id="questionEmail" type="email" autocomplete="email"></div><div class="field"><label for="questionText">Your question <span class="required">*</span></label><textarea id="questionText" required placeholder="Is Alfalfa Hay Bale available, and what does it cost?"></textarea></div><button class="button button-primary" id="submitQuestion" type="submit">Send Question</button><p id="questionResult" class="notice hidden" aria-live="polite"></p></form></section><aside class="panel"><p class="eyebrow">What happens next</p><h2>A clear answer, with a human checkpoint.</h2><p class="muted">RouteWise checks the active tenant catalog and relevant customer context. If a question needs judgment, it is placed in the employee review queue instead of being answered with a guess.</p></aside></div>';
  }
  function trackView() {
    const token = routeQuery().get("token") || "";
    return '<div class="section-heading"><div><p class="eyebrow">Private order tracking</p><h1>Track Order</h1></div><p>Use the private tracking token from your confirmation. Do not share it publicly.</p></div><section class="panel" style="max-width:760px"><form id="trackForm"><div class="field"><label for="trackToken">Tracking token</label><input id="trackToken" value="' + esc(token) + '" autocomplete="off" required></div><button class="button button-primary" type="submit">Look Up Order</button></form><div id="trackResult" class="ops-body"></div></section>';
  }

  function bindCartControls() {
    document.querySelectorAll("[data-cart-sku]").forEach(function (button) {
      button.addEventListener("click", function () {
        const sku = button.dataset.cartSku;
        const next = Math.max(0, Math.min(100, (cart[sku] || 0) + Number(button.dataset.cartDelta || 0)));
        if (next) cart[sku] = next; else delete cart[sku];
        saveCart(); render();
      });
    });
    document.querySelectorAll("[data-remove-sku]").forEach(function (button) {
      button.addEventListener("click", function () { delete cart[button.dataset.removeSku]; saveCart(); render(); });
    });
  }
  function bindHeader() {
    const employee = $("employeeSignIn");
    if (employee) employee.addEventListener("click", openDrawer);
    const count = $("headerCartCount");
    if (count) count.textContent = cartCount();
    document.querySelectorAll(".nav-link").forEach(function (link) {
      link.addEventListener("click", function () { setTimeout(render, 0); });
    });
  }
  function bindCheckout() {
    const form = $("checkoutForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = $("submitOrder");
      const error = $("checkoutError");
      button.disabled = true; button.textContent = "Submitting…"; error.classList.add("hidden");
      const items = cartItems();
      const requestKey = sessionStorage.getItem("routewise_order_request_id") || crypto.randomUUID();
      sessionStorage.setItem("routewise_order_request_id", requestKey);
      const address = [$("checkoutStreet").value.trim(), $("checkoutCity").value.trim(), $("checkoutState").value.trim(), $("checkoutZip").value.trim()].join(", ");
      const instructions = $("checkoutInstructions").value.trim() + ($("checkoutNotes").value.trim() ? " Additional notes: " + $("checkoutNotes").value.trim() : "");
      try {
        const data = await callAgent({
          request_id: requestKey,
          customer_name: $("checkoutName").value.trim(),
          customer_email: $("checkoutEmail").value.trim(),
          question: "Customer order from the structured catalog.",
          order_request: true,
          order_items: items.map(function (item) { return { sku: item.product.sku, quantity: item.quantity }; }),
          delivery_address: address,
          delivery_instructions: instructions,
          access_code: $("checkoutAccess").value,
          dry_run: false
        });
        if (!data.order_id) throw new Error(data.message || "The order was not confirmed as saved.");
        if (data.duplicate && !data.customer_token) {
          error.textContent = "This order was already saved. Use the private tracking link in the original receipt.";
          error.classList.remove("hidden");
          button.textContent = "Order already saved";
          return;
        }
        confirmationState = { order_id: data.order_id, customer_token: data.customer_token, name: $("checkoutName").value.trim(), email: $("checkoutEmail").value.trim(), items: items };
        localStorage.removeItem("routewise_cart_v1"); cart = {}; sessionStorage.removeItem("routewise_order_request_id");
        go("confirmation");
      } catch (requestError) {
        error.textContent = requestError.message; error.classList.remove("hidden");
        button.disabled = false; button.textContent = "Submit Order";
      }
    });
  }
  function customerMemoryKey() {
    const storageKey = "routewise_customer_memory_key";
    let key = localStorage.getItem(storageKey);
    if (!key || !/^[0-9a-f]{64}$/.test(key)) {
      key = Array.from(crypto.getRandomValues(new Uint8Array(32)), function (byte) {
        return byte.toString(16).padStart(2, "0");
      }).join("");
      localStorage.setItem(storageKey, key);
    }
    return key;
  }
  function bindQuestion() {
    const form = $("questionForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = $("submitQuestion"); const result = $("questionResult");
      button.disabled = true; button.textContent = "Sending…"; result.classList.add("hidden");
      try {
        const data = await callAgent({ customer_name: $("questionName").value.trim(), customer_email: $("questionEmail").value.trim(), question: $("questionText").value.trim(), memory_key: customerMemoryKey(), order_request: false, dry_run: false });
        result.textContent = data.response_draft || data.message || "Your question was received and is awaiting review.";
        result.classList.remove("hidden");
      } catch (requestError) {
        result.textContent = requestError.message; result.classList.remove("hidden");
      } finally { button.disabled = false; button.textContent = "Send Question"; }
    });
  }
  function bindTrack() {
    const form = $("trackForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const result = $("trackResult"); result.innerHTML = '<p class="muted">Looking up your order…</p>';
      try {
        const data = await callAgent({ action: "order_lookup", customer_token: $("trackToken").value.trim() });
        const order = data.order;
        result.innerHTML = '<div class="ops-card"><div class="ops-meta"><span class="' + statusClass(order.status) + '">' + esc(statusLabel(order.status)) + '</span><span>Order ' + esc(order.id) + '</span></div><h2>' + esc(statusLabel(order.status)) + '</h2><p class="muted">' + (order.delivery_date ? "Scheduled for " + esc(order.delivery_date) + "." : "The team is reviewing your request.") + '</p>' + (order.eta_at && order.status !== "delivered" ? '<p><strong>' + (order.status === "out_for_delivery" ? "Updated estimated arrival" : "Estimated arrival") + '</strong><br>' + esc(pacificDateTime(order.eta_at)) + '</p>' : "") + (order.status === "delivered" && order.delivered_at ? '<p><strong>Completed</strong><br>' + esc(pacificDateTime(order.delivered_at)) + '</p>' : "") + (order.proof_url ? '<p><a class="button button-secondary" href="' + esc(order.proof_url) + '" target="_blank" rel="noreferrer">View Delivery Proof</a></p>' : "") + '</div>';
      } catch (requestError) { result.innerHTML = '<p class="auth-error">' + esc(requestError.message) + '</p>'; }
    });
  }

  function openDrawer() {
    const layer = $("employeeDrawer");
    layer.className = "drawer-layer";
    layer.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    layer.innerHTML = '<div class="drawer-overlay" data-close-drawer></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle"><div class="drawer-header"><div><p class="eyebrow">Secure workspace</p><h2 id="drawerTitle">Employee Sign In</h2></div><button class="drawer-close" type="button" data-close-drawer aria-label="Close sign in">×</button></div><p class="muted">Access the delivery operations workspace with your authorized employee account.</p><form id="employeeLoginForm"><div class="field"><label for="employeeEmail">Employee email</label><input id="employeeEmail" type="email" autocomplete="username" required></div><div class="field"><label for="employeePassword">Password</label><input id="employeePassword" type="password" autocomplete="current-password" required></div><button class="button button-primary" id="employeeLoginButton" type="submit">Sign In</button><p id="employeeAuthError" class="auth-error hidden" role="alert"></p></form><div id="workspaceLink" class="hidden"></div><p class="drawer-foot">Employee records and operations are protected by Supabase Auth and backend reviewer membership checks.</p></aside>';
    layer.querySelectorAll("[data-close-drawer]").forEach(function (element) { element.addEventListener("click", closeDrawer); });
    const form = $("employeeLoginForm");
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = $("employeeLoginButton"); const error = $("employeeAuthError");
      if (!client) { error.textContent = "Authentication is not configured on this deployment."; error.classList.remove("hidden"); return; }
      button.disabled = true; button.textContent = "Signing in…"; error.classList.add("hidden");
      const result = await client.auth.signInWithPassword({ email: $("employeeEmail").value.trim(), password: $("employeePassword").value });
      if (result.error) {
        error.textContent = result.error.message; error.classList.remove("hidden"); button.disabled = false; button.textContent = "Sign In"; return;
      }
      const link = location.href.split("#")[0] + "#/employee";
      const tab = window.open(link, "_blank", "noopener");
      $("workspaceLink").className = "notice";
      $("workspaceLink").innerHTML = (tab ? "Employee workspace opened in a new tab." : "Your browser blocked the new tab. ") + '<button class="button button-secondary" id="openWorkspace" type="button">Open Employee Workspace</button>';
      $("openWorkspace").addEventListener("click", function () { window.open(link, "_blank", "noopener"); });
      button.textContent = "Signed In";
    });
    $("employeeEmail").focus();
  }
  function closeDrawer() {
    const layer = $("employeeDrawer");
    layer.className = "drawer-layer hidden";
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML = "";
    document.body.classList.remove("drawer-open");
  }
  document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !$("employeeDrawer").classList.contains("hidden")) closeDrawer(); });

  async function employeeSession() {
    if (!client) return null;
    return (await client.auth.getSession()).data.session;
  }
  function employeeShell(content, session) {
    const sections = [["overview","Overview"],["inquiries","Customer Inquiries"],["pending","Pending Orders"],["approved","Approved Orders"],["routes","Delivery Routes"],["scheduled","Scheduled Deliveries"],["history","Order History"],["notifications","Notifications"]];
    return '<div class="employee-shell"><aside class="employee-sidebar"><a class="brand" href="#/shop"><span class="brand-mark">M</span><span class="brand-copy"><strong style="color:#fff">RouteWise</strong><span>Employee workspace</span></span></a><nav class="employee-nav" aria-label="Employee navigation">' + sections.map(function (item) { return '<button type="button" class="' + (employeeSection === item[0] ? "active" : "") + '" data-employee-section="' + item[0] + '">' + item[1] + '</button>'; }).join("") + '</nav><div class="muted" style="margin-top:auto">Mustang Feed &amp; Supply<br><small>Protected operations view</small></div></aside><main class="employee-main"><div class="employee-topbar"><div><p class="eyebrow">Delivery operations</p><h1>' + sections.find(function (item) { return item[0] === employeeSection; })[1] + '</h1></div><div class="action-row"><button class="button button-secondary" id="refreshEmployee" type="button">Refresh</button><button class="button button-quiet" id="employeeSignOut" type="button">Sign Out</button></div></div>' + content + '</main></div>';
  }
  function employeeGate() {
    return '<div class="employee-shell"><main class="employee-main" style="max-width:760px;margin:auto"><div class="panel"><p class="eyebrow">Protected workspace</p><h1>Employee authentication required</h1><p class="muted">Use Employee Sign In from the storefront. Authorized reviewer membership is checked again by the backend before employee records are returned.</p><div class="action-row"><a class="button button-primary" href="#/shop">Return to storefront</a><button class="button button-secondary" id="employeeGateSignIn" type="button">Open Sign In</button></div><p id="employeeGateError" class="auth-error hidden"></p></div></main></div>';
  }
  function employeeMetrics() {
    const orders = employeeData.orders || [];
    const count = function (status) { return orders.filter(function (order) { return order.status === status; }).length; };
    return '<div class="metric-grid"><div class="metric"><strong>' + (count("held") + count("pending")) + '</strong><span>Pending orders</span></div><div class="metric"><strong>' + count("approved") + '</strong><span>Approved orders</span></div><div class="metric"><strong>' + count("scheduled") + '</strong><span>Scheduled deliveries</span></div><div class="metric"><strong>' + count("out_for_delivery") + '</strong><span>On the way</span></div><div class="metric"><strong>' + count("delivered") + '</strong><span>Completed deliveries</span></div></div>';
  }
  function orderActions(order) {
    const status = order.status;
    const buttons = '<button class="button button-secondary" data-op="view_order" data-id="' + esc(order.id) + '">View Details</button>';
    if (status === "held" || status === "pending") return buttons + '<button class="button button-quiet" data-op="edit_order" data-id="' + esc(order.id) + '">Edit Order</button><button class="button button-primary" data-op="approve_order" data-id="' + esc(order.id) + '">Approve Order</button><button class="button button-danger" data-op="decline_order" data-id="' + esc(order.id) + '">Decline Order</button><button class="button button-quiet" data-op="access_details" data-id="' + esc(order.id) + '">Restricted Details</button>';
    if (status === "approved") return buttons + '<button class="button button-quiet" data-op="edit_order" data-id="' + esc(order.id) + '">Edit Order</button><button class="button button-primary" data-op="schedule_order" data-id="' + esc(order.id) + '">Schedule Delivery</button><button class="button button-danger" data-op="cancel_order" data-id="' + esc(order.id) + '">Cancel Order</button>';
    if (status === "scheduled") return buttons + '<button class="button button-primary" data-op="reschedule_order" data-id="' + esc(order.id) + '">Reschedule Delivery</button><button class="button button-danger" data-op="cancel_order" data-id="' + esc(order.id) + '">Cancel Order</button><button class="button button-quiet" data-op="start_delivery" data-id="' + esc(order.id) + '">On Our Way</button><button class="button button-quiet" data-op="access_details" data-id="' + esc(order.id) + '">Restricted Details</button>';
    if (status === "out_for_delivery") return buttons + '<button class="button button-quiet" data-op="access_details" data-id="' + esc(order.id) + '">Delivery Instructions</button><button class="button button-quiet" data-op="upload_proof" data-id="' + esc(order.id) + '">Upload Proof</button><button class="button button-primary" data-op="mark_delivered" data-id="' + esc(order.id) + '">Mark as Delivered</button><button class="button button-danger" data-op="report_delivery_issue" data-id="' + esc(order.id) + '">Report Delivery Issue</button>';
    if (status === "delivered") return buttons + '<button class="button button-quiet" data-op="delivery_proof" data-id="' + esc(order.id) + '">View Delivery Proof</button><button class="button button-quiet" data-op="status_history" data-id="' + esc(order.id) + '">View Status History</button>';
    return buttons + '<button class="button button-quiet" data-op="status_history" data-id="' + esc(order.id) + '">View Status History</button>';
  }
  function orderCard(order, actions) {
    const items = Array.isArray(order.order_items) ? order.order_items.map(function (item) { return (item.quantity || 1) + " × " + (item.name || item.sku); }).join(", ") : "Catalog items";
    const placement = Array.isArray(order.placement_instructions) ? order.placement_instructions.map(function (item) { return esc(item.item || "") + " → " + esc(item.location || "review needed"); }).join("<br>") : "";
    return '<article class="ops-card"><div class="ops-meta"><span class="' + statusClass(order.status) + '">' + esc(statusLabel(order.status)) + '</span><span>Order ' + esc(order.id) + '</span><span>' + esc(order.customer_email) + '</span></div><h3>' + esc(order.customer_name || "Customer order") + '</h3><div class="ops-body"><p><strong>Products:</strong> ' + esc(items) + '</p><p><strong>Amount:</strong> ' + money(order.total_cents) + ' · <strong>Address:</strong> ' + esc(order.delivery_address) + '</p>' + (order.eta_at ? '<p><strong>' + (order.status === "out_for_delivery" ? "Estimated arrival" : "Planned arrival") + '</strong><br>' + esc(pacificDateTime(order.eta_at)) + '</p>' : "") + (order.delivered_at ? '<p><strong>Completed:</strong> ' + esc(pacificDateTime(order.delivered_at)) + '</p>' : "") + '<p><strong>Placement:</strong><br>' + (placement || "No placement instructions recorded. Use Restricted Details for access information.") + '</p></div><div class="ops-actions">' + actions + '</div></article>';
  }
  function inquiryCard(item) {
    if (!["held", "drafted", "pending"].includes(item.status)) return '<article class="ops-card"><h3>Customer inquiry · ' + esc(statusLabel(item.status)) + '</h3><p>' + esc(item.question) + '</p><p>' + esc(item.response_draft) + '</p></article>';
    return '<article class="ops-card"><div class="ops-meta"><span class="' + statusClass(item.status) + '">' + esc(statusLabel(item.status)) + '</span><span>' + esc(item.customer_email) + '</span></div><h3>Customer inquiry</h3><p>' + esc(item.question) + '</p><div class="field"><label for="draft-' + esc(item.id) + '">Response draft</label><textarea id="draft-' + esc(item.id) + '">' + esc(item.response_draft) + '</textarea></div><div class="ops-actions"><button class="button button-primary" data-op="approve_inquiry" data-id="' + esc(item.id) + '">Approve Draft</button><button class="button button-quiet" data-op="reject_inquiry" data-id="' + esc(item.id) + '">Reject and Learn</button></div></article>';
  }
  function employeeContent() {
    const orders = employeeData.orders || [];
    if (employeeSection === "overview") return employeeMetrics() + '<div class="employee-content"><section class="ops-card"><h3>Workspace status</h3><p class="muted">' + (employeeData.paused ? "The assistant is paused. New requests remain for employee review." : "The assistant is active and new customer requests can enter the review queue.") + '</p></section><section class="ops-card"><h3>Recent pending work</h3>' + (orders.filter(function (order) { return ["held","pending"].includes(order.status); }).slice(0,3).map(function (order) { return orderCard(order, '<button class="button button-primary" data-op="approve_order" data-id="' + order.id + '">Review and Approve</button>'); }).join("") || '<p class="muted">No pending orders.</p>') + '</section></div>';
    if (employeeSection === "inquiries") return '<div class="employee-content">' + (employeeData.inquiries.map(inquiryCard).join("") || '<div class="empty-state">No customer inquiries awaiting review.</div>') + '</div>';
    if (employeeSection === "pending") return '<div class="employee-content">' + (orders.filter(function (order) { return ["held","pending"].includes(order.status); }).map(function (order) { return orderCard(order, orderActions(order)); }).join("") || '<div class="empty-state">No pending orders.</div>') + '</div>';
    if (employeeSection === "approved") return '<div class="employee-content">' + (orders.filter(function (order) { return order.status === "approved"; }).map(function (order) { return orderCard(order, orderActions(order)); }).join("") || '<div class="empty-state">No approved orders awaiting scheduling.</div>') + '</div>';
    if (employeeSection === "scheduled") return '<div class="employee-content">' + (orders.filter(function (order) { return ["scheduled","out_for_delivery"].includes(order.status); }).map(function (order) { return orderCard(order, orderActions(order)); }).join("") || '<div class="empty-state">No active scheduled deliveries.</div>') + '</div>';
    if (employeeSection === "history") return '<div class="employee-content"><div class="panel history-filter"><div class="form-grid"><div class="field"><label for="historySearch">Search order or customer</label><input id="historySearch" placeholder="Order reference or name"></div><div class="field"><label for="historyStatus">Status</label><select id="historyStatus"><option value="">All statuses</option><option>delivered</option><option>declined</option><option>cancelled</option><option>scheduled</option><option>out_for_delivery</option><option>approved</option><option>pending</option><option>held</option></select></div></div></div><div id="historyResults">' + (orders.map(function (order) { return orderCard(order, orderActions(order)); }).join("") || '<div class="empty-state">No order history returned for this business.</div>') + '</div></div>';
    if (employeeSection === "routes") return '<div class="employee-content">' + ((employeeData.routes || []).map(function (route, index) { const stops = route.stops || []; const completed = stops.filter(function (stop) { return stop.status === "delivered"; }).length; const quantities = {}; let value = 0; stops.forEach(function (stop) { const order = stop.order || {}; value += Number(order.total_cents) || 0; (order.order_items || []).forEach(function (item) { const name = item.name || item.sku || "Product"; quantities[name] = (quantities[name] || 0) + (Number(item.quantity) || 0); }); }); const load = Object.keys(quantities).map(function (name) { return quantities[name] + " × " + name; }).join(", ") || "No products"; const stopHtml = stops.map(function (stop) { const order = stop.order || {}; const instructions = Array.isArray(order.placement_instructions) ? order.placement_instructions.map(function (item) { return esc(item.item || "Product") + " → " + esc(item.location || "review needed"); }).join("<br>") : ""; return '<article class="route-stop"><div class="ops-meta"><strong>Stop ' + esc(stop.stop_number) + '</strong><span class="' + statusClass(stop.status) + '">' + esc(statusLabel(stop.status)) + '</span></div><h4>' + esc(order.customer_name || "Customer") + '</h4><p>' + esc(order.delivery_address || "Address unavailable") + '</p><p><strong>Products:</strong> ' + esc((order.order_items || []).map(function (item) { return (item.quantity || 1) + " × " + (item.name || item.sku); }).join(", ")) + '</p><p><strong>Instructions:</strong><br>' + (instructions || "No placement instructions recorded.") + '</p><p><strong>Estimated arrival:</strong> ' + esc(pacificDateTime(stop.eta_at) || "Unavailable — Google route estimate not recorded") + '</p><div class="ops-actions">' + orderActions(order) + '</div></article>'; }).join(""); return '<section class="ops-card route-card"><div class="ops-meta"><span class="' + statusClass(route.status) + '">' + esc(statusLabel(route.status)) + '</span><span>' + esc(route.route_date) + '</span><span>Route ' + (index + 1) + '</span></div><h3>Route ' + (index + 1) + '</h3><p><strong>Departure:</strong> ' + esc(pacificDateTime(route.planned_departure_at) || "Not set") + '</p><p><strong>Stops:</strong> ' + stops.length + ' · <strong>Completed:</strong> ' + completed + ' · <strong>Combined value:</strong> ' + money(value) + '</p><p><strong>Warehouse loading:</strong> ' + esc(load) + '</p><details><summary>View ordered stops</summary><div class="route-stops">' + (stopHtml || '<p class="muted">No deliveries assigned.</p>') + '</div></details></section>'; }).join("") || '<div class="empty-state">No routes have been created yet.</div>') + '</div>';
    if (employeeSection === "notifications") {
      const notes = employeeData.notifications || [];
      const cards = notes.map(function (note) {
        const detail = note.status === "sent" ? '<p class="muted">Accepted by Resend ' + esc(note.sent_at || "") + (note.provider_id ? ' · Resend ID ' + esc(note.provider_id) : "") + '</p>' : (note.status === "failed" ? '<p class="auth-error">Email failed: ' + esc(note.failure_message || "Unknown provider error") + ' · Attempt ' + esc(note.attempt_count || 0) + '</p>' : '');
        return '<section class="ops-card"><div class="ops-meta"><span class="' + statusClass(note.status) + '">' + esc(statusLabel(note.status)) + '</span><span>' + esc(note.kind) + '</span><span>' + esc(note.recipient || "") + '</span></div><h3>' + esc(note.subject) + '</h3><p>' + esc(note.body) + '</p>' + detail + '<div class="ops-actions">' +
          (note.status === "drafted" ? '<button class="button button-primary" data-op="approve_notification" data-id="' + note.id + '">Review Draft</button>' : "") +
          (note.status === "failed" ? '<button class="button button-primary" data-op="send_notification" data-id="' + note.id + '">Retry Email</button>' : "") +
          '</div></section>';
      }).join("");
      return '<div class="employee-content">' + (cards || '<div class="empty-state">No notification drafts.</div>') + '</div>';
    }
    return "";
  }

  async function loadEmployee() {
    const session = await employeeSession();
    if (!session) { employeeData = null; render(); return; }
    employeeLoading = true; render();
    try { employeeData = await callAgent({ action: "review_queue" }, session.access_token); }
    catch (error) { employeeData = { error: error.message, inquiries: [], orders: [], routes: [], notifications: [] }; }
    employeeLoading = false; render();
  }
  function findOrder(id) { return (employeeData && employeeData.orders || []).find(function (order) { return order.id === id; }); }
  function showToast(message, isError) {
    const layer = document.querySelector(".toast-layer") || (function () { const node = document.createElement("div"); node.className = "toast-layer"; node.setAttribute("aria-live", "polite"); document.body.appendChild(node); return node; }());
    const toast = document.createElement("div"); toast.className = "toast" + (isError ? " toast-error" : ""); toast.textContent = message; layer.appendChild(toast);
    window.setTimeout(function () { toast.remove(); if (!layer.children.length) layer.remove(); }, 6000);
  }
  function openModal(title, body, submitLabel, onSubmit, secondaryLabel, onSecondary) {
    modalState = { onSubmit: onSubmit, onSecondary: onSecondary };
    const host = document.createElement("div"); host.id = "employeeModal"; host.className = "modal-layer"; host.innerHTML = '<div class="modal-overlay" data-close-modal></div><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-header"><div><p class="eyebrow">Employee action</p><h2 id="modalTitle">' + esc(title) + '</h2></div><button class="drawer-close" type="button" data-close-modal aria-label="Close dialog">×</button></div><div class="modal-body">' + body + '</div><div class="modal-actions"><button class="button button-secondary" type="button" data-close-modal>Cancel</button>' + (secondaryLabel ? '<button class="button button-danger" type="button" data-modal-secondary>' + esc(secondaryLabel) + '</button>' : '') + (submitLabel ? '<button class="button button-primary" type="submit" form="modalForm">' + esc(submitLabel) + '</button>' : '') + '</div></section>';
    document.body.appendChild(host); host.querySelectorAll("[data-close-modal]").forEach(function (element) { element.addEventListener("click", closeModal); });
    const form = host.querySelector("#modalForm");
    function showModalError(error) {
      const body = host.querySelector(".modal-body");
      let message = body.querySelector(".modal-error");
      if (!message) {
        message = document.createElement("p");
        message.className = "auth-error modal-error";
        message.setAttribute("role", "alert");
        body.appendChild(message);
      }
      message.textContent = error.message || "The action could not be saved. Please retry.";
      message.scrollIntoView({ block: "nearest" });
    }
    if (form && onSubmit) form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const submit = host.querySelector('button[type="submit"]');
      if (submit?.disabled) return;
      host.querySelector(".modal-error")?.remove();
      if (submit) { submit.disabled = true; submit.textContent = "Saving…"; }
      try {
        await onSubmit(new FormData(form), host);
      } catch (error) {
        showModalError(error);
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = submitLabel || "Save"; }
      }
    });
    const secondary = host.querySelector("[data-modal-secondary]");
    if (secondary && onSecondary) secondary.addEventListener("click", async function () {
      secondary.disabled = true;
      host.querySelector(".modal-error")?.remove();
      try {
        await onSecondary(new FormData(form || document.createElement("form")), host);
      } catch (error) {
        showModalError(error);
      } finally {
        secondary.disabled = false;
      }
    });
    document.addEventListener("keydown", modalEscape); const focus = host.querySelector("input,textarea,select,button"); if (focus) focus.focus();
  }
  function modalEscape(event) { if (event.key === "Escape") closeModal(); }
  function closeModal() { const host = $("employeeModal"); if (host) host.remove(); document.removeEventListener("keydown", modalEscape); modalState = null; }
  function orderSummary(order) { return '<p><strong>Order:</strong> ' + esc(order.id) + '<br><strong>Customer:</strong> ' + esc(order.customer_name) + '<br><strong>Email:</strong> ' + esc(order.customer_email) + '<br><strong>Status:</strong> ' + esc(statusLabel(order.status)) + '</p><p><strong>Products:</strong> ' + esc((order.order_items || []).map(function (item) { return (item.quantity || 1) + " × " + (item.name || item.sku); }).join(", ")) + '<br><strong>Total:</strong> ' + money(order.total_cents) + '</p>' + (order.delivery_date ? '<p><strong>Delivery date:</strong> ' + esc(order.delivery_date) + '</p>' : ''); }
  function declineDialog(order) { openModal("Decline Order", orderSummary(order) + '<div class="notice">The AI agent will not decline orders. This employee decision will be recorded and the customer will receive the approved notification below.</div><form id="modalForm"><div class="field"><label for="modalReason">Reason for declining <span class="required">*</span></label><textarea id="modalReason" name="reason" required placeholder="Explain why this request cannot be fulfilled."></textarea></div><div class="notification-preview"><strong>Customer notification preview</strong><p>We are unable to accept order ' + esc(order.id) + ' at this time. Reason: <span data-preview-reason>your reason</span>.</p></div></form>', "Decline Order", async function (data) { await sendEmployeeAction({ action: "decline_order", order_id: order.id, reason: data.get("reason") }); }); }
  function cancelDialog(order) { openModal("Cancel Order", orderSummary(order) + '<div class="notice">This removes the order from active delivery work while preserving its history.</div><form id="modalForm"><div class="field"><label for="modalReason">Reason for cancellation <span class="required">*</span></label><textarea id="modalReason" name="reason" required placeholder="Explain why this order is being cancelled."></textarea></div><div class="notification-preview"><strong>Customer notification preview</strong><p>Order ' + esc(order.id) + ' has been cancelled. Reason: <span data-preview-reason>your reason</span>.</p></div></form>', "Cancel Order", async function (data) { await sendEmployeeAction({ action: "cancel_order", order_id: order.id, reason: data.get("reason") }); }); }
  function rescheduleDialog(order) { const routeOptions = (employeeData.routes || []).filter(function (route) { return !["cancelled", "completed"].includes(route.status); }).map(function (route, i) { return '<option value="' + esc(route.id) + '" data-date="' + esc(route.route_date) + '" data-departure="' + esc(route.planned_departure_at || "") + '"' + (route.id === order.route_id ? ' selected' : '') + '>Route ' + (i + 1) + ' · ' + esc(route.route_date) + '</option>'; }).join(""); const times = Array.from({ length: 29 }, function (_, i) { const hour = Math.floor(i / 2) + 6; const minute = i % 2 ? "30" : "00"; return '<option value="' + String(hour).padStart(2, "0") + ':' + minute + '">' + String(hour % 12 || 12).padStart(2, "0") + ':' + minute + ' ' + (hour < 12 ? 'AM' : 'PM') + '</option>'; }).join(""); openModal("Reschedule Delivery", orderSummary(order) + '<form id="modalForm"><div class="form-grid"><div class="field"><label for="modalDate">New delivery date <span class="required">*</span></label><input id="modalDate" type="date" name="delivery_date" value="' + esc(order.delivery_date || "") + '" required></div><div class="field"><label for="modalRoute">Route (optional)</label><select id="modalRoute" name="route_id"><option value="">Create a new route</option>' + routeOptions + '</select></div><div class="field field-full"><label for="modalDeparture">Departure time (Pacific Time)</label><select id="modalDeparture" name="departure_time" required>' + times + '</select></div><div class="field field-full"><label for="modalReason">Reason for rescheduling <span class="required">*</span></label><textarea id="modalReason" name="reason" required placeholder="Explain the scheduling change."></textarea></div></div><div class="notification-preview"><strong>Updated customer notification</strong><p>The revised schedule and Google estimated arrival will be included when available.</p></div></form>', "Save New Schedule", async function (data) { await sendEmployeeAction({ action: "reschedule_order", order_id: order.id, delivery_date: data.get("delivery_date"), route_id: data.get("route_id"), planned_departure_at: pacificInputIso(data.get("delivery_date"), data.get("departure_time")), reason: data.get("reason") }); }); const routeSelect = $("modalRoute"); const dateInput = $("modalDate"); const departure = $("modalDeparture"); const selected = routeSelect.selectedOptions[0]; if (selected && selected.dataset.departure) { const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(selected.dataset.departure)); departure.value = parts.find(function (x) { return x.type === "hour"; }).value + ':' + (Number(parts.find(function (x) { return x.type === "minute"; }).value) < 30 ? '00' : '30'); } else departure.value = defaultPacificDeparture(); dateInput.addEventListener("change", function () { if (routeSelect.value && routeSelect.selectedOptions[0].dataset.date !== dateInput.value) routeSelect.value = ""; }); routeSelect.addEventListener("change", function () { const option = routeSelect.selectedOptions[0]; if (routeSelect.value) { dateInput.value = option.dataset.date || dateInput.value; if (option.dataset.departure) { const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(option.dataset.departure)); departure.value = parts.find(function (x) { return x.type === "hour"; }).value + ':' + (Number(parts.find(function (x) { return x.type === "minute"; }).value) < 30 ? '00' : '30'); } } }); }
  function scheduleDialog(order) { const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); const times = Array.from({ length: 29 }, function (_, i) { const h = Math.floor(i / 2) + 6; const m = i % 2 ? "30" : "00"; const hh = String(h % 12 || 12).padStart(2, "0"); return '<option value="' + String(h).padStart(2, "0") + ':' + m + '">' + hh + ':' + m + ' ' + (h < 12 ? 'AM' : 'PM') + '</option>'; }).join(""); const routes = (employeeData.routes || []).filter(function (route) { return !["cancelled", "completed"].includes(route.status); }).map(function (route, i) { return '<option value="' + esc(route.id) + '" data-date="' + esc(route.route_date) + '" data-departure="' + esc(route.planned_departure_at || "") + '">Route ' + (i + 1) + ' · ' + esc(route.route_date) + ' · ' + esc(statusLabel(route.status)) + '</option>'; }).join(""); openModal("Schedule Delivery", orderSummary(order) + '<form id="modalForm"><div class="form-grid"><div class="field"><label for="modalDate">Delivery date <span class="required">*</span></label><input id="modalDate" type="date" name="delivery_date" min="' + today + '" required></div><div class="field"><label for="modalRoute">Route (optional)</label><select id="modalRoute" name="route_id"><option value="">Create a new route</option>' + routes + '</select></div><div class="field field-full"><label for="modalDeparture">Planned departure (Pacific Time)</label><select id="modalDeparture" name="departure_time" required>' + times + '</select></div></div><div class="notification-preview"><strong>Customer notification preview</strong><p>The planned arrival is based on Google driving duration and prior route legs. No ETA is shown when routing is unavailable.</p></div></form>', "Schedule Delivery", async function (data) { const date = data.get("delivery_date"); const departure = pacificInputIso(date, data.get("departure_time")); await sendEmployeeAction({ action: "schedule_order", order_id: order.id, delivery_date: date, route_id: data.get("route_id"), planned_departure_at: departure }); }); const routeSelect = $("modalRoute"); const dateInput = $("modalDate"); dateInput.value = today; const departure = $("modalDeparture"); departure.value = defaultPacificDeparture(); dateInput.addEventListener("change", function () { const selected = routeSelect.selectedOptions[0]; if (routeSelect.value && selected.dataset.date !== dateInput.value) routeSelect.value = ""; }); routeSelect.addEventListener("change", function () { const option = routeSelect.selectedOptions[0]; if (!routeSelect.value) return; dateInput.value = option.dataset.date || dateInput.value; if (option.dataset.departure) { const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(option.dataset.departure)); const hour = parts.find(function (x) { return x.type === "hour"; }).value; const minute = parts.find(function (x) { return x.type === "minute"; }).value; departure.value = hour + ':' + (Number(minute) < 30 ? '00' : '30'); } }); }
  function editDialog(order) { openModal("Edit Order", orderSummary(order) + '<form id="modalForm"><div class="field"><label for="modalAddress">Delivery address</label><input id="modalAddress" name="delivery_address" value="' + esc(order.delivery_address || "") + '"></div><div class="field"><label for="modalItems">Catalog items JSON</label><textarea id="modalItems" name="order_items" required>' + esc(JSON.stringify((order.order_items || []).map(function (item) { return { sku: item.sku, quantity: item.quantity }; }))) + '</textarea><small>Use active catalog SKUs only.</small></div><div class="field"><label for="modalInstructions">Delivery instructions (optional)</label><textarea id="modalInstructions" name="delivery_instructions">' + esc(order.access_note || "") + '</textarea></div></form>', "Save Changes", async function (data) { let items; try { items = JSON.parse(data.get("order_items")); } catch (_) { throw new Error("Items must be valid JSON."); } await sendEmployeeAction({ action: "edit_order", order_id: order.id, delivery_address: data.get("delivery_address"), delivery_instructions: data.get("delivery_instructions"), order_items: items }); }); }
  function issueDialog(order) { openModal("Report Delivery Issue", orderSummary(order) + '<form id="modalForm"><div class="field"><label for="modalReason">Issue details <span class="required">*</span></label><textarea id="modalReason" name="reason" required placeholder="Describe the delivery issue for the operations team."></textarea></div></form>', "Record Issue", async function (data) { await sendEmployeeAction({ action: "report_delivery_issue", order_id: order.id, reason: data.get("reason") }); }); }
  function inquiryRejectDialog(item) { openModal("Reject Inquiry and Learn", '<div class="notice"><strong>Customer inquiry</strong><p>' + esc(item.question) + '</p><strong>Current AI response</strong><p>' + esc(item.response_draft || "No response drafted") + '</p></div><form id="modalForm"><div class="field"><label for="modalReason">Reason for rejection <span class="required">*</span></label><textarea id="modalReason" name="reason" required placeholder="Explain what the assistant got wrong or missed."></textarea></div><div class="field"><label for="modalCorrection">Corrected response or instructions</label><textarea id="modalCorrection" name="response_draft" placeholder="Provide the response the assistant should use next time."></textarea></div><div class="field"><label for="modalLesson">Lesson to preserve in AI memory</label><textarea id="modalLesson" name="lesson" placeholder="Optional durable rule or product knowledge."></textarea></div></form>', "Confirm Rejection", async function (data) { const reason = String(data.get("reason") || "").trim(); if (!reason) throw new Error("A rejection reason is required."); await sendEmployeeAction({ action: "reject", inquiry_id: item.id, reason: reason, response_draft: String(data.get("response_draft") || "").trim(), lesson: String(data.get("lesson") || "").trim() }); }); }
  function notificationDialog(note) { const body = '<div class="notice"><strong>Order:</strong> ' + esc(note.order_id || "Not linked") + '<br><strong>Notification:</strong> ' + esc(note.kind) + '<br><strong>Recipient:</strong> ' + esc(note.recipient || "") + '<br><strong>Status:</strong> ' + esc(statusLabel(note.status)) + '</div><form id="modalForm"><div class="field"><label for="modalSubject">Subject <span class="required">*</span></label><input id="modalSubject" name="subject" value="' + esc(note.subject || "") + '" required></div><div class="field"><label for="modalBody">Email body <span class="required">*</span></label><textarea id="modalBody" name="body" required>' + esc(note.body || "") + '</textarea></div></form>'; openModal("Review Customer Email", body, "Approve & Send Email", async function (data) { const subject = String(data.get("subject") || "").trim(); const emailBody = String(data.get("body") || "").trim(); if (!subject || !emailBody) throw new Error("Subject and body are required."); await sendEmployeeAction({ action: "approve_notification", notification_id: note.id, subject: subject, body: emailBody }); }, "Reject Draft", async function () { await sendEmployeeAction({ action: "reject_notification", notification_id: note.id, reason: "Reviewer rejected the draft." }); }); }
  async function accessDialog(order) { try { const session = await employeeSession(); const data = await callAgent({ action: "access_details", order_id: order.id }, session.access_token); openModal("Restricted Delivery Details", orderSummary(order) + '<div class="notice"><strong>Keep this information inside the employee workspace.</strong><p>Access code: ' + esc(data.access_code || "None recorded") + '<br>Instructions: ' + esc(data.instructions || "None recorded") + '<br>Status: ' + (data.expired ? "Expired" : "Active") + '</p></div>', "", null); } catch (error) { showToast(error.message, true); } }
  function historyDialog(order) { const rows = (employeeData.history || []).filter(function (item) { return item.order_id === order.id; }).map(function (item) { return '<div class="history-row"><strong>' + esc(statusLabel(item.to_status)) + '</strong><span>' + esc(pacificDateTime(item.created_at)) + '</span><p>' + esc(item.reason || "No reason recorded") + '</p></div>'; }).join("") || '<p class="muted">No status history has been returned for this order.</p>'; openModal("Order Status History", orderSummary(order) + '<div class="history-list">' + rows + '</div>', "", null); }
  async function sendEmployeeAction(payload) {
    const session = await employeeSession();
    if (!session) throw new Error("Your employee session has expired.");
    const result = await callAgent(payload, session.access_token);
    if (result.ok === false) throw new Error(result.message || "The action could not be saved.");
    closeModal();
    await loadEmployee();
    showToast(result.email_failed ? (result.email_message || "Action saved. Email sending failed.") : (result.message || "Action saved."), !!result.email_failed);
  }
  async function operateEmployee(event) {
    const control = event.currentTarget; const op = control.dataset.op; const id = control.dataset.id; const session = await employeeSession();
    if (!session) { go("shop"); openDrawer(); return; }
    try {
      if (op === "upload_proof") {
        const order = findOrder(id);
        if (!order) return;
        openModal("Upload Delivery Proof", orderSummary(order) + '<form id="modalForm"><div class="field"><label for="proofFile">Proof photo (JPEG or PNG, up to 5 MB)</label><input id="proofFile" name="photo" type="file" accept="image/jpeg,image/png" required></div><div class="field"><label for="proofNote">Note (optional)</label><textarea id="proofNote" name="note" placeholder="Do not include access codes"></textarea></div></form>', "Upload Proof", async function (data) {
          const photo = data.get("photo");
          if (!photo || !["image/jpeg", "image/png"].includes(photo.type) || photo.size > 5 * 1024 * 1024) throw new Error("Choose a JPEG or PNG up to 5 MB.");
          const encoded = await new Promise(function (resolve, reject) { const reader = new FileReader(); reader.onload = function () { resolve(reader.result); }; reader.onerror = reject; reader.readAsDataURL(photo); });
          await callAgent({ action: "upload_proof", order_id: id, mime_type: photo.type, data_base64: encoded, note: data.get("note") }, session.access_token);
          closeModal(); await loadEmployee(); showToast("Proof uploaded. You can now mark the delivery complete.", false);
        });
        return;
      }
      if (op === "view_order") { const order = findOrder(id); if (order) openModal("Order Details", orderSummary(order) + '<p><strong>Address:</strong> ' + esc(order.delivery_address) + '<br><strong>Instructions:</strong> ' + esc(order.access_note || "None provided") + '</p>', "", null); return; }
      if (op === "access_details") { const order = findOrder(id); if (order) accessDialog(order); return; }
      if (op === "status_history") { const order = findOrder(id); if (order) historyDialog(order); return; }
      if (op === "delivery_proof") {
        const order = findOrder(id);
        if (!order) return;
        const result = await callAgent({ action: "order_details", order_id: id }, session.access_token);
        const preview = result.proof_url
          ? '<a class="button button-secondary" target="_blank" rel="noopener noreferrer" href="' + esc(result.proof_url) + '">Open Proof Photo</a>'
          : '<p class="muted">No delivery proof is on file.</p>';
        openModal("Delivery Proof", orderSummary(order) + preview, "", null);
        return;
      }
      if (op === "report_delivery_issue") { const order = findOrder(id); if (order) issueDialog(order); return; }
      if (op === "decline_order") { const order = findOrder(id); if (order) declineDialog(order); return; }
      if (op === "cancel_order") { const order = findOrder(id); if (order) cancelDialog(order); return; }
      if (op === "reschedule_order") { const order = findOrder(id); if (order) rescheduleDialog(order); return; }
      if (op === "schedule_order") { const order = findOrder(id); if (order) scheduleDialog(order); return; }
      if (op === "edit_order") { const order = findOrder(id); if (order) editDialog(order); return; }
      let payload = { action: op, order_id: id, inquiry_id: id, notification_id: id };
      if (op === "reject_inquiry") { const item = (employeeData.inquiries || []).find(function (inquiry) { return inquiry.id === id; }); if (item) inquiryRejectDialog(item); return; }
      if (op === "approve_inquiry") { payload.action = "approve"; payload.response_draft = ($("draft-" + id) || {}).value || ""; }
      if (op === "approve_notification") { const note = (employeeData.notifications || []).find(function (notification) { return notification.id === id; }); if (note) notificationDialog(note); return; }
      if (op === "start_delivery") { const order = findOrder(id); const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); if (order && order.delivery_date && order.delivery_date !== today && !window.confirm("This delivery is scheduled for " + order.delivery_date + ", but today is " + today + " in Pacific Time. Start it anyway?")) return; }
      control.disabled = true; const result = await callAgent(payload, session.access_token); await loadEmployee(); if (result.email_failed || result.message) showToast(result.email_failed ? (result.email_message || "Action saved. Email sending failed.") : result.message, result.ok === false || !!result.email_failed);
    } catch (error) { showToast(error.message, true); control.disabled = false; }
  }
  function bindEmployee() {
    document.querySelectorAll("[data-employee-section]").forEach(function (button) { button.addEventListener("click", function () { employeeSection = button.dataset.employeeSection; render(); }); });
    $("refreshEmployee").addEventListener("click", loadEmployee);
    $("employeeSignOut").addEventListener("click", async function () { if (client) await client.auth.signOut(); go("shop"); });
    document.querySelectorAll("[data-op]").forEach(function (control) { control.addEventListener("click", operateEmployee); });
    const search = $("historySearch"); const status = $("historyStatus"); const results = $("historyResults");
    if (search && status && results) { const filter = function () { const query = search.value.trim().toLowerCase(); const selected = status.value; results.innerHTML = (employeeData.orders || []).filter(function (order) { return (!selected || order.status === selected) && (!query || (order.id + " " + (order.customer_name || "") + " " + (order.customer_email || "")).toLowerCase().includes(query)); }).map(function (order) { return orderCard(order, orderActions(order)); }).join("") || '<div class="empty-state">No matching orders.</div>'; results.querySelectorAll("[data-op]").forEach(function (control) { control.addEventListener("click", operateEmployee); }); }; search.addEventListener("input", filter); status.addEventListener("change", filter); }
  }
  async function renderEmployee() {
    const session = await employeeSession();
    if (!session) { $("app").innerHTML = employeeGate(); $("employeeGateSignIn").addEventListener("click", openDrawer); return; }
    if (employeeData === null && !employeeLoading) loadEmployee();
    if (employeeLoading || employeeData === null) { $("app").innerHTML = employeeShell('<div class="panel"><p>Loading employee workspace…</p></div>', session); return; }
    if (employeeData && employeeData.error) { $("app").innerHTML = employeeShell('<div class="panel"><p class="auth-error">' + esc(employeeData.error) + '</p></div>', session); bindEmployee(); return; }
    $("app").innerHTML = employeeShell(employeeContent(), session); bindEmployee();
  }

  function renderCustomer() {
    const active = routeName();
    let content = shopView();
    if (active === "cart") content = cartView();
    if (active === "checkout") content = checkoutView();
    if (active === "confirmation") content = confirmationView();
    if (active === "question") content = questionView();
    if (active === "track") content = trackView();
    $("app").innerHTML = customerPage(active, content);
    bindHeader(); bindCartControls(); bindCheckout(); bindQuestion(); bindTrack();
  }
  async function render() {
    if (routeName() === "employee") { await renderEmployee(); return; }
    renderCustomer();
    if (!$("configNotice") && (!base || publishableKey.startsWith("REPLACE_"))) {
      const notice = document.createElement("div"); notice.className = "notice"; notice.textContent = "Supabase configuration is required for live ordering and employee authentication."; $("view").prepend(notice);
    }
  }
  async function loadCatalog() {
    if (!base || publishableKey.startsWith("REPLACE_")) return;
    try {
      const data = await callAgent({ action: "catalog" });
      if (!Array.isArray(data.catalog) || !data.catalog.length) return;
      catalog = data.catalog.filter(function (product) { return product.available !== false; });
      cart = readCart();
      if (["shop", "cart"].includes(routeName())) render();
    } catch (_) {
      // The initial storefront uses the bundled catalog while the API is unavailable.
    }
  }
  window.addEventListener("hashchange", render);
  render();
  loadCatalog();
})();
