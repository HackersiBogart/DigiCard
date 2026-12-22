(function () {
  "use strict";
  const projectUrl = "https://hcefpqlcrxyjapcevqek.supabase.co";
  const publishableKey = "sb_publishable_GnQ0ujMEu4DR3zEkTWCQXA_DFdmtB5f";
  const loading = document.getElementById("card-loading");
  const card = document.getElementById("public-card");
  const essentialTemplate = !loading && !card && Boolean(document.querySelector(".featured-name h1"));
  function showUnavailable(text) { if (loading) loading.textContent = text; }
  function addContact(label, href, value) {
    if (!value) return;
    const link = document.createElement("a"); link.href = href; link.textContent = label + " · " + value;
    if (href.startsWith("https://")) { link.target = "_blank"; link.rel = "noopener noreferrer"; }
    document.getElementById("card-contacts").appendChild(link);
  }
  async function init() {
    if (location.protocol === "file:") { showUnavailable("Open this card from a web server, not directly as a file."); return; }
    if (!window.supabase) { showUnavailable("The card service could not load. Please try again later."); return; }
    const params = new URLSearchParams(location.search);
    const slug = params.get(essentialTemplate ? "card" : "slug") || "";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) { showUnavailable("This digital card is unavailable."); return; }
    const client = window.supabase.createClient(projectUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await client.rpc("get_published_card_by_slug", { target_slug: slug });
    const profile = result.data && result.data[0];
    if (result.error || !profile) { showUnavailable("This digital card is not available."); return; }
    const data = profile;
    if (essentialTemplate) {
      if (!window.DigitalCardProfile) return;
      const defaults = window.DigitalCardProfile.defaults;
      window.DigitalCardProfile.render(Object.assign({}, defaults, {
        name: data.display_name,
        title: data.job_title,
        company: data.company_name,
        bio: data.biography,
        email: data.public_email,
        phone: data.public_phone,
        website: data.website_url,
        photo: data.avatar_data || defaults.photo
      }));
      const dialog = document.getElementById("contact-capture-dialog");
      const form = document.getElementById("contact-capture-form");
      if (dialog && form) {
        const close = () => dialog.close();
        document.getElementById("contact-capture-close").addEventListener("click", close);
        window.setTimeout(() => { if (!dialog.open) dialog.showModal(); }, 500);
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const submit = document.getElementById("contact-capture-submit");
          const status = document.getElementById("contact-capture-message");
          submit.disabled = true; status.textContent = ""; status.classList.remove("error");
          try {
            const { error } = await client.rpc("submit_card_contact", {
              target_slug: slug,
              submitted_name: document.getElementById("visitor-name").value.trim(),
              submitted_company: document.getElementById("visitor-company").value.trim(),
              submitted_email: document.getElementById("visitor-email").value.trim(),
              submitted_phone: document.getElementById("visitor-phone").value.trim(),
              submitted_type: "lead",
              consent: document.getElementById("visitor-consent").checked,
              honeypot: document.getElementById("visitor-company-site").value
            });
            if (error) throw error;
            status.textContent = "Your contact details were saved for the card holder.";
            form.reset();
            window.setTimeout(close, 900);
          } catch (error) {
            status.textContent = error.message || "Could not save your contact details. Please try again.";
            status.classList.add("error");
          } finally { submit.disabled = false; }
        });
      }
      return;
    }
    document.title = data.display_name + (data.company_name ? " | " + data.company_name : " | VCON");
    document.getElementById("card-name").textContent = data.display_name;
    document.getElementById("card-title").textContent = data.job_title;
    document.getElementById("card-company").textContent = data.company_name;
    document.getElementById("card-company").hidden = !data.company_name;
    document.getElementById("card-bio").textContent = data.biography;
    document.getElementById("card-bio").hidden = !data.biography;
    const avatar = document.getElementById("card-avatar");
    if (data.avatar_data) { const image = document.createElement("img"); image.src = data.avatar_data; image.alt = data.display_name + " profile picture"; avatar.replaceChildren(image); }
    else avatar.textContent = data.display_name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
    addContact("Email", "mailto:" + data.public_email, data.public_email);
    addContact("Call", "tel:" + data.public_phone.replace(/[^+\d]/g, ""), data.public_phone);
    if (data.website_url) {
      try {
        const url = new URL(data.website_url);
        if (url.protocol === "https:" || url.protocol === "http:") addContact("Website", url.href, url.hostname);
      } catch (_) { /* Invalid optional website is omitted from the public card. */ }
    }
    loading.hidden = true; card.hidden = false;
  }
  init().catch(() => showUnavailable("This digital card is not available."));
})();
