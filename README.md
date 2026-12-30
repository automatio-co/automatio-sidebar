# Automatio beside a conversation or a record

A panel for customer support products and CRMs. Ask a question while you answer a customer. An AI agent opens real web pages, finds the answer and gives you the addresses it comes from.

![The panel with an answer](docs/panel.png)

| Product | How to add it |
|---|---|
| Crisp | Being prepared for the Crisp Marketplace |
| Zoho Desk | Being prepared for the Zoho Marketplace. Zoho Desk hosts the files itself and keeps the key |
| Bitrix24 | Being prepared for the Bitrix24 Market: a tab in leads, deals, contacts and companies, and a page in the menu. Bitrix24 hosts the files itself |
| LiveChat, HelpDesk | Ready to use as a private app: https://automatio-co.github.io/automatio-sidebar/livechat/ and /helpdesk/. Text takes no new public apps |
| Chatwoot | Settings > Integrations > Dashboard apps, add `https://automatio-co.github.io/automatio-sidebar/chatwoot/` |

Questions that work well:

- `What platform does this customer's website run on?`
- `Find the page in the docs of Stripe that explains this error.`
- `Is there an outage at Cloudflare right now? Give me the status page.`

## The key

The panel asks for an [Automatio API key](https://automatio.ai/integrations?tab=api-keys) once. Tick "Agent runs", limit the key to "Web & SEO" and "Browser", and set a spend budget. An account is free to start with 1,000 credits, no card. Each question uses credits, and the panel shows how many.

## What is sent

Your question. If you tick "Include this conversation", also the text of its last 20 messages, without private notes and files. LiveChat gives an app no messages, so there only your question is sent. In Bitrix24 it is the record's title, name, company, website and comment, without the phone and mail fields. Both go to Automatio ([privacy](https://automatio.ai/privacy)).

The panel is a static page on GitHub Pages. It has no server of its own, stores nothing outside your browser and counts nobody. The key stays in your browser. In Crisp an admin can also set one key for the whole workspace. Then every operator's browser can use that key. Bitrix24 keeps the key in the user's own settings of the app.

The answer is shown as plain text. The app never sends a message: you read the answer, change it and send it yourself. In Bitrix24 you can save it as a comment on the record.

## Work on it

```
npm install
npm test               # the task logic
npm run test:browser   # the built panels in a real browser, inside pages that speak as the products do
```

`core` is the panel, `apps/<product>` is the part that knows one product, `vendor` holds the SDK of LiveChat and HelpDesk, `tools/build.mjs` puts all into `site`. Every push to `main` that passes the tests is published.

Help: support@automatio.ai or an [issue](https://github.com/automatio-co/automatio-sidebar/issues). Licence: MIT.
