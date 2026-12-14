# VCON Signature package

`signature.html` is a standalone template inside the existing VCON static site. It uses scoped styling in `assets/css/signature.css` and customer data in `assets/js/signature.js`; the existing Essential and Professional templates are not dependencies and were not changed.

## Customize a customer

Edit the `signatureProfile` object near the top of `assets/js/signature.js`:

- Set `name`, `profession`, `email`, optional `phone`, and one theme (`cinematic`, `editorial`, `contemporary`, or `monochrome`).
- Replace the `projects` array entries with customer-owned image URLs, alt text, category (`portrait`, `editorial`, `film`), and display labels. The gallery filters and accessible lightbox are generated from this array.
- Replace the example visual URLs and copy in `signature.html` / the CSS background declarations with supplied hero, feature, and portrait imagery. Use optimized images and meaningful alt text.
- Remove unused sections directly from the template; set `hidden` on a section to keep it in source but suppress it. Services and recognition are currently demonstration content and should be replaced or removed when not supplied.
- Update social links and Open Graph title/description/image in `signature.html` for the customer’s canonical profile URL.

There is no backend or external gallery dependency. Save contact downloads a vCard; Share profile uses the native share sheet when available and copies the URL otherwise. Inquiry is email-based. The demonstration stills are remote Unsplash sample images and require internet access; replace them before production onboarding. The optional showreel stays hidden until a real showreel URL is provided (the section markup is in `signature.html` and its visibility guard is in `assets/js/signature.js`); add a proper player for the selected local/YouTube/Vimeo source before enabling it.

## Preview

Open `signature.html` in the same static-site preview/server used for the other package pages. The main `index.html` includes a link to the Signature template. Theme presets can be previewed by changing `signatureProfile.theme` and reloading.
