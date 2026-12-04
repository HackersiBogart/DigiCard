
document.addEventListener("DOMContentLoaded", function () {

// mobile navigation (impt)

  const menu = document.getElementById("myNavMenu");
  const menuToggle = document.getElementById("menu-toggle");

  if (menu && menuToggle) {

    menuToggle.addEventListener("click", function () {

      const isOpen = menu.classList.toggle("responsive");

      menuToggle.setAttribute("aria-expanded", isOpen);

      menuToggle.setAttribute(
        "aria-label",
        isOpen ? "Close navigation menu" : "Open navigation menu"
      );

      menuToggle.innerHTML = isOpen
        ? '<i class="uil uil-times"></i>'
        : '<i class="uil uil-bars"></i>';

    });

    // Close menu after clicking a navigation link

    menu.querySelectorAll("a").forEach(function (link) {

      link.addEventListener("click", function () {

        menu.classList.remove("responsive");

        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open navigation menu");

        menuToggle.innerHTML =
          '<i class="uil uil-bars"></i>';

      });

    });

    // Close menu with Escape key

    document.addEventListener("keydown", function (event) {

      if (event.key === "Escape") {

        menu.classList.remove("responsive");

        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open navigation menu");

        menuToggle.innerHTML =
          '<i class="uil uil-bars"></i>';

      }

    });

  }


// navbar scroll effect

  const header = document.getElementById("header");

  function headerShadow() {

    if (!header) return;

    header.classList.toggle(
      "scrolled",
      window.scrollY > 30
    );

  }

  window.addEventListener("scroll", headerShadow, {
    passive: true
  });

  headerShadow();


// typing effect

  const typedElement = document.querySelector(".typedText");
  const profileTitle = window.digitalCardProfile && window.digitalCardProfile.title;

  if (typedElement && typeof Typed !== "undefined" && profileTitle) {

    new Typed(".typedText", {

      strings: [profileTitle],

      loop: false,

      typeSpeed: 45,

      backSpeed: 0,

      backDelay: 0,

      smartBackspace: false

    });

  }


  // navigations

  const sections = document.querySelectorAll("section[id]");

  const navLinks = document.querySelectorAll(
    '.nav-menu a[href^="#"]'
  );

  function scrollActive() {

    let currentSection = "";

    sections.forEach(function (section) {

      const sectionTop = section.offsetTop - 160;

      const sectionBottom =
        sectionTop + section.offsetHeight;

      if (
        window.scrollY >= sectionTop &&
        window.scrollY < sectionBottom
      ) {

        currentSection = section.id;

      }

    });

    navLinks.forEach(function (link) {

      const target = link.getAttribute("href");

      link.classList.toggle(
        "active-link",
        target === "#" + currentSection
      );

    });

  }

  window.addEventListener("scroll", scrollActive, {
    passive: true
  });

  scrollActive();


// scroll reveal animation

  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  if (
    typeof ScrollReveal !== "undefined" &&
    !reduceMotion
  ) {

    const sr = ScrollReveal({

      origin: "bottom",

      distance: "25px",

      duration: 800,

      delay: 80,

      easing: "ease-out",

      reset: false,

      opacity: 0,

      viewFactor: 0.12

    });

    sr.reveal(".featured-text", {});

    sr.reveal(".featured-image", {
      delay: 150
    });

    sr.reveal(".top-header", {});

    sr.reveal(".about-info", {
      delay: 100
    });

    sr.reveal(".skills-box", {
      interval: 100
    });

    sr.reveal(".solution-category-link", {
      interval: 150
    });

    sr.reveal(".contact-info", {});

    sr.reveal(".form-control", {
      delay: 150
    });

  }



// save contact/VCARD

  const saveContactButton =
    document.getElementById("save-contact");

  if (saveContactButton) {

    saveContactButton.addEventListener("click", function (event) {

      event.preventDefault();

      const profile = window.digitalCardProfile || {
            name: "Ar-Jay De La Fuente",
            company: "Xceler8 Inc.",
            title: "Solutions Advisor",
            phone: "+63 908 305 4451",
            email: "arjay.delafuente@xceler8inc.com",
            website: "https://www.xceler8inc.com/",
            bio: "Solutions Advisor specializing in SAP Business One."
          };
      const escapeVCard = function (value) {
        return String(value || "")
          .replace(/\\/g, "\\\\")
          .replace(/\r?\n/g, "\\n")
          .replace(/,/g, "\\,")
          .replace(/;/g, "\\;");
      };
      const nameParts = profile.name.trim().split(/\s+/);
      const familyName = nameParts.length > 1 ? nameParts.pop() : "";
      const vCard = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:" + escapeVCard(familyName) + ";" + escapeVCard(nameParts.join(" ")) + ";;;",
        "FN:" + escapeVCard(profile.name),
        "ORG:" + escapeVCard(profile.company),
        "TITLE:" + escapeVCard(profile.title),
        profile.phone ? "TEL;TYPE=CELL:" + escapeVCard(profile.phone) : "",
        profile.email ? "EMAIL;TYPE=WORK:" + escapeVCard(profile.email) : "",
        profile.website ? "URL:" + escapeVCard(profile.website) : "",
        profile.bio ? "NOTE:" + escapeVCard(profile.bio) : "",
        "END:VCARD"
      ].filter(Boolean).join("\r\n") + "\r\n";

      const blob = new Blob(
        [vCard],
        { type: "text/vcard;charset=utf-8" }
      );

      const fileURL = URL.createObjectURL(blob);

      // Detect iOS devices, including Chrome on iPhone
      const isIOS =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" &&
          navigator.maxTouchPoints > 1);

      if (isIOS) {

        // Open a new tab immediately within the user click
        const newTab = window.open("about:blank", "_blank");

        if (newTab) {
          newTab.location.href = fileURL;
        } else {
          // Fallback if the browser blocks the new tab
          const link = document.createElement("a");
          link.href = fileURL;
          link.target = "_blank";
          link.rel = "noopener";
          document.body.appendChild(link);
          link.click();
          link.remove();
        }

      } else {

        // Standard download for Android and desktop
        const downloadLink = document.createElement("a");

        downloadLink.href = fileURL;
        downloadLink.download = "Ar-Jay-De-La-Fuente.vcf";

        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();

      }

      // Give the browser time to open or download the file
      setTimeout(function () {
        URL.revokeObjectURL(fileURL);
      }, 60000);

    });

  }



// footer

  const yearElement = document.getElementById("current-year");

  if (yearElement) {

    yearElement.textContent = new Date().getFullYear();

  }

});
