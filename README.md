# Quadrila HTML Slides for PowerPoint

A PowerPoint author signs in with Microsoft, starts one seven-day trial per tenant/object identity, and can create and update interactive slides. After expiry, an assigned organizational seat enables authoring. The Upgrade link opens https://www.quadrila.com. Presentation uses the viewer already referenced in the deck. Quadrila authentication is only part of authoring and seat management.

## 1. Prepare the product repository

Use the empty `quadrila-com/html-slides-saas-fulfillment` repository. Clone it in GitHub Desktop or with Git. Copy the **contents** of this package into the repository root so that `package.json`, `manifest.xml` and `wrangler.jsonc` sit alongside one another. Keep `quadrila-com/html-slide-samples` for the public gallery. The editor reads `library.json` from its `main` branch and includes a built-in example if the gallery is empty.

Install Node.js 22.13 or newer in the 22.x line, then run these commands from the repository root in PowerShell.

```powershell
npm.cmd install
npm.cmd test
npx.cmd wrangler login
npx.cmd wrangler whoami
```

Commit the resulting `package-lock.json`. The local development package was tested with Node 22 and JSZip 3.10.1. The lockfile is generated on the first network-enabled installation. For repeat installations use `npm.cmd ci`.

## 2. Create a draft Microsoft Marketplace offer

In Partner Center, open **Marketplace offers → New offer → Software as a service**. Choose **Sell through Microsoft**, choose your publisher, and create a **per-user** plan. Choose your own price, currency, billing term and preview audience. Use **publisher-managed licensing**. Your customer assigns seats in the supplied Quadrila management page. Use the standard post-purchase configuration flow with **automatic activation off**.

Record the exact publisher ID, offer ID and plan ID. Set the corresponding `PUBLISHER`, `OFFER` and `PLAN` values in `wrangler.jsonc`. The app implements its own seven-day trial starting at the first author sign-in, with no payment method collected by Quadrila. Leave the optional Marketplace free trial off to avoid giving customers a second trial. You can test trial authoring before the Marketplace offer is published.

## 3. Configure your three existing Microsoft Entra registrations

Open **Entra admin center → App registrations** in tenant `6f14ef82-b29c-4b7a-8ac5-74003d9ae49d`. Verify the three application (client) IDs against the values in `wrangler.jsonc`. For the first two registrations, go to **Authentication → Add redirect URI → Web**, enter the exact URL below, and save. These are Web applications because the Worker redeems the authorization code server-side. Keep implicit grants and public client flows disabled.

| Existing registration | Audience | Web redirect URI | Cloudflare secret |
|---|---|---|---|
| Html Add-in | Any organizational directory and personal Microsoft accounts | `https://addin.quadrila.com/auth/addin/callback` | `ADDIN_SECRET` |
| Landing Page | Any organizational directory and personal Microsoft accounts | `https://addin.quadrila.com/auth/landing/callback` | `LANDING_SECRET` |
| Marketplace Fulfillment | Quadrila tenant, service-to-service | None needed | `FULFILLMENT_SECRET` |

For each registration, open **Certificates & secrets → New client secret**. Save its **Value** in your password manager, record its expiry and use it for the matching Worker secret in step 6. The task pane uses an Office dialog. The server requests only `openid profile` for user sign-in. Review the publisher verification banner on your customer-facing registrations before external tenant testing.

For the publisher integration, use Azure CLI in the Quadrila tenant to check whether the Microsoft SaaS API service principal exists. If the lookup reports that the service principal does not exist, create it with the second command.

```powershell
az login --tenant 6f14ef82-b29c-4b7a-8ac5-74003d9ae49d
az ad sp show --id 20e940b3-4c77-4b0b-9a53-9e16a1b010a7
```

```powershell
az ad sp create --id 20e940b3-4c77-4b0b-9a53-9e16a1b010a7
```

[Microsoft SaaS application registration](https://learn.microsoft.com/en-us/partner-center/marketplace-offers/pc-saas-registration)

## 4. Create Cloudflare storage

Use the Cloudflare account hosting the active `quadrila.com` zone. Run once and copy the returned IDs into the **existing** binding entries in `wrangler.jsonc`. If Wrangler offers to add duplicate entries, enter the IDs manually instead.

```powershell
npx.cmd wrangler d1 create quadrila-slides
npx.cmd wrangler kv namespace create quadrila-slides-cache
```

| Wrangler binding | Replace | Purpose |
|---|---|---|
| `DB` | `REPLACE_WITH_D1_ID` | Trial dates, sessions, subscription state, author seats and pending webhook work |
| `CACHE` | `REPLACE_WITH_KV_ID` | Expiring subscription status and quantity snapshot per Marketplace subscription |

Apply the schema before deploying the app.

```powershell
npx.cmd wrangler d1 migrations apply quadrila-slides --remote
npx.cmd wrangler deploy --dry-run
```

The Worker checks D1 on every slide build. A KV snapshot is available for operational lookup under `subscription:<Marketplace subscription ID>`. KV propagation delays do not grant an extra seat. Cloudflare stores trial and license identities as tenant/object ID pairs. Slide HTML and the PNG preview pass through the Worker to assemble the PPTX and are not written to D1 or KV. Include that processing and the external preview-library request in your privacy notice.

## 5. Deploy from GitHub

Commit the source, lockfile, manifest, migrations and completed `wrangler.jsonc` to your repository. Keep credential values in your password manager and Cloudflare. In **Cloudflare → Workers & Pages → Create application**, choose the Git repository integration and select `quadrila-com/html-slides-saas-fulfillment`. Choose **Workers**, authorize access to the repository, and configure the following.

| Setting | Value |
|---|---|
| Worker/project name | `html-slides-saas-fulfillment` |
| Production branch | `main` |
| Root | Repository root |
| Node version | `22.23.4` or supported Node 22.13+ |
| Build command | `npm test` |
| Deploy command | `npx wrangler deploy` |

Deploy. Wrangler configures the Worker custom domain `addin.quadrila.com`. If Cloudflare reports a conflicting DNS record, inspect the existing record and the service it points to before changing it. Open **Worker → Settings → Domains & Routes** and confirm the custom domain. If you initially created the Worker with the CLI, connect this same repository under its **Builds** settings.

For later schema changes, apply the new backward-compatible D1 migration before deploying code that uses it. Production pushes deploy automatically. Use a separate test Worker, hostname, D1 and KV for development with live accounts. Update origin and callback URIs together when using a different hostname.

[Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## 6. Add the three Worker secrets

From the repository root, run each command and paste the matching Entra secret **value** at its prompt. Alternatively, use encrypted secrets under the Worker’s **Settings → Variables and Secrets**. These are runtime secrets. Keep them out of GitHub, client JavaScript and Cloudflare build variables.

```powershell
npx.cmd wrangler secret put ADDIN_SECRET
npx.cmd wrangler secret put LANDING_SECRET
npx.cmd wrangler secret put FULFILLMENT_SECRET
```

Open `https://addin.quadrila.com/health` and check for `"status":"online"`. This checks routing. Interactive sign-in and a preview purchase verify credentials. Confirm the five-minute Cron Trigger in the Worker settings.

## 7. Test in PowerPoint

1. Open a blank presentation in PowerPoint on the web. Select **Home → Add-ins → More Add-ins → My Add-ins → Upload My Add-in** and select `manifest.xml`. Tenant settings may require an administrator to allow sideloading.
2. On the **Home** ribbon, open **HTML Slides**, sign in with a personal Microsoft account and check the trial end date. Sign out and back in. The trial should keep the same expiry.
3. Open **Samples and help**, load the built-in tabs or a gallery example, then click **Create slide**. Change its title and select **Update selected slide**. Save, close and reopen the deck. Selecting the slide should reload its HTML.
4. Repeat with an external work account. Open **Seat assignment details** and copy the author object ID. The correct ID is the one shown for the licensing tenant.
5. Send the deck to a separate test tenant where the recipient has never installed the authoring add-in. Test the actual clickable content in slideshow mode on each PowerPoint platform you intend to advertise. The source YAML references Microsoft catalog viewer `fa000000210` and includes a fallback image. Confirm viewer availability and commercial support with Microsoft before promising interactive playback across customers. A displayed fallback image alone does not verify interactive playback.

To test expiry without waiting seven days, use a **disposable test database**. Set the test author’s `authors.started` to `unixepoch()-604801`, then reopen the add-in. Verify the **Upgrade** button opens Quadrila, the editor is locked, and a build request for this author returns HTTP 402. An assigned paid seat should restore authoring.

[Microsoft PowerPoint web sideloading](https://learn.microsoft.com/en-us/office/dev/add-ins/testing/sideload-office-add-ins-for-testing)

## 8. Connect Partner Center and test a paid subscription

Open your draft SaaS offer’s **Technical configuration**. Use these values.

| Partner Center field | Value |
|---|---|
| Landing page URL | `https://addin.quadrila.com/marketplace/landing` |
| Connection webhook URL | `https://addin.quadrila.com/marketplace/webhook` |
| Microsoft Entra tenant ID | `6f14ef82-b29c-4b7a-8ac5-74003d9ae49d` |
| Microsoft Entra application ID | Application (client) ID of **Marketplace Fulfillment**, matching `FULFILLMENT_ID` |
| License management | Publisher-managed, per user |

Publish to **preview** for your designated test organization. Purchase with a work/school account following the Marketplace preview instructions. Preview purchases can have billing consequences. Choose your test plan pricing accordingly.

1. In Marketplace select **Configure account**, sign in as the subscription beneficiary, and choose **Activate purchase**. Microsoft supplies a short-lived purchase token in the redirect. Reopen Configure account if the link expires.
2. On **Manage author seats**, choose **Assign me** or enter another author’s Entra object ID from the same tenant. Buying a seat and assigning it are separate actions. Reopen the add-in as the assigned author and verify **Author seat active**.
3. Try to assign more authors than purchased. Remove one assignment and verify another author can use the released seat. Refresh occurs at most once a minute in an open task pane and the server checks every build.
4. Use Marketplace preview to exercise a quantity change, cancellation and supported suspend/reinstate tests. Verify the D1 subscription, the next build response and the management page. A reduced quantity retains existing assignments in allocation order and limits access to the purchased count. A current independent trial remains available until its own expiry.
5. Reopen **Manage account** to manage seats later. The management page also supports visiting the landing URL without a purchase token and signing in as the recorded beneficiary. A personal trial account and work purchase are separate identities. Sign in with the assigned work identity for paid authoring.

The backend validates Microsoft webhook tokens, checks the operation against the fulfillment API, acknowledges plan/quantity changes, and reconciles the subscription against Microsoft. Scheduled retries run every five minutes. A paid record older than thirty minutes is refreshed before granting access. Size the Worker CPU allowance for your largest HTML/PNG slide and monitor reconciliation errors and queue backlog as customer volume grows.

[Subscription API](https://learn.microsoft.com/en-us/partner-center/marketplace-offers/pc-saas-fulfillment-subscription-api) · [Webhook contract](https://learn.microsoft.com/en-us/partner-center/marketplace-offers/pc-saas-fulfillment-webhook)

## 9. Submit the Office Add-in and finish the public launch

Validate the manifest from the repository root.

```powershell
npx.cmd office-addin-manifest validate manifest.xml
```

Submit the **Office Add-in** manifest and listing alongside the transactable SaaS offer, following Microsoft's linked-offer submission order. Use Quadrila’s final support, privacy and terms URLs, screenshots, pricing disclosure, 7-day trial explanation and reviewer instructions. Provide a test account or a way for Microsoft reviewers to exercise paid authoring. If updating a previously published authoring add-in, compare its published manifest ID with this manifest before submission. The embedded viewer catalog ID is a separate identifier.

When the SaaS listing is public, add its purchase link to your Quadrila website. The current in-add-in Upgrade link already points there. Microsoft processes the purchase and billing. Keep the landing page and webhook URLs stable after launch.

[Monetizing an Office Add-in through Microsoft Marketplace](https://learn.microsoft.com/en-us/partner-center/marketplace-offers/monetize-addins-through-microsoft-commercial-marketplace)

## Troubleshooting

| Symptom | Check |
|---|---|
| Microsoft reports redirect mismatch | The Entra registration chosen for this flow must have the exact HTTPS callback under **Web**. The Marketplace landing URL is a different endpoint. |
| Trial works but payment activation fails | Match the fulfillment client ID, credential value, publisher tenant, service principal, publisher ID, offer ID and plan ID. Use the beneficiary identity from the purchase. |
| An author has purchased but still sees Upgrade | Assign the seat in Manage author seats and sign in to PowerPoint with the assigned work identity. |
| A paid author loses access during an outage | Check Worker logs, Cron Triggers, D1 and Microsoft API availability. The Worker requires a fresh paid subscription record. |
| The gallery is empty | Publish `library.json` and its referenced sample files in the gallery repository on `main`. The editor includes an offline starter. |
| Large slides fail | Check Worker CPU, request size and PNG size. The editor enforces 900 KB of HTML and the Worker accepts up to 9 million base64 PNG characters. |


## Marketplace artwork

Use the purple Quadrila logo files in the marketplace folder for Partner Center listing uploads. Each filename gives its square pixel dimensions. For a 300 × 300 logo field, select marketplace/icon-300.png. PowerPoint uses the matching icons in public through manifest.xml.
