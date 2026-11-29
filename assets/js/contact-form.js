const contactForm = document.getElementById("contact-form");

if (contactForm) {
  const formStatus = document.getElementById("contact-form-status");
  const submitButton = contactForm.querySelector('button[type="submit"]');
  const nameInput = contactForm.querySelector('[name="name"]');
  const emailInput = contactForm.querySelector('[name="email"]');
  const messageInput = contactForm.querySelector('[name="message"]');

  contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    nameInput.value = nameInput.value.trim();
    emailInput.value = emailInput.value.trim();
    messageInput.value = messageInput.value.trim();

    if (!contactForm.reportValidity()) return;

    formStatus.textContent = "";
    formStatus.dataset.state = "";
    submitButton.disabled = true;

    try {
      const response = await fetch(contactForm.action, {
        method: "POST",
        headers: {
          Accept: "application/json",
        },
        body: new FormData(contactForm),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || `Request failed with status ${response.status}`);
      }

      contactForm.reset();
      formStatus.dataset.state = "success";
      formStatus.textContent = "Your message was sent. Thank you for reaching out.";
    } catch (error) {
      console.error("Contact form submission failed:", error);
      formStatus.dataset.state = "error";
      formStatus.textContent = "We couldn't send your message. Please try again or email arjay.delafuente@xceler8inc.com.";
    } finally {
      submitButton.disabled = false;
    }
  });
}
