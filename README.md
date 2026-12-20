# Ship It Shop — Vercel Agent Foundations Certification

**Live demo:** https://vercel-ship-shop-mu.vercel.app · **Admin agent:** https://vercel-ship-shop-mu.vercel.app/admin

A Next.js e-commerce app used as the hands-on project for the [Vercel Agent Foundations Certification](https://ship-sf-agent-foundations-docs.vercel.app/docs). The storefront brand is **Ship It Shop**; the backend it talks to is the Vercel Swag Store API.

The repo has two layers:

1. **A working storefront** — products, search, product pages, cart, promotions, and categories, backed by the live Vercel Swag Store API. There is no local product or cart database; reads happen in Server Components and mutations go through Server Actions, so the deployment-protection secret never reaches the client.
2. **Two AI agents** built on top of it — a shopping agent in the storefront chat and a store-admin agent at `/admin`, both running as durable Vercel Workflows. See [Agents](#agents).

## Tech stack

- **Next.js 16** (App Router) with **React 19**
- **TypeScript** (`strict`), `@/*` path alias → project root
- **Tailwind CSS v4** + **shadcn/ui** (new-york style); `lucide-react` icons
- **AI SDK 7** (`ai`, `@ai-sdk/react`, `@ai-sdk/workflow`), **Vercel Workflows** (`workflow`), and **Vercel Sandbox** (`@vercel/sandbox`) pre-installed for the workshop chapters
- **pnpm >= 11** (see `package.json` and `pnpm-lock.yaml`)

## Getting started

Prerequisites: Node.js 22+ (Node.js 24+ if continuing to the Eve chapters) and [pnpm](https://pnpm.io) >= 11.

```bash
pnpm install
cp .env.example .env.local   # then fill in BYPASS_SECRET
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

The storefront only needs `BYPASS_SECRET` to run. Once you start the agent chapters, link the project with `vercel link && vercel env pull` (recommended, uses Vercel OIDC) or set `AI_GATEWAY_API_KEY` in `.env.local`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `BYPASS_SECRET` | Yes | Vercel deployment-protection bypass secret. Sent as the `x-vercel-protection-bypass` header (and query param) on every Swag Store API call. Server-only — never give it a `NEXT_PUBLIC_` prefix. |
| `API_BASE_URL` | No | Override the backend API base URL. Defaults to `https://vercel-agentic-swag-store-api.vercel.app/api`. |
| `AI_GATEWAY_API_KEY` | Optional (local) | Vercel AI Gateway API key. Not needed when linked to a Vercel project via `vercel link` / OIDC. |
| `NEXT_PUBLIC_SITE_URL` | No | Public site URL used for metadata. Defaults to `http://localhost:3000`. |

`.env.local` is gitignored; `.env.example` is the redacted template.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the dev server on http://localhost:3000 |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build |

There is no test framework configured.

## Project structure

```
app/
  (store)/                 # storefront route group
    page.tsx               # / — home (force-static, revalidate 60)
    search/                # /search — dynamic, reads ?q & ?category
    products/[param]/      # /products/:idOrSlug — SSG product detail
  admin/                   # /admin dashboard + /admin/login (demo auth)
  api/
    chat/route.ts          # shopping agent — starts a workflow run
    chat/[id]/stream/      # reconnect to a run after a refresh / dropped connection
    admin/chat/            # admin agent (admin cookie required) + its stream route
  layout.tsx               # synchronous root layout (keeps routes statically renderable)
lib/
  api.ts                   # typed fetch wrapper for the Swag Store API (server-only)
  types.ts                 # shared API/domain types
  format.ts                # formatPrice() — API prices are integer cents
  cart-token.ts            # httpOnly cart_token cookie helpers
  cart-actions.ts          # 'use server' cart mutations (revalidateTag('cart'))
  admin-auth.ts            # demo admin auth constants
  admin-actions.ts         # 'use server' admin login/logout
  agent.ts, tools.ts       # model config, system prompts, and both agents' tools
  steps/                   # "use step" functions behind the tools (shop + admin)
  workflows/               # chat, admin-chat and background return workflows
  sandbox.ts               # admin Vercel Sandbox: bash + persistent memory file
components/
  cart-*.tsx               # cart provider, button, and sheet (client)
  agent-chat.tsx, admin-agent-chat.tsx, ai-elements/   # chat UIs (AI Elements)
  chat/                    # generative UI: product cards, details, return card, tool states
hooks/use-resumable-chat.ts  # useChat + reconnect to the in-flight workflow run
  header, footer, product-*, promo-banner, category-showcase, ...
```

## How it works

### Storefront & data layer

`lib/api.ts` is a typed `fetch` wrapper that talks to the live Swag Store API and injects the `BYPASS_SECRET`. It's server-only by convention. Read endpoints use ISR (`next: { revalidate: 300, tags: [...] }`); stock checks and all cart endpoints use `cache: 'no-store'`. Cart mutations run as Server Actions and call `revalidateTag('cart')`.

The cart UUID issued by the API is stored in an `httpOnly` `cart_token` cookie (`lib/cart-token.ts`). `components/cart-provider.tsx` hydrates the cart on the client at mount and uses `useOptimistic` for snappy updates, so the root layout can stay synchronous and routes can render statically.

Render modes: `/` is **static** (`force-static`, `revalidate = 60`), `/products/[param]` is **SSG** (`generateStaticParams` + `generateMetadata`), and `/search` is **dynamic** (it reads `searchParams`).

### Admin

`/admin` is gated behind `/admin/login` with a simple demo cookie set by `lib/admin-actions.ts`. The dashboard hosts the admin agent chat UI, which posts to `/api/admin/chat`. Because the proxy only covers `/admin/*`, the `/api/admin/*` routes re-check the same cookie themselves (`lib/admin-guard.ts`).

## Agents

Both agents go through the Vercel AI Gateway (`lib/agent.ts`), validate tool input with Zod, and report failures honestly instead of inventing results. Every model call and tool call is a durable workflow step, so transient failures are retried and an interrupted run can be resumed.

**Shopping agent** (storefront chat panel)
- Tools: `searchProducts`, `getAllCategories`, `getProductDetails`, `returnOrder`.
- Generative UI: product carousel, product detail card (with add to cart), category chips, and a return confirmation card, plus loading, empty and failure states.
- `returnOrder` files the return in a background workflow (notify customer → authorize refund → file return) and the chat confirms right away. Completed steps are never repeated on retry, and a duplicate return for the same order is refused.
- Reconnecting after a refresh replays the run's stream without duplicating output.

**Store admin agent** (`/admin`)
- Read-only tools: `getSupportTickets`, `getReturnsHistory`, `getInventoryStock`, `getSalesAnalytics`, plus catalog search and categories.
- A Vercel Sandbox `bash` tool does the aggregation and joins (e.g. highest return rates, low-stock top sellers). The sandbox has no network and no secrets; datasets are written into it as JSON files.
- Persistent memory is a file in the admin sandbox. The route reads it at the start of each conversation and passes it to the agent, which can append notes with `saveMemory`. A missing file is handled as "no memory yet".

Secrets (`BYPASS_SECRET`, the admin password) stay on the server and are redacted from tool results.

**Model note:** both agents use `openai/gpt-4.1-mini`, which works on the AI Gateway free tier. The free tier is limited to about 5 requests per minute per model, so multi-step turns can fail with an error message. Adding AI Gateway credit lifts the limit, and `SHOP_MODEL` / `ADMIN_MODEL` in `lib/agent.ts` can then point to a stronger model.

## Deployment

Deploys to [Vercel](https://vercel.com). In the project's environment variables set `BYPASS_SECRET` (and `AI_GATEWAY_API_KEY` if you are using a provided key instead of Vercel OIDC). `images.remotePatterns` in `next.config.mjs` is whitelisted for the Vercel Blob hosts the API serves product images from — add hostnames there if the API starts returning images from a new domain.
