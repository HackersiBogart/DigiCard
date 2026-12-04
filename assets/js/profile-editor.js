(function () {
  "use strict";

  const api = window.DigitalCardProfile;
  const form = document.getElementById("profile-form");
  if (!api || !form) return;

  const stateLabel = document.getElementById("save-state");
  const notice = document.getElementById("editor-notice");
  const preview = document.getElementById("card-preview");
  let savedProfile;
  let draft;
  let saving = false;
  let previewResizeTimer;
  let photoUploadSequence = 0;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeId(prefix) {
    const suffix = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    return prefix + "-" + suffix;
  }

  function showNotice(message, kind) {
    notice.hidden = !message;
    notice.className = "editor-note" + (kind ? " is-" + kind : "");
    notice.textContent = message;
  }

  function setError(id, message) {
    const element = document.getElementById(id);
    if (element) element.textContent = message || "";
  }

  function getCurrentProfile() {
    const profile = clone(draft);
    ["name", "title", "company", "location", "phone", "email", "website", "bio"].forEach(function (key) {
      const input = document.getElementById(key);
      profile[key] = input.value.trim();
    });
    profile.primary = document.getElementById("primary").value;
    profile.secondary = document.getElementById("secondary").value;
    profile.text = document.getElementById("text").value;
    profile.background = document.getElementById("background").value;
    const themeInput = form.querySelector('input[name="theme"]:checked');
    profile.theme = themeInput ? themeInput.value : "classic";
    return api.normalize(profile);
  }

  function updateOverview(profile) {
    document.getElementById("overview-name").textContent = profile.name;
    document.getElementById("overview-role").textContent = [profile.title, profile.company].filter(Boolean).join(" · ");
    document.getElementById("overview-monogram").textContent = profile.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(function (part) { return part.charAt(0).toUpperCase(); })
      .join("");
    document.getElementById("photo-preview").src = profile.photo || "assets/images/favicon.png";
    document.getElementById("photo-preview").alt = profile.photo ? "Profile photo preview" : "No profile photo selected";
  }

  function updateColorLabels() {
    ["primary", "secondary", "text"].forEach(function (key) {
      document.getElementById(key + "-value").textContent = document.getElementById(key).value.toUpperCase();
    });
  }

  function updateState() {
    draft = getCurrentProfile();
    updateOverview(draft);
    updateColorLabels();
    renderAllLists();
    updateSaveState();
    sendPreview();
  }

  function updateSaveState() {
    const changed = JSON.stringify(draft) !== JSON.stringify(savedProfile);
    stateLabel.textContent = saving ? "Saving…" : changed ? "Unsaved changes" : "All changes saved";
    stateLabel.className = "save-state" + (changed ? " is-dirty" : "") + (saving ? " is-saving" : "");
    ["discard-changes", "discard-changes-bottom"].forEach(function (id) {
      document.getElementById(id).disabled = !changed || saving;
    });
    ["save-changes", "save-changes-bottom"].forEach(function (id) {
      const button = document.getElementById(id);
      button.disabled = saving;
      if (id === "save-changes") button.innerHTML = saving ? "Saving…" : '<i class="uil uil-check"></i> Save changes';
      if (id === "save-changes-bottom") button.textContent = saving ? "Saving…" : "Save changes";
    });
  }

  function sendPreview() {
    if (!preview.contentWindow) return;
    preview.contentWindow.postMessage({
      type: "digital-card-preview",
      profile: draft
    }, window.location.origin);
    window.clearTimeout(previewResizeTimer);
    previewResizeTimer = window.setTimeout(function () {
      try {
        const previewDocument = preview.contentDocument;
        if (!previewDocument || !previewDocument.body.classList.contains("card-preview-mode")) return;
        const contentHeight = Math.max(
          previewDocument.documentElement.scrollHeight,
          previewDocument.body.scrollHeight
        );
        preview.style.height = Math.min(4000, Math.max(600, contentHeight + 8)) + "px";
      } catch (error) {
        console.error("Could not resize the live card preview:", error);
      }
    }, 80);
  }

  function populateFields(profile) {
    ["name", "title", "company", "location", "phone", "email", "website", "bio"].forEach(function (key) {
      document.getElementById(key).value = profile[key] || "";
    });
    ["primary", "secondary", "text"].forEach(function (key) {
      document.getElementById(key).value = profile[key];
    });
    document.getElementById("background").value = profile.background;
    const selectedTheme = form.querySelector('input[name="theme"][value="' + profile.theme + '"]');
    (selectedTheme || form.querySelector('input[name="theme"][value="custom"]')).checked = true;
    updateColorLabels();
    updateOverview(profile);
    renderAllLists();
  }

  function itemRow(item, index, kind, title, detail, icon, image) {
    const row = document.createElement("li");
    row.className = "item-row";
    row.dataset.kind = kind;
    row.dataset.index = String(index);
    if (image) {
      const thumbnail = document.createElement("img");
      thumbnail.className = "media-thumb";
      thumbnail.src = image;
      thumbnail.alt = "";
      row.appendChild(thumbnail);
    } else {
      const glyph = document.createElement("i");
      glyph.className = icon || "uil uil-link";
      glyph.setAttribute("aria-hidden", "true");
      row.appendChild(glyph);
    }

    const copy = document.createElement("span");
    copy.className = "item-copy";
    const strong = document.createElement("strong");
    strong.textContent = title;
    const subline = document.createElement("span");
    subline.textContent = detail;
    copy.append(strong, subline);
    row.appendChild(copy);

    const tools = document.createElement("span");
    tools.className = "item-tools";
    const actions = [
      { action: "up", label: "Move up", icon: "uil uil-angle-up", disabled: index === 0 },
      { action: "down", label: "Move down", icon: "uil uil-angle-down", disabled: index === draft[kind].length - 1 },
      { action: "remove", label: "Remove", icon: "uil uil-trash-alt", className: "remove-item" }
    ];
    if (kind === "gallery") {
      actions.unshift({ action: "replace", label: "Replace photo", icon: "uil uil-image-edit" });
      const replaceInput = document.createElement("input");
      replaceInput.type = "file";
      replaceInput.accept = "image/jpeg,image/png,image/webp";
      replaceInput.hidden = true;
      replaceInput.className = "replace-image-input";
      row.appendChild(replaceInput);
    }
    actions.forEach(function (tool) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = tool.action;
      button.setAttribute("aria-label", tool.label + " " + title);
      button.disabled = Boolean(tool.disabled);
      if (tool.className) button.className = tool.className;
      const glyph = document.createElement("i");
      glyph.className = tool.icon;
      button.appendChild(glyph);
      tools.appendChild(button);
    });
    row.appendChild(tools);
    return row;
  }

  function renderAllLists() {
    const socialList = document.getElementById("social-list");
    socialList.replaceChildren();
    draft.social.forEach(function (item, index) {
      const metadata = api.socialPlatforms[item.platform];
      socialList.appendChild(itemRow(item, index, "social", item.platform, item.value, "uil " + metadata.icon));
    });

    const galleryList = document.getElementById("gallery-list");
    galleryList.replaceChildren();
    draft.gallery.forEach(function (item, index) {
      galleryList.appendChild(itemRow(item, index, "gallery", item.caption || "Gallery photo", "Photo " + (index + 1), "", item.src));
    });

    const linksList = document.getElementById("links-list");
    linksList.replaceChildren();
    draft.links.forEach(function (item, index) {
      linksList.appendChild(itemRow(item, index, "links", item.title, item.url, item.icon));
    });

    const videosList = document.getElementById("videos-list");
    videosList.replaceChildren();
    draft.videos.forEach(function (item, index) {
      videosList.appendChild(itemRow(item, index, "videos", item.title, item.url, "uil uil-play-circle"));
    });
  }

  function fileToImageData(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
        reject(new Error("Choose a JPG, PNG, or WebP image."));
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        reject(new Error("Choose an image smaller than 8 MB."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error("The selected image could not be read.")); };
      reader.onload = function () {
        const image = new Image();
        image.onerror = function () { reject(new Error("The selected image could not be decoded.")); };
        image.onload = function () {
          if (image.naturalWidth * image.naturalHeight > 40000000) {
            reject(new Error("Choose an image with fewer than 40 megapixels."));
            return;
          }
          const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext("2d");
          if (!context) {
            reject(new Error("Image processing is unavailable in this browser."));
            return;
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          let data = canvas.toDataURL("image/jpeg", 0.78);
          let attempts = 0;
          while (data.length > 220000 && attempts < 6) {
            canvas.width = Math.max(1, Math.round(canvas.width * 0.78));
            canvas.height = Math.max(1, Math.round(canvas.height * 0.78));
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            data = canvas.toDataURL("image/jpeg", 0.68);
            attempts += 1;
          }
          if (data.length > 250000) {
            reject(new Error("This image is too detailed to store locally. Try a smaller image."));
            return;
          }
          resolve(data);
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function normalizeSocialValue(platform, rawValue) {
    const value = rawValue.trim();
    if (!value) return "";
    const url = api.validateUrl(value);
    if (url && (/^https?:\/\//i.test(value) || /^www\./i.test(value))) return url;
    const knownDomains = {
      Facebook: ["facebook.com"],
      LinkedIn: ["linkedin.com"],
      Instagram: ["instagram.com"],
      TikTok: ["tiktok.com"],
      X: ["x.com", "twitter.com"],
      YouTube: ["youtube.com", "youtu.be"],
      Messenger: ["m.me", "facebook.com"],
      WhatsApp: ["wa.me", "whatsapp.com"],
      Telegram: ["t.me", "telegram.me"]
    };
    if (url && knownDomains[platform].some(function (domain) {
      const hostname = new URL(url).hostname.replace(/^www\./, "");
      return hostname === domain;
    })) return url;
    const metadata = api.socialPlatforms[platform];
    return metadata ? api.validateUrl(metadata.base + value.replace(/^@/, "")) : "";
  }

  function addSocial() {
    const platform = document.getElementById("social-platform").value;
    const value = normalizeSocialValue(platform, document.getElementById("social-value").value);
    if (!value) {
      setError("social-error", "Enter a valid profile URL or username.");
      return;
    }
    if (draft.social.some(function (item) { return item.platform === platform; })) {
      setError("social-error", "That platform is already on your card. Remove it first to replace it.");
      return;
    }
    if (draft.social.length >= 9) {
      setError("social-error", "You can add up to nine social profiles.");
      return;
    }
    draft.social.push({ id: makeId("social"), platform: platform, value: value });
    document.getElementById("social-value").value = "";
    setError("social-error", "");
    updateState();
  }

  function addGallery() {
    const input = document.getElementById("gallery-image");
    const file = input.files[0];
    if (!file) {
      setError("gallery-error", "Choose a photo to add.");
      return;
    }
    if (draft.gallery.length >= 6) {
      setError("gallery-error", "You can add up to six photos.");
      return;
    }
    const addButton = document.getElementById("add-gallery");
    addButton.disabled = true;
    fileToImageData(file).then(function (src) {
      draft.gallery.push({
        id: makeId("photo"),
        src: src,
        caption: document.getElementById("gallery-caption").value.trim()
      });
      input.value = "";
      document.getElementById("gallery-caption").value = "";
      setError("gallery-error", "");
      updateState();
    }).catch(function (error) {
      setError("gallery-error", error.message);
    }).finally(function () {
      addButton.disabled = false;
    });
  }

  function addLink() {
    const title = document.getElementById("link-title").value.trim();
    const rawUrl = document.getElementById("link-url").value.trim();
    const url = api.validateUrl(rawUrl);
    if (!title || !url) {
      setError("link-error", "Add a link title and a valid HTTP or HTTPS URL.");
      return;
    }
    if (draft.links.length >= 12) {
      setError("link-error", "You can add up to twelve custom links.");
      return;
    }
    let icon = document.getElementById("link-icon").value.trim();
    if (icon && !icon.startsWith("uil ")) icon = "uil uil-" + icon.replace(/^uil-/, "");
    if (icon && !/^uil uil-[a-z0-9-]{1,40}$/.test(icon)) {
      setError("link-error", "Use an icon name such as “uil uil-link”.");
      return;
    }
    draft.links.push({
      id: makeId("link"),
      title: title,
      url: url,
      description: document.getElementById("link-description").value.trim(),
      icon: icon || "uil uil-link",
      thumbnail: ""
    });
    ["link-title", "link-url", "link-description", "link-icon"].forEach(function (id) {
      document.getElementById(id).value = "";
    });
    setError("link-error", "");
    updateState();
  }

  function addVideo() {
    const title = document.getElementById("video-title").value.trim();
    const url = api.validateUrl(document.getElementById("video-url").value.trim());
    const embedUrl = api.videoEmbedUrl(url);
    if (!title || !embedUrl) {
      setError("video-error", "Add a title and a valid YouTube or Vimeo video URL.");
      return;
    }
    if (draft.videos.length >= 12) {
      setError("video-error", "You can add up to twelve videos.");
      return;
    }
    draft.videos.push({
      id: makeId("video"),
      title: title,
      url: url,
      embedUrl: embedUrl,
      description: document.getElementById("video-description").value.trim()
    });
    ["video-title", "video-url", "video-description"].forEach(function (id) {
      document.getElementById(id).value = "";
    });
    setError("video-error", "");
    updateState();
  }

  function handleListAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const row = button.closest(".item-row");
    const kind = row.dataset.kind;
    const index = Number(row.dataset.index);
    if (!Array.isArray(draft[kind]) || !draft[kind][index]) return;
    if (button.dataset.action === "replace" && kind === "gallery") {
      row.querySelector(".replace-image-input").click();
      return;
    }
    if (button.dataset.action === "remove") {
      draft[kind].splice(index, 1);
    } else {
      const destination = index + (button.dataset.action === "up" ? -1 : 1);
      if (destination < 0 || destination >= draft[kind].length) return;
      const current = draft[kind][index];
      draft[kind][index] = draft[kind][destination];
      draft[kind][destination] = current;
    }
    updateState();
  }

  function restoreDraft() {
    if (JSON.stringify(draft) !== JSON.stringify(savedProfile) && !window.confirm("Discard all unsaved changes?")) return;
    draft = clone(savedProfile);
    populateFields(draft);
    showNotice("", "");
    updateState();
  }

  function validateBeforeSave() {
    const nameInput = document.getElementById("name");
    const emailInput = document.getElementById("email");
    const websiteInput = document.getElementById("website");
    nameInput.setCustomValidity(nameInput.value.trim() ? "" : "Enter your name.");
    emailInput.setCustomValidity(emailInput.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim()) ? "Enter a valid email address." : "");
    websiteInput.setCustomValidity(websiteInput.value.trim() && !api.validateUrl(websiteInput.value.trim()) ? "Enter a valid HTTP or HTTPS website URL." : "");
    const valid = form.reportValidity();
    nameInput.setCustomValidity("");
    emailInput.setCustomValidity("");
    websiteInput.setCustomValidity("");
    return valid;
  }

  function saveChanges() {
    if (saving || !validateBeforeSave()) return;
    draft = getCurrentProfile();
    saving = true;
    showNotice("", "");
    updateSaveState();
    window.setTimeout(function () {
      try {
        savedProfile = api.save(draft);
        draft = clone(savedProfile);
        populateFields(draft);
        showNotice("Your card has been saved in this browser.", "success");
      } catch (error) {
        console.error("Could not save the digital card profile:", error);
        showNotice("Could not save your card. Browser storage may be unavailable or full. Remove large photos and try again.", "error");
        stateLabel.textContent = "Save failed";
        stateLabel.className = "save-state is-error";
      } finally {
        saving = false;
        updateSaveState();
        sendPreview();
      }
    }, 120);
  }

  function initialize() {
    try {
      savedProfile = api.load();
    } catch (error) {
      console.error("Could not load the saved digital card profile:", error);
      savedProfile = clone(api.defaults);
      showNotice("Saved browser data could not be read. You can edit the default profile, but saving may fail.", "error");
    }
    draft = clone(savedProfile);
    populateFields(draft);
    updateState();

    form.addEventListener("input", function (event) {
      if (event.target.name === "theme" && event.target.value !== "custom") {
        const colors = api.themes[event.target.value];
        ["primary", "secondary", "text"].forEach(function (key) {
          document.getElementById(key).value = colors[key];
        });
        document.getElementById("background").value = colors.background;
      } else if (["primary", "secondary", "text"].indexOf(event.target.id) !== -1) {
        form.querySelector('input[name="theme"][value="custom"]').checked = true;
      }
      updateState();
    });
    form.addEventListener("change", function () { updateState(); });
    form.addEventListener("submit", function (event) { event.preventDefault(); });
    document.getElementById("photo-input").addEventListener("change", function (event) {
      const file = event.target.files[0];
      if (!file) return;
      const uploadSequence = ++photoUploadSequence;
      fileToImageData(file).then(function (src) {
        if (uploadSequence !== photoUploadSequence) return;
        draft.photo = src;
        updateState();
      }).catch(function (error) {
        showNotice(error.message, "error");
      }).finally(function () {
        event.target.value = "";
      });
    });
    document.getElementById("remove-photo").addEventListener("click", function () {
      photoUploadSequence += 1;
      draft.photo = "";
      updateState();
    });
    document.getElementById("add-social").addEventListener("click", addSocial);
    document.getElementById("add-gallery").addEventListener("click", addGallery);
    document.getElementById("add-link").addEventListener("click", addLink);
    document.getElementById("add-video").addEventListener("click", addVideo);
    ["social-list", "gallery-list", "links-list", "videos-list"].forEach(function (id) {
      document.getElementById(id).addEventListener("click", handleListAction);
    });
    document.getElementById("gallery-list").addEventListener("change", function (event) {
      if (!event.target.classList.contains("replace-image-input") || !event.target.files[0]) return;
      const row = event.target.closest(".item-row");
      const index = Number(row.dataset.index);
      const itemId = draft.gallery[index].id;
      event.target.disabled = true;
      fileToImageData(event.target.files[0]).then(function (src) {
        const item = draft.gallery.find(function (galleryItem) { return galleryItem.id === itemId; });
        if (!item) return;
        item.src = src;
        setError("gallery-error", "");
        updateState();
      }).catch(function (error) {
        setError("gallery-error", error.message);
      }).finally(function () {
        event.target.value = "";
        event.target.disabled = false;
      });
    });
    ["save-changes", "save-changes-bottom"].forEach(function (id) {
      document.getElementById(id).addEventListener("click", saveChanges);
    });
    ["discard-changes", "discard-changes-bottom"].forEach(function (id) {
      document.getElementById(id).addEventListener("click", restoreDraft);
    });
    preview.addEventListener("load", sendPreview);
    window.addEventListener("beforeunload", function (event) {
      if (JSON.stringify(draft) !== JSON.stringify(savedProfile)) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    document.querySelectorAll(".editor-nav a").forEach(function (link) {
      link.addEventListener("click", function () {
        document.querySelectorAll(".editor-nav a").forEach(function (item) { item.classList.remove("active"); });
        link.classList.add("active");
      });
    });
  }

  initialize();
})();
