(function () {
  "use strict";

  const STORAGE_KEY = "arjay.digital-card.profile.v1";
  const DEFAULT_PROFILE = {
    name: "Ar-Jay De La Fuente",
    title: "Solutions Advisor",
    company: "Xceler8 Inc.",
    bio: "A Solutions Advisor with a passion for understanding business needs and delivering effective technology solutions that improve business processes and drive growth.",
    phone: "+63 908 305 4451",
    email: "arjay.delafuente@xceler8inc.com",
    website: "https://www.xceler8inc.com/",
    location: "",
    photo: "assets/images/profile_pic.jpg",
    theme: "classic",
    primary: "#100d7c",
    secondary: "#273aa0",
    text: "#172033",
    background: "light",
    social: [],
    gallery: [],
    links: [],
    videos: []
  };
  const SOCIAL_PLATFORMS = {
    Facebook: { icon: "uil-facebook-f", base: "https://www.facebook.com/" },
    LinkedIn: { icon: "uil-linkedin-alt", base: "https://www.linkedin.com/in/" },
    Instagram: { icon: "uil-instagram", base: "https://www.instagram.com/" },
    TikTok: { icon: "uil-music", base: "https://www.tiktok.com/@" },
    X: { icon: "uil-twitter", base: "https://x.com/" },
    YouTube: { icon: "uil-youtube", base: "https://www.youtube.com/@" },
    Messenger: { icon: "uil-facebook-messenger", base: "https://m.me/" },
    WhatsApp: { icon: "uil-whatsapp", base: "https://wa.me/" },
    Telegram: { icon: "uil-telegram-alt", base: "https://t.me/" }
  };
  const THEMES = {
    classic: { primary: "#100d7c", secondary: "#273aa0", text: "#172033", background: "light" },
    midnight: { primary: "#172033", secondary: "#334155", text: "#172033", background: "light" },
    forest: { primary: "#14532d", secondary: "#2f6b49", text: "#172b20", background: "sage" },
    burgundy: { primary: "#762d43", secondary: "#a34b5b", text: "#332028", background: "rose" }
  };
  const MAX_IMAGE_DATA_LENGTH = 250000;

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function text(value, maximum) {
    return typeof value === "string" ? value.trim().slice(0, maximum) : "";
  }

  function safeId(value) {
    return /^[a-zA-Z0-9_-]{1,80}$/.test(value || "") ? value : "";
  }

  function safeImage(value, fallback) {
    if (typeof value !== "string") return fallback;
    if (/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(value) && value.length <= MAX_IMAGE_DATA_LENGTH) {
      return value;
    }
    if (/^(assets\/images\/[a-zA-Z0-9._-]+|https:\/\/[a-zA-Z0-9.-]+\/[^\s]*)$/.test(value)) {
      return value.slice(0, 2048);
    }
    return fallback;
  }

  function cleanItems(items, kind) {
    if (!Array.isArray(items)) return [];
    return items.slice(0, kind === "gallery" ? 6 : 12).reduce(function (result, item) {
      if (!isPlainObject(item)) return result;
      const id = safeId(item.id);
      if (!id) return result;

      if (kind === "gallery") {
        const src = safeImage(item.src, "");
        if (src) result.push({ id: id, src: src, caption: text(item.caption, 180) });
      } else if (kind === "links") {
        const url = validateUrl(item.url);
        if (item.title && url) {
          result.push({
            id: id,
            title: text(item.title, 80),
            url: url,
            description: text(item.description, 240),
            icon: /^uil uil-[a-z0-9-]{1,40}$/.test(item.icon || "") ? item.icon : "uil uil-link",
            thumbnail: safeImage(item.thumbnail, "")
          });
        }
      } else if (kind === "videos") {
        const embedUrl = videoEmbedUrl(item.url);
        if (item.title && embedUrl) {
          result.push({
            id: id,
            title: text(item.title, 100),
            url: text(item.url, 2048),
            embedUrl: embedUrl,
            description: text(item.description, 240)
          });
        }
      }
      return result;
    }, []);
  }

  function validateUrl(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    let url;
    try {
      url = new URL(value.trim().indexOf("://") === -1 ? "https://" + value.trim() : value.trim());
    } catch (error) {
      return "";
    }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname || url.username || url.password) return "";
    return url.href;
  }

  function videoEmbedUrl(value) {
    const urlValue = validateUrl(value);
    if (!urlValue) return "";
    const url = new URL(urlValue);
    if (url.hostname === "youtu.be" || url.hostname === "www.youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[\w-]{11}$/.test(id) ? "https://www.youtube-nocookie.com/embed/" + id : "";
    }
    if (url.hostname === "youtube.com" || url.hostname === "www.youtube.com" || url.hostname === "m.youtube.com") {
      let id = url.searchParams.get("v") || "";
      const parts = url.pathname.split("/").filter(Boolean);
      if (!id && (parts[0] === "embed" || parts[0] === "shorts")) id = parts[1] || "";
      return /^[\w-]{11}$/.test(id) ? "https://www.youtube-nocookie.com/embed/" + id : "";
    }
    if (url.hostname === "vimeo.com" || url.hostname === "www.vimeo.com" || url.hostname === "player.vimeo.com") {
      const id = url.pathname.split("/").filter(Boolean).pop() || "";
      return /^\d{1,15}$/.test(id) ? "https://player.vimeo.com/video/" + id : "";
    }
    return "";
  }

  function normalizeProfile(candidate) {
    const value = isPlainObject(candidate) ? candidate : {};
    const theme = THEMES[value.theme] ? value.theme : "custom";
    const preset = THEMES[theme] || {};
    return {
      name: text(value.name, 100) || DEFAULT_PROFILE.name,
      title: text(value.title, 100),
      company: text(value.company, 100),
      bio: text(value.bio, 700),
      phone: text(value.phone, 40),
      email: text(value.email, 254),
      website: validateUrl(value.website),
      location: text(value.location, 120),
      photo: safeImage(value.photo, ""),
      theme: theme,
      primary: /^#[0-9a-f]{6}$/i.test(value.primary || "") ? value.primary : preset.primary || DEFAULT_PROFILE.primary,
      secondary: /^#[0-9a-f]{6}$/i.test(value.secondary || "") ? value.secondary : preset.secondary || DEFAULT_PROFILE.secondary,
      text: /^#[0-9a-f]{6}$/i.test(value.text || "") ? value.text : preset.text || DEFAULT_PROFILE.text,
      background: ["light", "sage", "rose"].indexOf(value.background) !== -1 ? value.background : "light",
      social: Array.isArray(value.social) ? value.social.slice(0, 9).reduce(function (result, item) {
        if (!isPlainObject(item) || !SOCIAL_PLATFORMS[item.platform]) return result;
        const platform = item.platform;
        const rawValue = text(item.value, 2048);
        if (!rawValue) return result;
        const candidateUrl = rawValue.indexOf("://") !== -1 || rawValue.indexOf(".") !== -1
          ? validateUrl(rawValue)
          : validateUrl(SOCIAL_PLATFORMS[platform].base + rawValue.replace(/^@/, ""));
        if (candidateUrl) result.push({ id: safeId(item.id) || "social-" + result.length, platform: platform, value: candidateUrl });
        return result;
      }, []) : [],
      gallery: cleanItems(value.gallery, "gallery"),
      links: cleanItems(value.links, "links"),
      videos: cleanItems(value.videos, "videos")
    };
  }

  function loadProfile() {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? normalizeProfile(JSON.parse(saved)) : normalizeProfile(DEFAULT_PROFILE);
  }

  function saveProfile(profile) {
    const normalized = normalizeProfile(profile);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return normalized;
  }

  function makeElement(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value) element.textContent = value;
    return element;
  }

  function appendExternalLink(container, title, url, className, icon) {
    if (!url) return;
    const anchor = makeElement("a", className);
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    if (icon) {
      const glyph = makeElement("i", icon);
      glyph.setAttribute("aria-hidden", "true");
      anchor.appendChild(glyph);
    }
    anchor.appendChild(document.createTextNode(title));
    container.appendChild(anchor);
  }

  function renderPublicContent(profile) {
    const section = document.getElementById("profile-extras");
    const details = document.getElementById("profile-public-details");
    const gallery = document.getElementById("profile-public-gallery");
    const links = document.getElementById("profile-public-links");
    const videos = document.getElementById("profile-public-videos");
    if (!section || !details || !gallery || !links || !videos) return;

    [details, gallery, links, videos].forEach(function (container) { container.replaceChildren(); });
    if (profile.website || profile.location) {
      const heading = makeElement("h3", "", "Find me");
      details.appendChild(heading);
      if (profile.location) details.appendChild(makeElement("p", "", profile.location));
      appendExternalLink(details, "Company website", profile.website, "profile-public-link", "uil uil-globe");
    }
    if (profile.gallery.length) {
      gallery.appendChild(makeElement("h3", "", "Photo gallery"));
      const grid = makeElement("div", "profile-public-gallery-grid");
      profile.gallery.forEach(function (item) {
        const figure = makeElement("figure", "profile-public-photo");
        const image = document.createElement("img");
        image.src = item.src;
        image.alt = item.caption || "Profile gallery photo";
        image.loading = "lazy";
        figure.appendChild(image);
        if (item.caption) figure.appendChild(makeElement("figcaption", "", item.caption));
        grid.appendChild(figure);
      });
      gallery.appendChild(grid);
    }
    if (profile.links.length) {
      links.appendChild(makeElement("h3", "", "More links"));
      const grid = makeElement("div", "profile-public-link-grid");
      profile.links.forEach(function (item) {
        const anchor = document.createElement("a");
        anchor.className = "profile-public-link-card";
        anchor.href = item.url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        if (item.thumbnail) {
          const image = document.createElement("img");
          image.src = item.thumbnail;
          image.alt = "";
          image.loading = "lazy";
          anchor.appendChild(image);
        } else {
          const glyph = makeElement("i", item.icon);
          glyph.setAttribute("aria-hidden", "true");
          anchor.appendChild(glyph);
        }
        anchor.appendChild(makeElement("strong", "", item.title));
        if (item.description) anchor.appendChild(makeElement("span", "", item.description));
        grid.appendChild(anchor);
      });
      links.appendChild(grid);
    }
    if (profile.videos.length) {
      videos.appendChild(makeElement("h3", "", "Featured videos"));
      const grid = makeElement("div", "profile-public-video-grid");
      profile.videos.forEach(function (item) {
        const card = makeElement("article", "profile-public-video");
        const frame = document.createElement("iframe");
        frame.src = item.embedUrl;
        frame.title = item.title;
        frame.loading = "lazy";
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
        frame.allowFullscreen = true;
        card.appendChild(frame);
        card.appendChild(makeElement("h4", "", item.title));
        if (item.description) card.appendChild(makeElement("p", "", item.description));
        grid.appendChild(card);
      });
      videos.appendChild(grid);
    }
    section.hidden = !(profile.website || profile.location || profile.gallery.length || profile.links.length || profile.videos.length);
  }

  function renderPublicCard(candidate) {
    const profile = normalizeProfile(candidate);
    const root = document.documentElement;
    root.style.setProperty("--first-color", profile.primary);
    root.style.setProperty("--first-color-hover", profile.primary);
    root.style.setProperty("--second-color", profile.secondary);
    root.style.setProperty("--text-color-second", profile.text);
    root.style.setProperty("--body-color", profile.background === "sage" ? "#f1f6f1" : profile.background === "rose" ? "#fbf3f4" : "#f4f8fc");

    const name = document.querySelector(".featured-name h1");
    const position = document.querySelector(".featured-position");
    const badge = document.querySelector(".featured-text-card > span");
    const bio = document.querySelector(".featured-text-info p");
    const photo = document.querySelector(".featured-image .image img");
    const labelTitle = document.querySelector(".profile-label strong");
    const labelCompany = document.querySelector(".profile-label span");
    if (name) {
      const nameParts = profile.name.split(/\s+/);
      name.replaceChildren(document.createTextNode(nameParts.shift()));
      if (nameParts.length) {
        name.appendChild(document.createElement("br"));
        name.appendChild(document.createTextNode(nameParts.join(" ")));
      }
      const period = makeElement("span", "", ".");
      name.appendChild(period);
    }
    if (position) position.textContent = profile.title;
    if (badge) {
      badge.replaceChildren();
      const icon = makeElement("i", "uil uil-check-circle");
      icon.setAttribute("aria-hidden", "true");
      badge.appendChild(icon);
      const summary = [profile.title, profile.company].filter(Boolean).join(" | ");
      if (summary) badge.appendChild(document.createTextNode(" " + summary));
    }
    if (bio) bio.textContent = profile.bio;
    const aboutBio = document.querySelector(".about-info > p");
    if (aboutBio) aboutBio.textContent = profile.bio;
    if (photo) {
      photo.alt = profile.photo ? "Professional portrait of " + profile.name : "No profile photo";
      photo.style.display = profile.photo ? "" : "none";
      if (profile.photo) {
        photo.src = profile.photo;
        const placeholder = photo.parentElement.querySelector(".profile-photo-placeholder");
        if (placeholder) placeholder.remove();
      } else {
        let placeholder = photo.parentElement.querySelector(".profile-photo-placeholder");
        if (!placeholder) {
          placeholder = makeElement("div", "profile-photo-placeholder");
          photo.parentElement.appendChild(placeholder);
        }
        placeholder.textContent = profile.name.split(/\s+/).slice(0, 2).map(function (part) {
          return part.charAt(0).toUpperCase();
        }).join("");
      }
    }
    if (labelTitle) labelTitle.textContent = profile.title;
    if (labelCompany) labelCompany.textContent = profile.company ? "At " + profile.company : "";

    const socialContainer = document.querySelector(".social_icons");
    if (socialContainer) {
      socialContainer.replaceChildren();
      if (profile.phone) {
        const call = makeElement("a", "icon");
        call.href = "tel:" + profile.phone.replace(/[^\d+]/g, "");
        call.setAttribute("aria-label", "Call " + profile.name);
        call.appendChild(makeElement("i", "uil uil-phone"));
        socialContainer.appendChild(call);
      }
      if (profile.email) {
        const email = makeElement("a", "icon");
        email.href = "mailto:" + profile.email;
        email.setAttribute("aria-label", "Email " + profile.name);
        email.appendChild(makeElement("i", "uil uil-envelope"));
        socialContainer.appendChild(email);
      }
      if (!profile.social.some(function (item) { return item.platform === "LinkedIn"; })) {
        const linkedIn = makeElement("a", "icon");
        linkedIn.href = "https://www.linkedin.com/in/ar-jay-de-la-fuente-511187221/";
        linkedIn.target = "_blank";
        linkedIn.rel = "noopener noreferrer";
        linkedIn.setAttribute("aria-label", "LinkedIn");
        linkedIn.appendChild(makeElement("i", "uil " + SOCIAL_PLATFORMS.LinkedIn.icon));
        socialContainer.appendChild(linkedIn);
      }
      profile.social.forEach(function (item) {
        const metadata = SOCIAL_PLATFORMS[item.platform];
        const anchor = makeElement("a", "icon social-placeholder");
        anchor.href = item.value;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.setAttribute("aria-label", item.platform);
        anchor.appendChild(makeElement("i", "uil " + metadata.icon));
        socialContainer.appendChild(anchor);
      });
    }

    const contactItems = document.querySelectorAll(".contact-item");
    contactItems.forEach(function (item) {
      const label = item.querySelector(".contact-item-icon i");
      const isEmail = label && label.className.indexOf("envelope") !== -1;
      const isPhone = label && label.className.indexOf("phone") !== -1;
      if (!isEmail && !isPhone) return;
      const value = isEmail ? profile.email : profile.phone;
      if (!value) {
        item.hidden = true;
        return;
      }
      item.hidden = false;
      item.href = isEmail ? "mailto:" + value : "tel:" + value.replace(/[^\d+]/g, "");
      const strong = item.querySelector("strong");
      const caption = item.querySelector("div:nth-child(2) span");
      if (strong) strong.textContent = value;
      if (caption) caption.textContent = isEmail ? "Email Address" : "Mobile Number";
    });

    const footerName = document.querySelector(".top-footer h3");
    const footerRole = document.querySelector(".top-footer p");
    const copyrightName = document.querySelector(".bottom-footer a[href='#home']");
    const companyLink = document.querySelector(".bottom-footer > a");
    if (footerName) footerName.textContent = profile.name + ".";
    if (footerRole) footerRole.textContent = [profile.title, profile.company].filter(Boolean).join(" | ");
    if (copyrightName) copyrightName.textContent = profile.name;
    if (companyLink) {
      companyLink.textContent = profile.company || "Company website";
      if (profile.website) {
        companyLink.href = profile.website;
        companyLink.hidden = false;
      } else {
        companyLink.hidden = true;
      }
    }
    document.title = profile.name + (profile.title ? " | " + profile.title : "");
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = profile.bio;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = profile.primary;

    const footerSocial = document.querySelector(".footer-social-icons");
    if (footerSocial) {
      footerSocial.replaceChildren();
      if (profile.phone) {
        const call = makeElement("a", "icon");
        call.href = "tel:" + profile.phone.replace(/[^\d+]/g, "");
        call.setAttribute("aria-label", "Call");
        call.appendChild(makeElement("i", "uil uil-phone"));
        footerSocial.appendChild(call);
      }
      if (profile.email) {
        const email = makeElement("a", "icon");
        email.href = "mailto:" + profile.email;
        email.setAttribute("aria-label", "Email");
        email.appendChild(makeElement("i", "uil uil-envelope"));
        footerSocial.appendChild(email);
      }
      const linkedIn = makeElement("a", "icon");
      linkedIn.href = "https://www.linkedin.com/in/arjaydelafuente";
      linkedIn.target = "_blank";
      linkedIn.rel = "noopener noreferrer";
      linkedIn.setAttribute("aria-label", "LinkedIn");
      linkedIn.appendChild(makeElement("i", "uil " + SOCIAL_PLATFORMS.LinkedIn.icon));
      footerSocial.appendChild(linkedIn);
    }
    renderPublicContent(profile);
    window.digitalCardProfile = profile;
    return profile;
  }

  function initializePublicCard() {
    if (document.body.classList.contains("profile-editor-page")) return;
    try {
      renderPublicCard(loadProfile());
    } catch (error) {
      console.error("Could not load the saved digital card profile:", error);
      renderPublicCard(DEFAULT_PROFILE);
    }

    window.addEventListener("storage", function (event) {
      if (event.key !== STORAGE_KEY) return;
      try {
        renderPublicCard(event.newValue ? JSON.parse(event.newValue) : DEFAULT_PROFILE);
      } catch (error) {
        console.error("Could not apply the updated digital card profile:", error);
      }
    });

    if (new URLSearchParams(window.location.search).get("cardPreview") === "1") {
      document.body.classList.add("card-preview-mode");
      window.addEventListener("message", function (event) {
        if (event.origin !== window.location.origin || !isPlainObject(event.data) || event.data.type !== "digital-card-preview") return;
        renderPublicCard(event.data.profile);
      });
    }
  }

  window.DigitalCardProfile = {
    storageKey: STORAGE_KEY,
    defaults: normalizeProfile(DEFAULT_PROFILE),
    themes: THEMES,
    socialPlatforms: SOCIAL_PLATFORMS,
    load: loadProfile,
    save: saveProfile,
    normalize: normalizeProfile,
    validateUrl: validateUrl,
    videoEmbedUrl: videoEmbedUrl,
    render: renderPublicCard
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializePublicCard);
  } else {
    initializePublicCard();
  }
})();
