# Homepage design preview

Open http://localhost:5198/. This is a separate static Docker project. It does not mount or update the production client, APIs, database, or Cloudflare configuration.

Start: `docker compose -f preview/compose.yaml up -d`

Stop: `docker compose -f preview/compose.yaml stop`

The source HTML supplied by the user remains unchanged at `C:/Users/Administrator/Desktop/outwise_ai_ai_ai_8_7.html`. `node preview/home/build.cjs` regenerates the preview HTML from that file. An optional source path may be passed as its first argument.

After changing markup, rebuild styles with:

```powershell
npx -y tailwindcss@3.4.17 -i preview/home/tailwind-input.css -o preview/home/assets/tailwind.css --content preview/home/index.html --minify
```

Preview scope: sign-in chooser, links to existing sign-in pages in new tabs, three-language navigation and entry controls, Chinese writing interaction example, explicit demo notices and hash-based navigation. Detailed original articles remain Chinese. No credentials, recordings or AI requests are submitted from this preview; no drafts are persisted. Contact email actions are disabled in the preview. Existing English demonstration calculations are labeled as examples, not real AI assessments.

Verified: desktop and 390px mobile layouts; no horizontal overflow across three navigation languages; native login dialog closes with Escape and returns focus; Chinese hints and character count; demo-only AI feedback notice; browser back and reload retain selected page. Screenshots are in `_codex_artifacts/home-preview/`.
