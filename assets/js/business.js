(function () {
  "use strict";

  const authMessage = document.getElementById("auth-message");
  if (window.location.protocol === "file:") {
    document.getElementById("loading").hidden = true;
    document.getElementById("auth-view").hidden = false;
    authMessage.textContent = "This page must be opened from a local web server, not directly as a file. Start Live Server in VS Code and open the served /business.html URL.";
    authMessage.classList.add("error");
    return;
  }
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    document.getElementById("loading").hidden = true;
    document.getElementById("auth-view").hidden = false;
    authMessage.textContent = "Could not load the Supabase client library. Check your internet connection or CDN access, then reload.";
    authMessage.classList.add("error");
    return;
  }

  // Supabase publishable key is intended for browser use; database RLS is the security boundary.
  const SUPABASE_URL = "https://hcefpqlcrxyjapcevqek.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_GnQ0ujMEu4DR3zEkTWCQXA_DFdmtB5f";
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const byId = (id) => document.getElementById(id);
  const authView = byId("auth-view");
  const workspaceView = byId("workspace-view");
  const loading = byId("loading");
  let authMode = "signin";
  let memberships = [];
  let activeView = "overview";
  let profileAvatarData = null;
  let contactsCache = [];
  let contactPhotoData = null;
  let ocrWorker = null;
  let ocrStream = null;
  let ocrCancelled = false;
  let ocrRunning = false;
  const ocrImages = new Map();
  let ocrWordEvidence = [];
  let ocrFieldConfidence = new Map();
  let ocrFieldSourceValues = new Map();
  let ocrQrContacts = [];
  let duplicateChoiceResolve = null;

  function message(target, text, error) {
    target.textContent = text || "";
    target.classList.toggle("error", Boolean(error));
  }

  function slugify(value) {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  }

  function showAuth() {
    loading.hidden = true;
    workspaceView.hidden = true;
    authView.hidden = false;
  }

  async function loadWorkspace(user) {
    byId("user-email").textContent = user.email || "Signed in";
    message(byId("workspace-message"), "", false);
    const { data, error } = await client.from("organization_members")
      .select("role, organizations(id, name, slug)").order("created_at", { ascending: true });
    if (error) throw error;
    memberships = (data || []).filter((row) => row.organizations).map((row) => ({
      role: row.role, organization: row.organizations
    }));
    const cardholderResult = await client.rpc("list_cardholder_organizations");
    if (!cardholderResult.error) {
      cardholderResult.data.forEach((organization) => {
        if (!memberships.some((item) => item.organization.id === organization.id)) {
          memberships.push({ role: organization.role, organization: { id: organization.id, name: organization.name, slug: organization.slug } });
        }
      });
    }
    const select = byId("org-select");
    select.replaceChildren();
    memberships.forEach((membership) => {
      const option = document.createElement("option");
      option.value = membership.organization.id;
      option.textContent = membership.organization.name;
      select.appendChild(option);
    });
    authView.hidden = true;
    workspaceView.hidden = false;
    renderOrganization();
  }

  function renderOrganization() {
    const current = memberships.find((item) => item.organization.id === byId("org-select").value);
    const empty = memberships.length === 0;
    byId("empty-org").hidden = !empty;
    byId("org-summary").hidden = empty;
    byId("org-select").hidden = empty;
    if (empty) {
      byId("org-heading").textContent = "Create your workspace";
      return;
    }
    byId("org-heading").textContent = current.organization.name;
    byId("welcome-title").textContent = "Welcome to " + current.organization.name;
    byId("add-employee-toggle").hidden = !["owner", "admin"].includes(current.role);
    if (activeView === "employees") loadEmployees().catch((error) => message(byId("workspace-message"), error.message, true));
    if (activeView === "cards") loadCards().catch((error) => message(byId("workspace-message"), error.message, true));
    if (activeView === "contacts") loadContacts().catch((error) => message(byId("workspace-message"), error.message, true));
    if (activeView === "overview") loadDashboard().catch((error) => message(byId("workspace-message"), error.message, true));
  }

  function showView(view) {
    activeView = view;
    const hasOrg = memberships.length > 0;
    byId("org-summary").hidden = !hasOrg || view !== "overview";
    byId("employees-view").hidden = !hasOrg || view !== "employees";
    byId("cards-view").hidden = !hasOrg || view !== "cards";
    byId("contacts-view").hidden = !hasOrg || view !== "contacts";
    byId("empty-org").hidden = hasOrg;
    byId("overview-nav").classList.toggle("selected", view === "overview");
    byId("employees-nav").classList.toggle("selected", view === "employees");
    byId("cards-nav").classList.toggle("selected", view === "cards");
    byId("contacts-nav").classList.toggle("selected", view === "contacts");
    byId("org-heading").textContent = view === "employees" ? "Employees" : view === "cards" ? "Digital cards" : view === "contacts" ? "Phonebook" : (memberships.find((item) => item.organization.id === byId("org-select").value)?.organization.name || "Your workspace");
    if (hasOrg && view === "employees") loadEmployees().catch((error) => message(byId("workspace-message"), error.message, true));
    if (hasOrg && view === "cards") loadCards().catch((error) => message(byId("workspace-message"), error.message, true));
    if (hasOrg && view === "contacts") loadContacts().catch((error) => message(byId("workspace-message"), error.message, true));
    if (hasOrg && view === "overview") loadDashboard().catch((error) => message(byId("workspace-message"), error.message, true));
  }

  async function loadDashboard() {
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    byId("welcome-title").textContent = membership.organization.name + " overview";
    const orgId = membership.organization.id;
    const [employeeResult, cardResult, profileResult] = await Promise.all([
      client.from("employees").select("id, status").eq("organization_id", orgId),
      client.from("digital_cards").select("id, employee_id, status").eq("organization_id", orgId),
      client.from("digital_card_profiles").select("card_id, is_published").eq("organization_id", orgId)
    ]);
    if (employeeResult.error) throw employeeResult.error;
    if (cardResult.error) throw cardResult.error;
    if (profileResult.error) throw profileResult.error;
    const employees = employeeResult.data || [];
    const cards = cardResult.data || [];
    const profiles = profileResult.data || [];
    const activeEmployees = employees.filter((item) => item.status === "active");
    const activeCards = cards.filter((item) => item.status === "active");
    const inactiveCards = cards.filter((item) => item.status === "inactive");
    const coveredIds = new Set(activeCards.map((item) => item.employee_id));
    const coveredActiveEmployees = activeEmployees.filter((item) => coveredIds.has(item.id)).length;
    const unassigned = activeEmployees.length - coveredActiveEmployees;
    const published = profiles.filter((item) => item.is_published && activeCards.some((c) => c.id === item.card_id)).length;
    const draftCount = profiles.filter((item) => !item.is_published).length;
    const coverage = activeEmployees.length ? Math.round(coveredActiveEmployees / activeEmployees.length * 100) : 0;
    byId("dash-employees").textContent = String(employees.length);
    byId("dash-active-employees").textContent = activeEmployees.length + " active · " + (employees.length - activeEmployees.length) + " inactive/archived";
    byId("dash-coverage").textContent = coverage + "%";
    byId("dash-coverage-detail").textContent = coveredActiveEmployees + " of " + activeEmployees.length + " active employees have an active card";
    byId("dash-coverage-bar").style.width = coverage + "%";
    byId("dash-active-cards").textContent = String(activeCards.length);
    byId("dash-inactive-cards").textContent = inactiveCards.length + " inactive · " + cards.length + " total allocations";
    byId("dash-published").textContent = String(published);
    byId("dash-drafts").textContent = draftCount + " unpublished profiles · active cards only counted";
    const items = [];
    if (!employees.length) items.push({ text: "Add your first employee to start building workforce coverage.", action: "employees", label: "Add employee" });
    if (unassigned > 0) items.push({ text: unassigned + " active employee" + (unassigned === 1 ? " has" : "s have") + " no active digital card.", action: "employees", label: "Review employees" });
    if (inactiveCards.length) items.push({ text: inactiveCards.length + " card allocation" + (inactiveCards.length === 1 ? " is" : "s are") + " inactive.", action: "cards", label: "Review cards" });
    const unpublishedCards = cards.filter((item) => item.status === "active" && !profiles.some((p) => p.card_id === item.id && p.is_published));
    if (unpublishedCards.length) items.push({ text: unpublishedCards.length + " active card" + (unpublishedCards.length === 1 ? " has" : "s have") + " no published public profile.", action: "cards", label: "Prepare profiles" });
    if (!items.length) items.push({ text: "All active employees have active cards and profiles are published.", action: "cards", label: "View cards" });
    const container = byId("dashboard-insights"); container.replaceChildren();
    items.forEach((item) => {
      const row = document.createElement("div"); row.className = "insight-row";
      const copy = document.createElement("p"); copy.textContent = item.text;
      const action = document.createElement("button"); action.type = "button"; action.className = "text-action"; action.textContent = item.label;
      action.addEventListener("click", () => showView(item.action)); row.append(copy, action); container.appendChild(row);
    });
  }

  async function loadEmployees() {
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const list = byId("employee-list");
    list.replaceChildren();
    const loadingText = document.createElement("p");
    loadingText.className = "muted";
    loadingText.textContent = "Loading employees…";
    list.appendChild(loadingText);
    const { data, error } = await client.from("employees")
      .select("id, employee_code, first_name, last_name, job_title, company_email, status")
      .eq("organization_id", membership.organization.id)
      .order("last_name", { ascending: true });
    if (error) throw error;
    list.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "employee-list-heading";
    const title = document.createElement("h2");
    title.textContent = "Employee directory";
    const count = document.createElement("span");
    count.textContent = String(data.length) + (data.length === 1 ? " employee" : " employees");
    heading.append(title, count);
    list.appendChild(heading);
    if (!data.length) {
      const empty = document.createElement("p");
      empty.className = "muted empty-state";
      empty.textContent = "No employees yet. Add an employee to start your organization directory.";
      list.appendChild(empty);
      return;
    }
    const tableWrap = document.createElement("div");
    tableWrap.className = "table-wrap";
    const table = document.createElement("table");
    const head = document.createElement("thead");
    const header = document.createElement("tr");
    ["Employee ID", "Name", "Job title", "Company email", "Status", "Actions"].forEach((label) => {
      const th = document.createElement("th"); th.scope = "col"; th.textContent = label; header.appendChild(th);
    });
    head.appendChild(header);
    const body = document.createElement("tbody");
    data.forEach((employee) => {
      const row = document.createElement("tr");
      [employee.employee_code, [employee.first_name, employee.last_name].filter(Boolean).join(" "), employee.job_title || "—", employee.company_email || "—", employee.status].forEach((value, index) => {
        const cell = document.createElement("td"); cell.textContent = value;
        if (index === 4) { const badge = document.createElement("span"); badge.className = "employee-status " + employee.status; badge.textContent = value; cell.replaceChildren(badge); }
        row.appendChild(cell);
      });
      const actions = document.createElement("td");
      if (["owner", "admin"].includes(membership.role)) {
        const edit = document.createElement("button");
        edit.type = "button"; edit.className = "button quiet row-action"; edit.textContent = "Edit";
        edit.addEventListener("click", () => editEmployee(employee));
        actions.appendChild(edit);
      } else actions.textContent = "—";
      row.appendChild(actions);
      body.appendChild(row);
    });
    table.append(head, body); tableWrap.appendChild(table); list.appendChild(tableWrap);
  }

  async function loadContacts() {
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const list = byId("contacts-list"); list.replaceChildren();
    const { data, error } = await client.from("card_contacts")
      .select("*").eq("organization_id", membership.organization.id).is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (error) throw error;
    contactsCache = data || [];
    const heading = document.createElement("div"); heading.className = "employee-list-heading";
    const title = document.createElement("h2"); title.textContent = "Contacts";
    const count = document.createElement("span"); count.textContent = data.length + (data.length === 1 ? " contact" : " contacts");
    heading.append(title, count); list.appendChild(heading);
    if (!data.length) {
      const empty = document.createElement("p"); empty.className = "muted empty-state";
      empty.textContent = "No contacts yet. Add a contact or save one from a published card."; list.appendChild(empty); return;
    }
    const wrap = document.createElement("div"); wrap.className = "table-wrap";
    const table = document.createElement("table"); const head = document.createElement("thead"); const tr = document.createElement("tr");
    ["Name", "Company", "Job title", "Email", "Phone", "Category", "Favorite", "Actions"].forEach((label) => { const th = document.createElement("th"); th.scope = "col"; th.textContent = label; tr.appendChild(th); });
    head.appendChild(tr); const body = document.createElement("tbody");
    data.forEach((contact) => {
      const row = document.createElement("tr");
      const displayName = [contact.first_name, contact.middle_name, contact.last_name].filter(Boolean).join(" ") || contact.full_name;
      [displayName, contact.company_name || "—", contact.job_title || "—", contact.email || "—", contact.phone || "—", (contact.category || "lead").replaceAll("_", " "), contact.is_favorite ? "★" : ""].forEach((value) => { const td = document.createElement("td"); td.textContent = value; row.appendChild(td); });
      const actions = document.createElement("td"); const view = document.createElement("button");
      view.type = "button"; view.className = "button quiet row-action"; view.textContent = "View"; view.addEventListener("click", () => viewContact(contact));
      actions.appendChild(view); row.appendChild(actions);
      body.appendChild(row);
    });
    table.append(head, body); wrap.appendChild(table); list.appendChild(wrap);
  }

  function contactName(contact) { return [contact.first_name, contact.middle_name, contact.last_name].filter(Boolean).join(" ") || contact.full_name || "Contact"; }

  function openContactForm(contact) {
    const editing = Boolean(contact);
    byId("contact-editor-form").reset();
    byId("contact-editor-form").querySelectorAll(".ocr-field-confidence").forEach((hint) => hint.remove());
    byId("contact-scan-review").hidden = true; byId("contact-scan-image").removeAttribute("src"); ocrFieldConfidence.clear();
    byId("contact-record-id").value = contact?.id || "";
    byId("contact-editor-title").textContent = editing ? "Edit contact" : "Add contact";
    const legacyName = (contact?.full_name || "").split(" ");
    byId("contact-first").value = contact?.first_name || legacyName[0] || "";
    byId("contact-middle").value = contact?.middle_name || "";
    byId("contact-last").value = contact?.last_name || legacyName.slice(1).join(" ");
    byId("contact-company").value = contact?.company_name || ""; byId("contact-job").value = contact?.job_title || "";
    byId("contact-industry").value = contact?.industry || ""; byId("contact-mobile").value = contact?.phone || "";
    byId("contact-telephone").value = contact?.telephone || ""; byId("contact-email").value = contact?.email || "";
    byId("contact-website").value = contact?.website || ""; byId("contact-linkedin").value = contact?.linkedin_url || "";
    byId("contact-category").value = contact?.category || "professional_connection"; byId("contact-met-at").value = contact?.met_at || "";
    byId("contact-connected-on").value = contact?.connected_on || ""; byId("contact-address").value = contact?.business_address || "";
    byId("contact-notes").value = contact?.notes || ""; byId("contact-favorite").checked = Boolean(contact?.is_favorite);
    contactPhotoData = contact?.photo_data || null; renderContactPhoto();
    message(byId("contact-form-message"), "", false); byId("contact-editor-dialog").showModal();
  }

  function prefillContactFromOcr(raw) {
    const text = raw.replace(/^---\s*(FRONT|BACK)\s*---\s*$/gim, "");
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const emails = [...text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((match) => match[0]);
    const email = emails[0] || "";
    const philippinesContext = /\bphilippines\b|\bmakati\b|\+63\b/i.test(text);
    const phones = [...text.matchAll(/(?:\+|00)?\d[\d().\s-]{5,}\d/g)].map((match) => match[0].trim()).filter((value) => value.replace(/\D/g, "").length >= 7 && value.replace(/\D/g, "").length <= 15);
    const phone = normalizePhone(phones[0] || "", philippinesContext);
    const telephone = normalizePhone(phones[1] || "", philippinesContext);
    const urlSource = email ? text.replace(email, "") : text;
    const website = urlSource.match(/(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+\.(?:com|net|org|io|co|cn|biz|info|edu|gov|me|tech|app|dev)(?:\/[^\s]*)?/i)?.[0] || "";
    const linkedin = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/[^\s]+/i)?.[0] || "";
    const cleaned = lines.filter((line) => (!email || !line.includes(email)) && (!phone || !line.includes(phone)) && !/https?:\/\/|www\.|linkedin\.com/i.test(line));
    const roleMatch = cleaned.map((line) => ({ line, match: line.match(/\b(?:solutions|sales|marketing|account|operations|project|product|general|regional|business)?\s*(?:manager|director|president|founder|engineer|advisor|consultant|designer|developer|officer|executive)\b/i) })).find((entry) => entry.match);
    const roleLine = roleMatch?.match?.[0]?.trim() || "";
    const nameLine = (roleMatch?.match?.index > 0 ? roleMatch.line.slice(0, roleMatch.match.index).trim() : "") ||
      cleaned.map((line) => line.match(/^([\p{Lu}][\p{L}'’.-]+(?:\s+[\p{Lu}][\p{L}'’.-]+){1,4})/u)?.[1] || "").find((line) => line && line !== roleLine) ||
      cleaned.find((line) => /^[\p{L}][\p{L}'’.-]+(?:\s+[\p{L}][\p{L}'’.-]+){1,2}$/u.test(line) && line.length <= 70 && line !== roleLine) || "";
    const companyLine = cleaned.find((line) => line !== nameLine && line !== roleLine && /\b(inc\.?|llc|ltd\.?|corp\.?|company|group|technologies|solutions|studio|agency|co\.)\b/i.test(line)) || "";
    openContactForm(null);
    if (nameLine) { const parts = nameLine.split(/\s+/); byId("contact-first").value = parts.shift(); byId("contact-last").value = parts.join(" "); }
    if (roleLine) byId("contact-job").value = roleLine;
    if (companyLine) byId("contact-company").value = companyLine;
    byId("contact-email").value = email; byId("contact-mobile").value = phone; byId("contact-telephone").value = telephone;
    if (website) byId("contact-website").value = /^https?:\/\//i.test(website) ? website : "https://" + website;
    if (linkedin) byId("contact-linkedin").value = /^https?:\/\//i.test(linkedin) ? linkedin : "https://" + linkedin;
    const addressIndex = lines.findIndex((line) => /^\d+[A-Z]?\s+.+\b(?:street|st\.?|road|rd\.?|avenue|ave\.?|tower|building)\b/i.test(line));
    if (addressIndex >= 0) {
      const addressLines = [];
      for (const line of lines.slice(addressIndex, addressIndex + 5)) { if (/xceler|growth through/i.test(line)) break; addressLines.push(line); }
      byId("contact-address").value = addressLines.join(", ");
    }
    const extraValues = [...emails.slice(1), ...phones.slice(2)];
    if (extraValues.length) byId("contact-notes").value = "Additional scanned contact values (verify): " + extraValues.join("; ");
    const qr = ocrQrContacts[0];
    if (qr) {
      byId("contact-first").value = qr.first || byId("contact-first").value;
      byId("contact-last").value = qr.last || byId("contact-last").value;
      byId("contact-company").value = qr.company || byId("contact-company").value;
      byId("contact-job").value = qr.title || byId("contact-job").value;
      byId("contact-email").value = qr.email || byId("contact-email").value;
      byId("contact-mobile").value = qr.phone || byId("contact-mobile").value;
      byId("contact-telephone").value = qr.extras.find((extra) => /^\+?[\d(). -]{7,}$/.test(extra)) || byId("contact-telephone").value;
      byId("contact-website").value = qr.website || byId("contact-website").value;
      byId("contact-address").value = qr.address || byId("contact-address").value;
      if (qr.extras.length) byId("contact-notes").value = "Additional QR contact values: " + qr.extras.join("; ");
    }
    const source = [...ocrImages.values()][0];
    if (source) { byId("contact-scan-image").src = source.preview; byId("contact-scan-review").hidden = false; }
    ocrFieldSourceValues = new Map([["contact-mobile", phones[0] || ""], ["contact-telephone", phones[1] || ""]]);
    ["contact-first", "contact-last", "contact-company", "contact-job", "contact-email", "contact-mobile", "contact-telephone", "contact-website", "contact-linkedin"].forEach((id) => {
      const input = byId(id); const wrap = input.closest("div");
      let hint = wrap.querySelector(".ocr-field-confidence");
      if (!hint) { hint = document.createElement("small"); hint.className = "ocr-field-confidence"; wrap.appendChild(hint); }
      const tokens = (ocrFieldSourceValues.get(id) || input.value).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      const matches = ocrWordEvidence.filter((word) => tokens.some((token) => word.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").includes(token)));
      const score = matches.length ? matches.reduce((sum, word) => sum + word.confidence, 0) / matches.length : null;
      ocrFieldConfidence.set(id, score);
      hint.classList.remove("good", "low", "invalid");
      if (score === null) { hint.textContent = "Manual review recommended; no matching OCR confidence available."; hint.classList.add("low"); }
      else { hint.textContent = "Tesseract word confidence: " + Math.round(score) + "%"; hint.classList.add(score < 65 ? "low" : "good"); }
      const phoneInvalid = ["contact-mobile", "contact-telephone"].includes(id) && input.value && (input.value.replace(/\D/g, "").length < 7 || input.value.replace(/\D/g, "").length > 15);
      if (input.value && (!input.checkValidity() || phoneInvalid)) { hint.textContent += " · invalid format"; hint.classList.remove("good"); hint.classList.add("invalid"); }
    });
    message(byId("contact-form-message"), "OCR suggestions are editable. Verify every field before saving.", false);
  }

  function askDuplicateChoice(contact) {
    const summary = [contactName(contact), contact.company_name, contact.email].filter(Boolean).join(" · ");
    byId("contact-duplicate-summary").textContent = summary;
    byId("contact-duplicate-dialog").showModal();
    return new Promise((resolve) => { duplicateChoiceResolve = resolve; });
  }

  function finishDuplicateChoice(choice) {
    byId("contact-duplicate-dialog").close();
    const resolve = duplicateChoiceResolve; duplicateChoiceResolve = null;
    if (resolve) resolve(choice);
  }

  function renderContactPhoto() {
    const image = byId("contact-photo-preview");
    image.hidden = !contactPhotoData;
    byId("contact-photo-remove").hidden = !contactPhotoData;
    if (contactPhotoData) image.src = contactPhotoData; else image.removeAttribute("src");
  }

  function viewContact(contact) {
    byId("contact-details-name").textContent = contactName(contact);
    const body = byId("contact-details-body"); body.replaceChildren();
    if (contact.photo_data) { const photo = document.createElement("img"); photo.className = "contact-detail-photo"; photo.src = contact.photo_data; photo.alt = contactName(contact) + " profile photo"; body.appendChild(photo); }
    [["Company", contact.company_name], ["Job title", contact.job_title], ["Industry", contact.industry], ["Email", contact.email], ["Mobile", contact.phone], ["Telephone", contact.telephone], ["Website", contact.website], ["LinkedIn", contact.linkedin_url], ["Category", contact.category], ["Where we met", contact.met_at], ["Connected", contact.connected_on], ["Address", contact.business_address], ["Notes", contact.notes]].forEach(([label, value]) => {
      if (!value) return;
      const line = document.createElement("p"); const strong = document.createElement("strong"); strong.textContent = label + ": "; line.appendChild(strong);
      if (["Website", "LinkedIn"].includes(label) && /^https?:\/\//i.test(value)) { const link = document.createElement("a"); link.href = value; link.textContent = value; link.target = "_blank"; link.rel = "noopener noreferrer"; line.appendChild(link); }
      else line.appendChild(document.createTextNode(value)); body.appendChild(line);
    });
    byId("contact-details-edit").onclick = () => { byId("contact-details-dialog").close(); openContactForm(contact); };
    byId("contact-details-delete").onclick = async () => {
      if (!window.confirm("Move this contact to deleted items?")) return;
      const stamp = new Date().toISOString();
      const { error } = await client.from("card_contacts").update({ deleted_at: stamp, updated_at: stamp }).eq("id", contact.id);
      if (error) { message(byId("workspace-message"), error.message, true); return; }
      byId("contact-details-dialog").close(); await loadContacts(); message(byId("workspace-message"), "Contact deleted.", false);
    };
    byId("contact-details-dialog").showModal();
  }

  function ensureOcrLibrary() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.async = true;
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error("OCR library did not initialize."));
      script.onerror = () => reject(new Error("Could not load the OCR library. Check your connection and try again."));
      document.head.appendChild(script);
    });
  }

  function ensureQrLibrary() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"; script.async = true;
      script.onload = () => window.jsQR ? resolve(window.jsQR) : reject(new Error("QR decoder did not initialize."));
      script.onerror = () => reject(new Error("Optional QR decoder could not load."));
      document.head.appendChild(script);
    });
  }

  async function imageCanvas(source, rotate = 0, enhance = false) {
    const blob = source instanceof Blob ? source : await (await fetch(source)).blob();
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1.5, 2200 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale)); const height = Math.max(1, Math.round(bitmap.height * scale));
    const sideways = rotate % 180 !== 0;
    const canvas = document.createElement("canvas"); canvas.width = sideways ? height : width; canvas.height = sideways ? width : height;
    const context = canvas.getContext("2d", { willReadFrequently: enhance });
    context.save(); context.translate(canvas.width / 2, canvas.height / 2); context.rotate(rotate * Math.PI / 180);
    context.drawImage(bitmap, -width / 2, -height / 2, width, height); context.restore(); bitmap.close();
    if (enhance) {
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height); const data = pixels.data;
      const histogram = new Uint32Array(256); let count = 0;
      for (let i = 0; i < data.length; i += 4) { const gray = Math.round(data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114); histogram[gray]++; count++; }
      const percentile = (target) => { let sum = 0; for (let i = 0; i < histogram.length; i++) { sum += histogram[i]; if (sum >= count * target) return i; } return 255; };
      const low = percentile(.04); const high = Math.max(low + 1, percentile(.96));
      for (let i = 0; i < data.length; i += 4) {
        const gray = Math.round(data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114);
        const normalized = Math.max(0, Math.min(255, Math.round((gray - low) * 255 / (high - low))));
        data[i] = data[i + 1] = data[i + 2] = normalized;
      }
      context.putImageData(pixels, 0, 0);
    }
    return canvas;
  }

  function thresholdCanvas(source) {
    const canvas = document.createElement("canvas"); canvas.width = source.width; canvas.height = source.height;
    const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height); const data = pixels.data; const histogram = new Uint32Array(256); const total = data.length / 4;
    for (let i = 0; i < data.length; i += 4) histogram[data[i]]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * histogram[i];
    let sumBackground = 0; let weightBackground = 0; let bestVariance = -1; let threshold = 128;
    for (let value = 0; value < 256; value++) {
      weightBackground += histogram[value]; if (!weightBackground) continue;
      const weightForeground = total - weightBackground; if (!weightForeground) break;
      sumBackground += value * histogram[value];
      const meanBackground = sumBackground / weightBackground; const meanForeground = (sum - sumBackground) / weightForeground;
      const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
      if (variance > bestVariance) { bestVariance = variance; threshold = value; }
    }
    for (let i = 0; i < data.length; i += 4) { const value = data[i] >= threshold ? 255 : 0; data[i] = data[i + 1] = data[i + 2] = value; }
    context.putImageData(pixels, 0, 0); return canvas;
  }

  function imageQualityAdvisory(canvas) {
    const sample = document.createElement("canvas"); const scale = Math.min(1, 260 / Math.max(canvas.width, canvas.height));
    sample.width = Math.max(3, Math.round(canvas.width * scale)); sample.height = Math.max(3, Math.round(canvas.height * scale));
    const ctx = sample.getContext("2d", { willReadFrequently: true }); ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
    const data = ctx.getImageData(0, 0, sample.width, sample.height).data; let brightness = 0; let glare = 0; let count = data.length / 4;
    const gray = new Uint8Array(count);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) { gray[p] = Math.round(data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114); brightness += gray[p]; if (gray[p] >= 248) glare++; }
    brightness /= count; let laplacian = 0; let lapCount = 0;
    for (let y = 1; y < sample.height - 1; y++) for (let x = 1; x < sample.width - 1; x++) {
      const i = y * sample.width + x; const value = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - sample.width] - gray[i + sample.width]; laplacian += value * value; lapCount++;
    }
    const sharpness = lapCount ? laplacian / lapCount : 0; const warnings = [];
    if (brightness < 65) warnings.push("possibly too dark");
    if (glare / count > .08) warnings.push("possible glare");
    if (sharpness < 110) warnings.push("possibly blurred or soft focus");
    return warnings.length ? "Image check (heuristic): " + warnings.join(", ") + ". Retake if the text is hard to read." : "Image check: no strong blur, darkness, or glare warning detected (heuristic).";
  }

  function scoreOcrResult(data) {
    const words = (data.words || []).filter((word) => word.text && Number.isFinite(word.confidence));
    return { words, mean: words.length ? words.reduce((sum, word) => sum + word.confidence, 0) / words.length : null, text: (data.text || "").trim() };
  }

  const browserOcrProvider = {
    id: "tesseract.js",
    async createWorker(logger) {
      const provider = await ensureOcrLibrary();
      return provider.createWorker("eng", 1, { logger });
    },
    async recognize(worker, image, pageSegmentationMode) {
      await worker.setParameters({ tessedit_pageseg_mode: pageSegmentationMode, preserve_interword_spaces: "1" });
      return worker.recognize(image);
    }
  };

  async function decodeQrCodes(canvas) {
    try {
      const jsQR = await ensureQrLibrary(); const context = canvas.getContext("2d", { willReadFrequently: true });
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
      return code ? [code.data] : [];
    } catch (_) { return []; }
  }

  function parseVCardPayload(value) {
    if (!/^\s*BEGIN:VCARD/i.test(value)) return null;
    const fields = {};
    value.split(/\r?\n/).forEach((line) => {
      const colon = line.indexOf(":"); if (colon < 0) return;
      const key = line.slice(0, colon).split(";")[0].toUpperCase();
      const content = line.slice(colon + 1).replace(/\\n/gi, ", ").replace(/\\([,;\\])/g, "$1");
      if (key === "FN" || key === "N" || key === "ORG" || key === "TITLE" || key === "ADR") fields[key] = content;
      if (["EMAIL", "TEL", "URL"].includes(key)) fields[key] = [...(fields[key] || []), content];
    });
    const nameParts = fields.N ? fields.N.split(";").filter(Boolean).reverse() : (fields.FN || "").split(/\s+/);
    return { first: nameParts[0] || "", last: nameParts.slice(1).join(" "), company: fields.ORG || "", title: fields.TITLE || "", email: fields.EMAIL?.[0] || "", phone: fields.TEL?.[0] || "", website: fields.URL?.[0] || "", address: fields.ADR || "", extras: [ ...(fields.EMAIL || []).slice(1), ...(fields.TEL || []).slice(1), ...(fields.URL || []).slice(1) ] };
  }

  function normalizePhone(value, philippinesContext) {
    const compact = String(value || "").trim().replace(/[\s().-]/g, "");
    const digits = compact.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) return "";
    if (compact.startsWith("+")) return "+" + digits;
    if (compact.startsWith("00")) return "+" + digits.slice(2);
    if (philippinesContext && /^09\d{9}$/.test(digits)) return "+63" + digits.slice(1);
    if (philippinesContext && /^0[2-8]\d{7,9}$/.test(digits)) return "+63" + digits.slice(1);
    return compact;
  }

  function renderOcrImages() {
    const container = byId("ocr-image-previews"); container.replaceChildren();
    ocrImages.forEach((item, side) => {
      const tile = document.createElement("div"); tile.className = "ocr-image-tile";
      const image = document.createElement("img"); image.src = item.preview; image.alt = "Business card " + side + " preview";
      const label = document.createElement("span"); label.textContent = side === "front" ? "Front" : "Back";
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "button quiet"; remove.textContent = "Remove";
      remove.addEventListener("click", () => { if (item.objectUrl) URL.revokeObjectURL(item.objectUrl); ocrImages.delete(side); renderOcrImages(); });
      tile.append(image, label, remove); container.appendChild(tile);
    });
    byId("ocr-run").disabled = ocrImages.size === 0 || ocrRunning;
  }

  function setOcrImage(side, fileOrData) {
    const previous = ocrImages.get(side);
    if (previous?.objectUrl) URL.revokeObjectURL(previous.objectUrl);
    if (fileOrData instanceof File) {
      const objectUrl = URL.createObjectURL(fileOrData);
      ocrImages.set(side, { source: fileOrData, preview: objectUrl, objectUrl });
    } else ocrImages.set(side, { source: fileOrData, preview: fileOrData, objectUrl: null });
    byId("ocr-result").value = ""; byId("ocr-copy").disabled = true; byId("ocr-review-contact").disabled = true; renderOcrImages();
    showOcrQuality(fileOrData);
  }

  async function showOcrQuality(source) {
    byId("ocr-quality").textContent = "Checking image quality…";
    try { byId("ocr-quality").textContent = imageQualityAdvisory(await imageCanvas(source)); }
    catch (_) { byId("ocr-quality").textContent = "Image quality could not be estimated; review the original before saving."; }
  }

  function stopOcrCamera() {
    if (ocrStream) ocrStream.getTracks().forEach((track) => track.stop());
    ocrStream = null; byId("ocr-video").srcObject = null; byId("ocr-camera-panel").hidden = true;
  }

  function clearOcrSession() {
    ocrImages.forEach((item) => { if (item.objectUrl) URL.revokeObjectURL(item.objectUrl); });
    ocrImages.clear(); ocrWordEvidence = []; ocrQrContacts = []; ocrFieldConfidence.clear(); ocrFieldSourceValues.clear();
    byId("contact-scan-review").hidden = true; byId("contact-scan-image").removeAttribute("src");
    byId("ocr-result").value = ""; byId("ocr-confidence-summary").textContent = "";
    byId("ocr-qr-results").replaceChildren(); byId("ocr-qr-results").hidden = true;
    renderOcrImages();
  }

  async function closeOcrScanner() {
    ocrCancelled = true;
    stopOcrCamera();
    if (ocrWorker) { try { await ocrWorker.terminate(); } catch (_) {} ocrWorker = null; }
    clearOcrSession(); byId("ocr-scanner-dialog").close();
  }

  async function runOcr() {
    if (!ocrImages.size || ocrRunning) return;
    ocrRunning = true;
    ocrCancelled = false;
    const button = byId("ocr-run"); button.disabled = true;
    byId("ocr-cancel").hidden = false; byId("ocr-progress-wrap").hidden = false;
    byId("ocr-progress").value = 0; byId("ocr-result").value = "";
    byId("ocr-copy").disabled = true; byId("ocr-review-contact").disabled = true;
    message(byId("ocr-message"), "", false);
    try {
      if (!byId("ocr-scanner-dialog").open || ocrCancelled) return;
      if (!ocrWorker) ocrWorker = await browserOcrProvider.createWorker((event) => {
        if (event.status === "recognizing text") {
          const pct = Math.round((event.progress || 0) * 100);
          byId("ocr-progress").value = pct; byId("ocr-progress-label").textContent = "Recognizing text · " + pct + "%";
        } else byId("ocr-progress-label").textContent = event.status || "Preparing OCR…";
      });
      if (ocrCancelled || !byId("ocr-scanner-dialog").open) {
        if (ocrWorker) { try { await ocrWorker.terminate(); } catch (_) {} ocrWorker = null; }
        return;
      }
      let combined = ""; const total = ocrImages.size; let index = 0; ocrWordEvidence = []; ocrQrContacts = [];
      byId("ocr-confidence-summary").textContent = ""; byId("ocr-qr-results").replaceChildren(); byId("ocr-qr-results").hidden = true;
      for (const [side, item] of ocrImages) {
        if (ocrCancelled) return;
        byId("ocr-progress-label").textContent = "Preparing " + side + " side " + (index + 1) + " of " + total;
        const original = await imageCanvas(item.source); const enhanced = await imageCanvas(item.source, 0, true);
        const candidates = [{ canvas: original, mode: "3" }, { canvas: enhanced, mode: "6" }, { canvas: enhanced, mode: "11" }, { canvas: thresholdCanvas(enhanced), mode: "11" }];
        let best = null;
        for (const candidate of candidates) {
          if (ocrCancelled) return;
          const result = await browserOcrProvider.recognize(ocrWorker, candidate.canvas, candidate.mode); const scored = scoreOcrResult(result.data);
          if (!best || (scored.mean ?? -1) > (best.mean ?? -1)) best = { ...scored, canvas: candidate.canvas };
        }
        if (best && ((best.mean ?? 0) < 55 || original.height > original.width * 1.15)) {
          for (const rotation of [90, 180, 270]) {
            if (ocrCancelled) return;
            const rotated = await imageCanvas(item.source, rotation, true);
            const result = await browserOcrProvider.recognize(ocrWorker, rotated, "11"); const scored = scoreOcrResult(result.data);
            if ((scored.mean ?? -1) > (best.mean ?? -1)) best = { ...scored, canvas: rotated };
          }
        }
        if (best) {
          combined += (combined ? "\n\n" : "") + "--- " + side.toUpperCase() + " ---\n" + best.text;
          ocrWordEvidence.push(...best.words.map((word) => ({ text: word.text, confidence: word.confidence, bbox: word.bbox, side })));
          const codes = await decodeQrCodes(original);
          codes.forEach((payload) => {
            const vcard = parseVCardPayload(payload);
            if (vcard) { ocrQrContacts.push(vcard); combined += "\n\n--- QR VCARD ---\n" + payload; return; }
            const row = document.createElement("p"); row.appendChild(document.createTextNode("QR code (not opened): "));
            if (/^https?:\/\//i.test(payload)) { const link = document.createElement("a"); link.href = payload; link.textContent = payload; link.target = "_blank"; link.rel = "noopener noreferrer"; row.appendChild(link); }
            else row.appendChild(document.createTextNode(payload));
            byId("ocr-qr-results").appendChild(row); byId("ocr-qr-results").hidden = false;
          });
        }
        index += 1;
      }
      byId("ocr-result").value = combined;
      const confidences = ocrWordEvidence.map((word) => word.confidence).filter(Number.isFinite);
      if (confidences.length) byId("ocr-confidence-summary").textContent = "Mean recognized-word confidence: " + Math.round(confidences.reduce((sum, value) => sum + value, 0) / confidences.length) + "% (reported by Tesseract.js).";
      if (!combined.trim()) message(byId("ocr-message"), "No text was recognized. Try a sharper, brighter image.", true);
      else message(byId("ocr-message"), "Text extracted locally. Review it; nothing has been saved.", false);
      byId("ocr-progress").value = 100; byId("ocr-copy").disabled = !combined.trim();
      byId("ocr-review-contact").disabled = !combined.trim();
    } catch (error) { if (!ocrCancelled) message(byId("ocr-message"), error.message || "OCR failed. Try another image.", true); }
    finally {
      ocrRunning = false;
      byId("ocr-cancel").hidden = true; button.disabled = ocrImages.size === 0;
      if (ocrCancelled) byId("ocr-progress-wrap").hidden = true;
    }
  }

  async function loadCards() {
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const list = byId("card-list");
    list.replaceChildren();
    const { data: cards, error } = await client.from("digital_cards")
      .select("id, organization_id, employee_id, card_slug, status, created_at")
      .eq("organization_id", membership.organization.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const employeeIds = [...new Set((cards || []).map((card) => card.employee_id))];
    let employees = [];
    if (employeeIds.length) {
      const result = await client.from("employees").select("id, first_name, last_name, employee_code")
        .eq("organization_id", membership.organization.id).in("id", employeeIds);
      if (result.error) throw result.error;
      employees = result.data || [];
    }
    const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
    const profileResult = cards.length ? await client.from("digital_card_profiles")
      .select("card_id, is_published").eq("organization_id", membership.organization.id)
      .in("card_id", cards.map((item) => item.id)) : { data: [], error: null };
    if (profileResult.error) throw profileResult.error;
    const profileByCardId = new Map((profileResult.data || []).map((profile) => [profile.card_id, profile]));
    const canManage = ["owner", "admin"].includes(membership.role);
    byId("add-card-toggle").hidden = !canManage;
    const heading = document.createElement("div"); heading.className = "employee-list-heading";
    const title = document.createElement("h2"); title.textContent = "Card allocations";
    const count = document.createElement("span"); count.textContent = String(cards.length) + (cards.length === 1 ? " card" : " cards");
    heading.append(title, count); list.appendChild(heading);
    if (!cards.length) {
      const empty = document.createElement("p"); empty.className = "muted empty-state";
      empty.textContent = "No digital cards assigned yet."; list.appendChild(empty);
    } else {
      const wrap = document.createElement("div"); wrap.className = "table-wrap";
      const table = document.createElement("table");
      const thead = document.createElement("thead"); const head = document.createElement("tr");
      ["Employee", "Employee ID", "Card URL name", "Status", "Action"].forEach((label) => { const th = document.createElement("th"); th.scope = "col"; th.textContent = label; head.appendChild(th); });
      thead.appendChild(head); const tbody = document.createElement("tbody");
      cards.forEach((card) => {
        const employee = employeeById.get(card.employee_id);
        const row = document.createElement("tr");
        [employee ? [employee.first_name, employee.last_name].join(" ") : "Employee unavailable", employee ? employee.employee_code : "—", card.card_slug].forEach((value) => { const td = document.createElement("td"); td.textContent = value; row.appendChild(td); });
        const statusCell = document.createElement("td"); const badge = document.createElement("span"); badge.className = "employee-status " + card.status; badge.textContent = card.status; statusCell.appendChild(badge); row.appendChild(statusCell);
        const actionCell = document.createElement("td");
        if (canManage) {
          const profileButton = document.createElement("button"); profileButton.type = "button"; profileButton.className = "button quiet row-action";
          const profile = profileByCardId.get(card.id);
          profileButton.textContent = profile?.is_published ? "Edit profile · Published" : "Edit profile";
          profileButton.addEventListener("click", () => editPublicProfile(card, profile)); actionCell.appendChild(profileButton);
          if (profile?.is_published && card.status === "active") {
            const view = document.createElement("a"); view.className = "button quiet row-action"; view.textContent = "View";
            view.href = "Essential.html?card=" + encodeURIComponent(card.card_slug); view.target = "_blank"; view.rel = "noopener noreferrer"; actionCell.appendChild(view);
          }
          const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "button quiet row-action";
          toggle.textContent = card.status === "active" ? "Deactivate" : "Activate";
          toggle.addEventListener("click", () => setCardStatus(card, membership)); actionCell.appendChild(toggle);
        } else actionCell.textContent = "—";
        row.appendChild(actionCell); tbody.appendChild(row);
      });
      table.append(thead, tbody); wrap.appendChild(table); list.appendChild(wrap);
    }
    const { data: activeEmployees, error: employeesError } = await client.from("employees")
      .select("id, first_name, last_name, employee_code").eq("organization_id", membership.organization.id).eq("status", "active").order("last_name");
    if (employeesError) throw employeesError;
    const employeeSelect = byId("card-employee"); employeeSelect.replaceChildren();
    (activeEmployees || []).forEach((employee) => {
      const option = document.createElement("option"); option.value = employee.id;
      option.textContent = [employee.employee_code, employee.first_name, employee.last_name].join(" · "); employeeSelect.appendChild(option);
    });
    byId("add-card-toggle").disabled = !activeEmployees?.length;
    byId("add-card-toggle").title = activeEmployees?.length ? "Assign a card" : "Add an active employee before assigning a card";
  }

  async function editPublicProfile(card, existing) {
    let profile = existing;
    if (existing) {
      const result = await client.from("digital_card_profiles").select("*")
        .eq("card_id", card.id).eq("organization_id", card.organization_id).maybeSingle();
      if (result.error) { message(byId("workspace-message"), result.error.message, true); return; }
      profile = result.data;
    }
    byId("profile-card-id").value = card.id;
    byId("profile-name").value = profile?.display_name || "";
    byId("profile-job").value = profile?.job_title || "";
    byId("profile-company").value = profile?.company_name || "";
    byId("profile-email").value = profile?.public_email || "";
    byId("profile-phone").value = profile?.public_phone || "";
    byId("profile-website").value = profile?.website_url || "";
    byId("profile-bio").value = profile?.biography || "";
    profileAvatarData = profile?.avatar_data || null;
    renderProfilePicture();
    byId("profile-published").checked = Boolean(profile?.is_published);
    byId("public-profile-form").hidden = false;
    byId("profile-name").focus();
  }

  function renderProfilePicture() {
    const preview = byId("profile-picture-preview");
    const remove = byId("remove-profile-picture");
    preview.hidden = !profileAvatarData;
    remove.hidden = !profileAvatarData;
    if (profileAvatarData) preview.src = profileAvatarData;
    else preview.removeAttribute("src");
  }

  function compressProfilePicture(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) { reject(new Error("Choose a JPG, PNG, or WebP image.")); return; }
      if (file.size > 8 * 1024 * 1024) { reject(new Error("Choose an image smaller than 8 MB.")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read that image."));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("That image could not be decoded."));
        image.onload = () => {
          const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          let quality = 0.82;
          let result = canvas.toDataURL("image/jpeg", quality);
          while (result.length > 240000 && quality > 0.35) { quality -= 0.1; result = canvas.toDataURL("image/jpeg", quality); }
          if (result.length > 240000) { reject(new Error("That image is too detailed to fit. Choose a smaller image.")); return; }
          resolve(result);
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function setCardStatus(card, membership) {
    const nextStatus = card.status === "active" ? "inactive" : "active";
    message(byId("workspace-message"), "", false);
    const { error } = await client.from("digital_cards").update({ status: nextStatus })
      .eq("id", card.id).eq("organization_id", membership.organization.id);
    if (error) { message(byId("workspace-message"), error.message, true); return; }
    await loadCards();
    message(byId("workspace-message"), "Card " + (nextStatus === "active" ? "activated." : "deactivated."), false);
  }

  function editEmployee(employee) {
    byId("employee-form-title").textContent = "Edit employee";
    byId("save-employee").textContent = "Save changes";
    byId("employee-record-id").value = employee.id;
    byId("employee-code").value = employee.employee_code;
    byId("employee-first").value = employee.first_name;
    byId("employee-last").value = employee.last_name;
    byId("employee-title").value = employee.job_title || "";
    byId("employee-email").value = employee.company_email || "";
    byId("employee-status").value = employee.status;
    byId("employee-form").hidden = false;
    byId("employee-code").focus();
  }

  function resetEmployeeForm() {
    byId("employee-form").reset();
    byId("employee-record-id").value = "";
    byId("employee-form-title").textContent = "Add employee";
    byId("save-employee").textContent = "Save employee";
    byId("employee-form").hidden = true;
  }

  byId("signin-tab").addEventListener("click", () => setAuthMode("signin"));
  byId("signup-tab").addEventListener("click", () => setAuthMode("signup"));
  function setAuthMode(mode) {
    authMode = mode;
    const signup = mode === "signup";
    byId("signin-tab").classList.toggle("active", !signup);
    byId("signup-tab").classList.toggle("active", signup);
    byId("signin-tab").setAttribute("aria-selected", String(!signup));
    byId("signup-tab").setAttribute("aria-selected", String(signup));
    byId("auth-submit").textContent = signup ? "Create account" : "Sign in";
    byId("password").autocomplete = signup ? "new-password" : "current-password";
    message(byId("auth-message"), "", false);
  }

  byId("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = byId("auth-submit");
    submit.disabled = true;
    message(byId("auth-message"), "", false);
    const email = byId("email").value.trim();
    const password = byId("password").value;
    try {
      const result = authMode === "signup"
        ? await client.auth.signUp({ email, password })
        : await client.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (authMode === "signup" && !result.data.session) {
        message(byId("auth-message"), "Account created. Check your email to confirm it, then sign in.", false);
      } else if (result.data.user) {
        await loadWorkspace(result.data.user);
      }
    } catch (error) {
      message(byId("auth-message"), error.message || "Unable to authenticate.", true);
    } finally {
      submit.disabled = false;
    }
  });

  byId("org-name").addEventListener("input", () => {
    if (!byId("org-slug").dataset.edited) byId("org-slug").value = slugify(byId("org-name").value);
  });
  byId("org-slug").addEventListener("input", (event) => {
    event.target.dataset.edited = "true";
    event.target.value = slugify(event.target.value);
  });
  byId("org-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const { data, error } = await client.rpc("create_organization", {
        org_name: byId("org-name").value.trim(), org_slug: byId("org-slug").value
      });
      if (error) throw error;
      if (!data) throw new Error("Organization was not created.");
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      await loadWorkspace(authData.user);
      byId("org-select").value = data;
      renderOrganization();
    } catch (error) {
      message(byId("workspace-message"), error.message || "Unable to create organization.", true);
    } finally {
      button.disabled = false;
    }
  });
  byId("org-select").addEventListener("change", renderOrganization);
  byId("overview-nav").addEventListener("click", () => showView("overview"));
  byId("employees-nav").addEventListener("click", () => showView("employees"));
  byId("cards-nav").addEventListener("click", () => showView("cards"));
  byId("contacts-nav").addEventListener("click", () => showView("contacts"));
  byId("add-contact").addEventListener("click", () => byId("contact-method-dialog").showModal());
  byId("manual-contact-choice").addEventListener("click", () => { byId("contact-method-dialog").close(); openContactForm(null); });
  byId("scan-contact-choice").addEventListener("click", () => {
    byId("contact-method-dialog").close(); byId("ocr-message").textContent = "";
    byId("ocr-scanner-dialog").showModal();
  });
  byId("contact-method-cancel").addEventListener("click", () => byId("contact-method-dialog").close());
  byId("ocr-close").addEventListener("click", closeOcrScanner);
  byId("ocr-done").addEventListener("click", closeOcrScanner);
  byId("ocr-file").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0]; event.target.value = ""; if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { message(byId("ocr-message"), "Choose a JPG, PNG, or WebP image.", true); return; }
    if (file.size > 10 * 1024 * 1024) { message(byId("ocr-message"), "Choose an image smaller than 10 MB.", true); return; }
    try {
      if (window.createImageBitmap) {
        const bitmap = await createImageBitmap(file);
        const valid = bitmap.width >= 300 && bitmap.height >= 150; bitmap.close();
        if (!valid) { message(byId("ocr-message"), "Image resolution is low. Choose a clearer image at least 300 × 150 pixels.", true); return; }
      }
      setOcrImage(byId("ocr-side").value, file); message(byId("ocr-message"), "Image ready. You can add the other side too.", false);
    } catch (_) { message(byId("ocr-message"), "Could not read this image. Try another file.", true); }
  });
  byId("ocr-camera-start").addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia) { message(byId("ocr-message"), "Camera access is unavailable. Upload an image instead.", true); return; }
    try {
      ocrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      byId("ocr-video").srcObject = ocrStream; byId("ocr-camera-panel").hidden = false;
      await byId("ocr-video").play();
    } catch (_) { stopOcrCamera(); message(byId("ocr-message"), "Camera access was denied or unavailable. You can upload an image instead.", true); }
  });
  byId("ocr-camera-capture").addEventListener("click", () => {
    const video = byId("ocr-video"); if (!video.videoWidth) return;
    const scale = Math.min(1, 1800 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas"); canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    setOcrImage(byId("ocr-side").value, canvas.toDataURL("image/jpeg", 0.88));
    message(byId("ocr-message"), "Captured " + byId("ocr-side").value + " side. Retake by capturing again or remove the preview.", false);
  });
  byId("ocr-camera-stop").addEventListener("click", stopOcrCamera);
  byId("ocr-run").addEventListener("click", runOcr);
  byId("ocr-cancel").addEventListener("click", async () => {
    ocrCancelled = true;
    byId("ocr-cancel").hidden = true; byId("ocr-progress-label").textContent = "Cancelling…";
    if (ocrWorker) { try { await ocrWorker.terminate(); } catch (_) {} ocrWorker = null; }
    byId("ocr-run").disabled = true; byId("ocr-progress-wrap").hidden = true;
  });
  byId("ocr-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(byId("ocr-result").value); message(byId("ocr-message"), "Extracted text copied.", false); }
    catch (_) { message(byId("ocr-message"), "Clipboard access unavailable. Select and copy the text manually.", true); }
  });
  byId("ocr-review-contact").addEventListener("click", () => {
    const raw = byId("ocr-result").value.trim(); if (!raw) return;
    byId("ocr-scanner-dialog").close(); prefillContactFromOcr(raw);
  });
  byId("contact-scan-rescan").addEventListener("click", () => {
    byId("contact-editor-dialog").close(); byId("ocr-scanner-dialog").showModal();
  });
  byId("duplicate-view").addEventListener("click", () => finishDuplicateChoice("view"));
  byId("duplicate-update").addEventListener("click", () => finishDuplicateChoice("update"));
  byId("duplicate-separate").addEventListener("click", () => finishDuplicateChoice("separate"));
  byId("duplicate-cancel").addEventListener("click", () => finishDuplicateChoice("cancel"));
  byId("contact-duplicate-dialog").addEventListener("cancel", (event) => { event.preventDefault(); finishDuplicateChoice("cancel"); });
  byId("contact-editor-close").addEventListener("click", () => { byId("contact-editor-dialog").close(); clearOcrSession(); });
  byId("contact-photo").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0]; if (!file) return;
    try { contactPhotoData = await compressProfilePicture(file); renderContactPhoto(); message(byId("contact-form-message"), "Photo ready. Save to store it.", false); }
    catch (error) { event.target.value = ""; message(byId("contact-form-message"), error.message, true); }
  });
  byId("contact-photo-remove").addEventListener("click", () => { contactPhotoData = null; byId("contact-photo").value = ""; renderContactPhoto(); });
  byId("contact-editor-cancel").addEventListener("click", () => { byId("contact-editor-dialog").close(); clearOcrSession(); });
  byId("contact-details-close").addEventListener("click", () => byId("contact-details-dialog").close());
  byId("contact-editor-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const first = byId("contact-first").value.trim();
    const middle = byId("contact-middle").value.trim();
    const last = byId("contact-last").value.trim();
    const email = byId("contact-email").value.trim().toLowerCase();
    const mobile = byId("contact-mobile").value.trim();
    if (!email && !mobile && !byId("contact-telephone").value.trim()) {
      message(byId("contact-form-message"), "Add at least one email or phone number.", true); return;
    }
    const save = byId("contact-save"); save.disabled = true;
    message(byId("contact-form-message"), "", false);
    try {
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError || !authData.user) throw authError || new Error("Sign in again to save this contact.");
      let id = byId("contact-record-id").value;
      let existingContact = id ? contactsCache.find((item) => item.id === id) : null;
      let row = {
        owner_id: existingContact?.owner_id || authData.user.id,
        organization_id: membership.organization.id,
        card_id: existingContact?.card_id || null,
        first_name: first, middle_name: middle, last_name: last,
        full_name: [first, middle, last].filter(Boolean).join(" "),
        photo_data: contactPhotoData,
        company_name: byId("contact-company").value.trim(),
        job_title: byId("contact-job").value.trim(), industry: byId("contact-industry").value.trim(),
        phone: mobile || null, telephone: byId("contact-telephone").value.trim(),
        email: email || null, website: byId("contact-website").value.trim(),
        linkedin_url: byId("contact-linkedin").value.trim(), business_address: byId("contact-address").value.trim(),
        category: byId("contact-category").value, met_at: byId("contact-met-at").value.trim(),
        connected_on: byId("contact-connected-on").value || null, notes: byId("contact-notes").value.trim(),
        is_favorite: byId("contact-favorite").checked, source: existingContact?.source || "manual_entry", contact_type: existingContact?.contact_type || "lead",
        updated_at: new Date().toISOString()
      };
      if (!id) {
        const { data: savedContacts, error: duplicateCheckError } = await client.from("card_contacts").select("*")
          .eq("organization_id", membership.organization.id).is("deleted_at", null);
        if (duplicateCheckError) throw duplicateCheckError;
        contactsCache = savedContacts || [];
        const normalizedPhone = (value) => String(value || "").replace(/\D/g, "");
        const candidateName = row.full_name.trim().toLowerCase();
        const candidateCompany = row.company_name.trim().toLowerCase();
        const duplicate = contactsCache.find((item) =>
          (row.email && item.email && row.email.toLowerCase() === item.email.toLowerCase()) ||
          (normalizedPhone(row.phone || row.telephone) && [item.phone, item.telephone].some((phone) => normalizedPhone(phone) === normalizedPhone(row.phone || row.telephone))) ||
          (candidateName && candidateCompany && contactName(item).trim().toLowerCase() === candidateName && String(item.company_name || "").trim().toLowerCase() === candidateCompany)
        );
        if (duplicate) {
          const choice = await askDuplicateChoice(duplicate);
          if (choice === "cancel" || choice === "view") {
            if (choice === "view") viewContact(duplicate);
            return;
          }
          if (choice === "update") {
            id = duplicate.id; existingContact = duplicate;
            row = { ...duplicate, ...Object.fromEntries(Object.entries(row).filter(([, value]) => value !== "" && value !== null)) };
          }
        }
      }
      const request = id
        ? client.from("card_contacts").update(row).eq("id", id).select("id").maybeSingle()
        : client.from("card_contacts").insert(row).select("id").single();
      const result = await request;
      if (result.error) throw result.error;
      if (!result.data) throw new Error("You don’t have permission to update this contact.");
      byId("contact-editor-dialog").close(); clearOcrSession(); await loadContacts();
      message(byId("workspace-message"), id ? "Contact updated." : "Contact added.", false);
    } catch (error) { message(byId("contact-form-message"), error.message || "Could not save the contact.", true); }
    finally { save.disabled = false; }
  });
  byId("add-employee-toggle").addEventListener("click", () => { byId("employee-form").hidden = false; byId("employee-code").focus(); });
  byId("cancel-employee").addEventListener("click", resetEmployeeForm);
  byId("employee-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    message(byId("workspace-message"), "", false);
    try {
      const row = {
        organization_id: membership.organization.id,
        employee_code: byId("employee-code").value.trim(),
        first_name: byId("employee-first").value.trim(),
        last_name: byId("employee-last").value.trim(),
        job_title: byId("employee-title").value.trim() || null,
        company_email: byId("employee-email").value.trim() || null,
        status: byId("employee-status").value
      };
      const recordId = byId("employee-record-id").value;
      const { error } = recordId
        ? await client.from("employees").update(row).eq("id", recordId).eq("organization_id", membership.organization.id)
        : await client.from("employees").insert(row);
      if (error) throw error;
      resetEmployeeForm();
      await loadEmployees();
      message(byId("workspace-message"), recordId ? "Employee updated." : "Employee added.", false);
    } catch (error) {
      message(byId("workspace-message"), error.message || "Unable to save employee.", true);
    } finally { submit.disabled = false; }
  });
  byId("add-card-toggle").addEventListener("click", () => { byId("card-form").hidden = false; byId("card-slug").focus(); });
  byId("cancel-card").addEventListener("click", () => { byId("card-form").reset(); byId("card-form").hidden = true; });
  byId("cancel-profile").addEventListener("click", () => { byId("public-profile-form").reset(); byId("public-profile-form").hidden = true; });
  byId("profile-picture").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try { profileAvatarData = await compressProfilePicture(file); renderProfilePicture(); message(byId("workspace-message"), "Picture ready. Save the profile to store it.", false); }
    catch (error) { event.target.value = ""; message(byId("workspace-message"), error.message, true); }
  });
  byId("remove-profile-picture").addEventListener("click", () => { profileAvatarData = null; byId("profile-picture").value = ""; renderProfilePicture(); });
  byId("card-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true;
    message(byId("workspace-message"), "", false);
    try {
      const { error } = await client.from("digital_cards").insert({
        organization_id: membership.organization.id,
        employee_id: byId("card-employee").value,
        card_slug: byId("card-slug").value.trim().toLowerCase()
      });
      if (error) throw error;
      byId("card-form").reset(); byId("card-form").hidden = true;
      await loadCards(); message(byId("workspace-message"), "Digital card assigned.", false);
    } catch (error) { message(byId("workspace-message"), error.message || "Unable to assign card.", true); }
    finally { submit.disabled = false; }
  });
  byId("public-profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const membership = memberships.find((item) => item.organization.id === byId("org-select").value);
    if (!membership) return;
    const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true;
    try {
      const { error } = await client.from("digital_card_profiles").upsert({
        organization_id: membership.organization.id,
        card_id: byId("profile-card-id").value,
        display_name: byId("profile-name").value.trim(),
        job_title: byId("profile-job").value.trim(),
        company_name: byId("profile-company").value.trim(),
        biography: byId("profile-bio").value.trim(),
        avatar_data: profileAvatarData,
        public_email: byId("profile-email").value.trim(),
        public_phone: byId("profile-phone").value.trim(),
        website_url: byId("profile-website").value.trim(),
        is_published: byId("profile-published").checked,
        updated_at: new Date().toISOString()
      }, { onConflict: "card_id" });
      if (error) throw error;
      byId("public-profile-form").reset(); byId("public-profile-form").hidden = true;
      await loadCards(); message(byId("workspace-message"), "Public profile saved.", false);
    } catch (error) { message(byId("workspace-message"), error.message || "Unable to save profile.", true); }
    finally { submit.disabled = false; }
  });
  byId("signout").addEventListener("click", async () => {
    const { error } = await client.auth.signOut();
    if (error) message(byId("workspace-message"), error.message, true);
    else { memberships = []; showAuth(); }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) showAuth();
    else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
      // Session bootstrap is handled below; avoid duplicate concurrent fetches here.
    }
  });
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    if (!data.session) showAuth();
    else return loadWorkspace(data.session.user);
  }).catch((error) => {
    showAuth();
    message(byId("auth-message"), error.message || "Could not load your session.", true);
  });
})();
