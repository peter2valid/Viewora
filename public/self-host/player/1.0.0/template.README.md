# Your self-hosted Viewora tour

This folder is a complete virtual tour. Put it on any web server and it works on its own:
it does not call Viewora's servers, so it keeps working even if Viewora is down.

## What is in the folder

| File or folder         | What it is                                                    | Edit it? |
| ---------------------- | ------------------------------------------------------------- | -------- |
| `index.html`           | The tour page                                                 | You may change the `<title>` and add your own tags |
| `tour.json`            | Scenes, hotspots, floor plans and guided tours                | No: change the tour on Viewora, then update this copy |
| `media/`               | 360° tiles, images and narration audio                        | No |
| `player/`              | The viewer (compiled JavaScript, styles, fonts, decoders). `player/THIRD-PARTY-NOTICES.txt` lists the open-source parts and their licenses; keep it with the files | No |
| `license.json`         | Your signed license                                           | No: any change makes it invalid |
| `viewora.config.json`  | Your settings: where enquiries go                             | Yes |
| `manifest.json`        | Every file with its size and SHA-256 checksum                 | No |
| `viewora-sync.mjs`     | Optional updater (connected licenses)                         | No |

## Put it online

The folder only needs a web server that serves static files over **HTTPS**. It works at the
top of a domain (`https://tours.example.co.ke/`) or in a subfolder
(`https://example.co.ke/tours/acme-house/`): every address inside is relative.

- **Apache or Nginx:** copy the folder into the web root. Make sure `.ktx2` is served as
  `image/ktx2` and `.wasm` as `application/wasm`. Apache: add
  `AddType image/ktx2 .ktx2` and `AddType application/wasm .wasm` to the site config or an
  `.htaccess` in the folder. Nginx: add `image/ktx2 ktx2;` (and `application/wasm wasm;` on old
  versions) inside the `types { }` block of `mime.types`, then reload.
- **IIS (Windows Server):** IIS refuses files whose type it doesn't know, so the tour would
  open without its images. Save this as `web.config` in the tour folder:

  ```xml
  <?xml version="1.0" encoding="UTF-8"?>
  <configuration>
    <system.webServer>
      <staticContent>
        <remove fileExtension=".ktx2" /><mimeMap fileExtension=".ktx2" mimeType="image/ktx2" />
        <remove fileExtension=".wasm" /><mimeMap fileExtension=".wasm" mimeType="application/wasm" />
        <remove fileExtension=".webp" /><mimeMap fileExtension=".webp" mimeType="image/webp" />
        <remove fileExtension=".woff2" /><mimeMap fileExtension=".woff2" mimeType="font/woff2" />
        <remove fileExtension=".json" /><mimeMap fileExtension=".json" mimeType="application/json" />
        <remove fileExtension=".mjs" /><mimeMap fileExtension=".mjs" mimeType="text/javascript" />
      </staticContent>
    </system.webServer>
  </configuration>
  ```
- **Netlify, Vercel or Cloudflare Pages:** drag the folder into a new site.
- **Amazon S3, Cloudflare R2 or Google Cloud Storage:** upload the folder and enable
  static website hosting.
- **cPanel shared hosting:** upload with File Manager or FTP.

Opening `index.html` by double-clicking will not work: browsers block a page opened from
disk from reading its own files. To look at it on your computer first, run
`node viewora-sync.mjs preview` (Node.js 18+) and open the address it prints.

## Put it on your website

Link to the page, or embed it:

```html
<iframe src="https://tours.example.co.ke/acme-house/" title="Virtual tour"
  style="width:100%;height:600px;border:0" allow="fullscreen; gyroscope; accelerometer; xr-spatial-tracking"
  allowfullscreen loading="lazy"></iframe>
```

## Enquiries (the contact form)

Enquiries go to you, never to Viewora. Choose in `viewora.config.json`:

- `"mode": "client"`: the form sends a `POST` with a JSON body to your `endpoint` (must be `https://`):
  ```json
  { "spaceId": "…", "name": "Wanjiku", "email": "w@example.com", "phone": "+2547…",
    "message": "Is it available in March?", "source": "embed",
    "tourUrl": "https://tours.example.co.ke/acme-house/", "sentAt": "2026-12-09T10:00:00.000Z" }
  ```
  WhatsApp button clicks send `{ "spaceId": "…", "source": "whatsapp" }` with no personal details.
  Your endpoint must answer `2xx`, and allow your tour's address in CORS
  (`Access-Control-Allow-Origin`, `Access-Control-Allow-Headers: Content-Type`, and `OPTIONS`).
  Check every field on your server, rate-limit it and add spam protection. Never put
  passwords, SMTP details or API keys in this folder: everything here is public.
- `"mode": "email"`: the visitor's own mail app opens, addressed to `email`.
- `"mode": "off"`: no contact form.

You hold the visitor's details you receive, so you are responsible for them under your
data protection law (in Kenya, the Data Protection Act 2019).

## The license

`license.json` is signed by Viewora and checked in the visitor's browser, offline.

- It lists your tours and domains. On those domains, a white-label license removes the
  "Powered by Viewora" badge. On `localhost` it always applies, for testing.
- Your right to use this tour does not expire. Updates (new player versions) are covered until
  the date in your license; after that you keep the player you have, with all its rights.
- If the license is missing, changed, or the site is not one of your domains, **the tour still
  works**: it shows the "Powered by Viewora" badge instead. The browser console says why.

## Updating (connected licenses)

When the tour changes on Viewora, update this copy:

```sh
VIEWORA_SYNC_TOKEN=vosh_your_token node viewora-sync.mjs pull --out /var/www/tours
```

- Keep the token secret: set it as an environment variable, never in this web folder or a git repository.
- Each pull builds the new version beside the live one, checks every file, then swaps them.
  If anything fails, the live tour is not touched.
- `node viewora-sync.mjs rollback <slug> --out /var/www/tours` returns to the previous version.
- `node viewora-sync.mjs verify` checks every file against `manifest.json`.
- `node viewora-sync.mjs status` shows what your license covers and what you have.
- To run it nightly, add it to cron (Linux) or Task Scheduler (Windows). Updating is optional:
  the tour keeps working if you never run it.

Without a connected license, ask the tour owner for a new download from Viewora instead.

## What still uses outside services

`manifest.json` lists, under `external`, any outside addresses the tour uses, for example a
YouTube video placed in a hotspot or social media links. Those need the visitor to be online
and are provided by those services, not by Viewora. Nothing in this folder loads from Viewora.

## Help

Write to support@viewora.software with your license number (`VO-SH-…`, in `license.json` and on your order form).
