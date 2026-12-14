(function () {
  "use strict";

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
    byId("metric-org").textContent = current.organization.name;
    byId("metric-role").textContent = current.role;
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
